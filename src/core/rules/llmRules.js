import {
  AZURE_RETIRED_API_VERSIONS,
  FRONTIER_EXPENSIVE_MODELS,
  SUNSET_MODEL_CATALOG,
} from '../models.js';
import { createFinding, truncate } from '../utils.js';
import { RULE_MAP } from './catalog.js';

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Precompile exact boundary patterns (longest model ID first to avoid prefix double-matches)
const MODEL_MATCHERS = [...SUNSET_MODEL_CATALOG]
  .sort((a, b) => b.id.length - a.id.length)
  .map((model) => ({
    model,
    re: new RegExp(`(?<![A-Za-z0-9._:/-])${escapeRegExp(model.id)}(?![A-Za-z0-9._:-])`, 'i'),
  }));

const AZURE_VER_MATCHERS = AZURE_RETIRED_API_VERSIONS.map((ver) => ({
  ver,
  re: new RegExp(`(?:api[_-]?version|apiVersion)\\s*[:=]\\s*['"]?${escapeRegExp(ver)}['"]?`, 'i'),
}));

const LATEST_MODEL_RE =
  /(?:\b(?:model|model_id|modelId|model_name|modelName|deployment|LLM_MODEL|AI_MODEL|OPENAI_MODEL|ANTHROPIC_MODEL|GEMINI_MODEL)\s*[:=]\s*['"]?([a-zA-Z0-9._/-]+-latest)['"]?|['"]((?:claude|gemini|gpt|chatgpt|mistral|llama)[a-zA-Z0-9._-]*-latest)['"])/i;

const LLM_CALL_RE =
  /(?:\.(?:chat\.completions|responses|messages)\.create\s*\(|\.(?:generateContent|generate_content|generateContentStream|generate_content_stream)\s*\(|\.(?:invoke_model|invokeModel|converse)\s*\(|\b(?:generateText|streamText|generateObject|streamObject)\s*\()/;

const LLM_CLIENT_INIT_RE =
  /\b(?:new\s+(?:OpenAI|AzureOpenAI|Anthropic|GoogleGenerativeAI|BedrockRuntimeClient)\s*\(|(?:OpenAI|AsyncOpenAI|AzureOpenAI|Anthropic|AsyncAnthropic)\s*\(|genai\.Client\s*\()/;

const MAX_TOKENS_RE = /\b(?:max_tokens|max_completion_tokens|max_output_tokens|maxOutputTokens|maxTokens|max_gen_len|maxTokenCount)\b/;
const TIMEOUT_RE = /\b(?:timeout|timeoutMs|timeoutSeconds|requestTimeout|AbortSignal\.timeout|signal|read_timeout|connect_timeout)\b/i;

const AGENT_FRAMEWORK_RE =
  /\b(?:StateGraph|create_react_agent|createReactAgent|AgentExecutor|new\s+Crew\s*\(|Crew\s*\(|GroupChat\s*\(|initiate_chat\s*\()/;
const AGENT_LIMIT_RE =
  /\b(?:recursion_limit|recursionLimit|max_iterations|maxIterations|max_iter|max_round|max_turns|maxTurns|maxSteps|max_steps|stopWhen|stepCountIs)\b/;

const HIGH_RETRIES_RE = /\b(?:maxRetries|max_retries|num_retries|retries)\s*[:=]\s*(\d+)\b/;
const BACKOFF_BUDGET_RE = /(?:backoff|jitter|budget|maxCost|tokenBudget|max_spend|costCap)/i;

const LOOP_START_RE = /\b(?:for\s*\(|for\s+[a-zA-Z_][\w,\s]*\s+in\s+|while\s*\(|while\s+True\b|\.map\s*\(|\.forEach\s*\()/;
const LOOP_ROUTING_OR_CACHE_RE = /\b(?:batch|batches\.create|cache|cached|memoize|router|routeModel|cheapModel|mini|flash|haiku)\b/i;

const FRONTIER_RE = new RegExp(
  `['"](${FRONTIER_EXPENSIVE_MODELS.map(escapeRegExp).join('|')})(?:-[0-9]{4}[^'"]*)?['"]`,
  'i',
);

const SYSTEM_PROMPT_RE = /(?:role\s*[:=]\s*['"]system['"]|\bsystem\s*[:=]\s*['"`]|\bsystem_instruction\s*[:=])/;
const PROMPT_CACHE_OR_BUDGET_RE = /\b(?:cache_control|cachedContent|prompt_cache_key|ephemeral|tokenBudget|max_budget|maxBudget|trackUsage|usage\.prompt_tokens|usage\.input_tokens)\b/i;

const FOCUS_TAG_RE = /\b(?:tenant|tenant_id|tenantId|customer|customer_id|customerId|organization|org_id|cost_center|costCenter)\b/i;
const FOCUS_FEATURE_RE = /\b(?:feature|service|workload|product|component|env|environment)\b/i;
const METADATA_CONTAINER_RE = /\b(?:metadata|extra_headers|defaultHeaders|default_headers|tags|labels|user)\b/;

const FANOUT_RE = /\b(?:n|candidate_count|candidateCount|best_of)\s*[:=]\s*([2-9]|\d{2,})\b/;
const MAX_TOKENS_NUM_RE = /\b(?:max_tokens|max_completion_tokens|max_output_tokens|maxOutputTokens|maxTokens)\s*[:=]\s*(\d+)\b/;

const LEGACY_API_RE = new RegExp(
  '(?:[\'"]https?://[^\'"]*/v1/completions[\'"]' +
  '|(?<!chat\\.)\\bcompletions\\.create\\s*\\(' +
  '|\\bopenai\\.ChatCompletion\\.create\\b' +
  '|OpenAI-Beta[\'"]?\\s*[:=]\\s*[\'"]?assistants=v1)',
);

function isCommentLine(line) {
  const t = line.trim();
  return t.startsWith('//') || t.startsWith('#') || t.startsWith('*') || t.startsWith('/*');
}

function getWindow(lines, idx, before = 2, after = 14) {
  const start = Math.max(0, idx - before);
  const end = Math.min(lines.length, idx + after + 1);
  return lines.slice(start, end).join('\n');
}

export function scanFileForLlmRules(fileEntry, config = {}, modelInventory = []) {
  const { path: relPath, content, kind } = fileEntry;
  const findings = [];
  if (!content || kind === 'ignore') return findings;

  const lines = content.split('\n');
  const allowedSet = new Set((config.allowedLegacyModels || []).map((m) => String(m).toLowerCase()));
  const maxTokensCeiling = config.maxTokensCeiling ?? 32768;
  const maxRetriesCeiling = config.maxRetriesCeiling ?? 5;

  const fileHasFocusMeta =
    METADATA_CONTAINER_RE.test(content) && (FOCUS_TAG_RE.test(content) || FOCUS_FEATURE_RE.test(content));
  const fileHasPromptCacheOrBudget = PROMPT_CACHE_OR_BUDGET_RE.test(content);
  const fileHasTimeout = TIMEOUT_RE.test(content);

  let flaggedFocusInFile = false;
  let flaggedCacheInFile = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lineNum = i + 1;
    if (!line.trim() || isCommentLine(line)) continue;

    // LLM-001..004: Retired or scheduled-retirement model IDs
    const matchedOnLine = new Set();
    for (const { model, re } of MODEL_MATCHERS) {
      if (allowedSet.has(model.id.toLowerCase())) continue;
      if (re.test(line)) {
        // Avoid substring double-flagging if a longer model ID already matched on same line
        if ([...matchedOnLine].some((m) => m.includes(model.id) && m !== model.id)) continue;
        matchedOnLine.add(model.id);
        modelInventory.push({
          modelId: model.id,
          provider: model.provider,
          status: model.status,
          sunsetDate: model.sunsetDate,
          replacement: model.replacement,
          file: relPath,
          line: lineNum,
        });
        findings.push(
          createFinding(RULE_MAP.get(model.ruleId), {
            file: relPath,
            line: lineNum,
            provider: model.provider,
            message: `${model.status === 'retired' ? 'Retired' : 'Scheduled-retirement'} ${model.provider} model '${model.id}' (sunset: ${model.sunsetDate}).`,
            evidence: truncate(line, 160),
            recommendation: `Migrate '${model.id}' to '${model.replacement}'.`,
            metadata: {
              modelId: model.id,
              status: model.status,
              sunsetDate: model.sunsetDate,
              replacement: model.replacement,
            },
          }),
        );
      }
    }

    // LLM-004: Azure OpenAI legacy API versions
    for (const { ver, re } of AZURE_VER_MATCHERS) {
      if (re.test(line)) {
        modelInventory.push({
          modelId: `azure-api:${ver}`,
          provider: 'azure-openai',
          status: 'retired',
          sunsetDate: '2025-04-30',
          replacement: '2024-10-21 / 2025-04-01-preview',
          file: relPath,
          line: lineNum,
        });
        findings.push(
          createFinding(RULE_MAP.get('LLM-004'), {
            file: relPath,
            line: lineNum,
            provider: 'azure-openai',
            message: `Retired Azure OpenAI api_version '${ver}' detected.`,
            evidence: truncate(line, 160),
            recommendation: 'Upgrade Azure OpenAI api_version to a supported GA version (e.g. 2024-10-21 or newer).',
          }),
        );
      }
    }

    // LLM-005: Unpinned -latest model alias
    const latestMatch = line.match(LATEST_MODEL_RE);
    if (latestMatch) {
      const alias = latestMatch[1] || latestMatch[2];
      if (alias && !allowedSet.has(alias.toLowerCase())) {
        modelInventory.push({
          modelId: alias,
          provider: 'multi-provider',
          status: 'unpinned',
          sunsetDate: 'mutable',
          replacement: 'Pin explicit dated snapshot',
          file: relPath,
          line: lineNum,
        });
        findings.push(
          createFinding(RULE_MAP.get('LLM-005'), {
            file: relPath,
            line: lineNum,
            message: `Unpinned floating model alias '${alias}' risks silent behavior and token-cost drift.`,
            evidence: truncate(line, 160),
          }),
        );
      }
    }

    if (kind !== 'code') continue;

    // LLM-006, LLM-008, LLM-010, LLM-011, LLM-012 on LLM inference calls
    if (LLM_CALL_RE.test(line)) {
      const win = getWindow(lines, i, 3, 18);

      // LLM-006: missing max_tokens / max_output_tokens
      if (!MAX_TOKENS_RE.test(win)) {
        findings.push(
          createFinding(RULE_MAP.get('LLM-006'), {
            file: relPath,
            line: lineNum,
            message: 'LLM generation call omits explicit output token cap (max_tokens / max_output_tokens / maxTokens).',
            evidence: truncate(line, 160),
          }),
        );
      }

      // LLM-008: missing request timeout on call or client in file
      if (!TIMEOUT_RE.test(win) && !fileHasTimeout) {
        findings.push(
          createFinding(RULE_MAP.get('LLM-008'), {
            file: relPath,
            line: lineNum,
            message: 'LLM invocation lacks an explicit request timeout (timeout / AbortSignal.timeout).',
            evidence: truncate(line, 160),
          }),
        );
      }

      // LLM-007: Tool-calling generateText/streamText without maxSteps / stopWhen
      if (/\b(?:generateText|streamText)\s*\(/.test(line) && /\btools\s*:/.test(win) && !AGENT_LIMIT_RE.test(win)) {
        findings.push(
          createFinding(RULE_MAP.get('LLM-007'), {
            file: relPath,
            line: lineNum,
            message: 'Tool-calling LLM agent loop omits maxSteps / stopWhen recursion ceiling.',
            evidence: truncate(line, 160),
          }),
        );
      }

      // LLM-010: Expensive frontier model inside loop without routing/batch/cache
      const prevContext = lines.slice(Math.max(0, i - 10), i + 1).join('\n');
      const frontierMatch = win.match(FRONTIER_RE);
      if (LOOP_START_RE.test(prevContext) && frontierMatch && !LOOP_ROUTING_OR_CACHE_RE.test(prevContext + '\n' + win)) {
        findings.push(
          createFinding(RULE_MAP.get('LLM-010'), {
            file: relPath,
            line: lineNum,
            message: `Expensive frontier model '${frontierMatch[1]}' invoked inside an iteration loop without model routing, Batch API, or caching.`,
            evidence: truncate(line, 160),
          }),
        );
      }

      // LLM-011: System prompt / multi-turn call without prompt caching or token-budget instrumentation
      if (SYSTEM_PROMPT_RE.test(win) && !fileHasPromptCacheOrBudget && !flaggedCacheInFile) {
        flaggedCacheInFile = true;
        findings.push(
          createFinding(RULE_MAP.get('LLM-011'), {
            file: relPath,
            line: lineNum,
            message: 'LLM call with system prompt lacks prompt caching (cache_control/cachedContent) or token-budget usage instrumentation.',
            evidence: truncate(line, 160),
          }),
        );
      }

      // LLM-012: Missing FOCUS FinOps cost-allocation tags/metadata
      if (!fileHasFocusMeta && !flaggedFocusInFile) {
        flaggedFocusInFile = true;
        findings.push(
          createFinding(RULE_MAP.get('LLM-012'), {
            file: relPath,
            line: lineNum,
            message: 'LLM invocation lacks FOCUS FinOps cost-allocation metadata/tags (tenant/customer, feature/service, env).',
            evidence: truncate(line, 160),
          }),
        );
      }
    }

    // LLM-008: LLM SDK client instantiation missing timeout
    if (LLM_CLIENT_INIT_RE.test(line)) {
      const win = getWindow(lines, i, 1, 8);
      if (!TIMEOUT_RE.test(win)) {
        findings.push(
          createFinding(RULE_MAP.get('LLM-008'), {
            file: relPath,
            line: lineNum,
            message: 'LLM SDK client initialized without an explicit request timeout.',
            evidence: truncate(line, 160),
          }),
        );
      }
    }

    // LLM-007: Agent frameworks & unbounded while(true)/while True loops calling LLMs
    if (AGENT_FRAMEWORK_RE.test(line)) {
      const win = getWindow(lines, i, 2, 16);
      if (!AGENT_LIMIT_RE.test(win)) {
        findings.push(
          createFinding(RULE_MAP.get('LLM-007'), {
            file: relPath,
            line: lineNum,
            message: 'Agentic workflow (LangGraph/CrewAI/AutoGen) omits recursion_limit / max_iterations / max_round cap.',
            evidence: truncate(line, 160),
          }),
        );
      }
    } else if (/\bwhile\s*(?:\(\s*true\s*\)|True\s*:)/.test(line)) {
      const win = getWindow(lines, i, 0, 18);
      if (LLM_CALL_RE.test(win) && !AGENT_LIMIT_RE.test(win) && !/\b(?:steps|iter|attempt|count)\s*(?:>=|>|<=|<)\s*\d+/.test(win)) {
        findings.push(
          createFinding(RULE_MAP.get('LLM-007'), {
            file: relPath,
            line: lineNum,
            message: 'Unbounded while(true)/while True agent loop invokes an LLM without a max-iteration guard.',
            evidence: truncate(line, 160),
          }),
        );
      }
    }

    // LLM-009: High retry count or retry without backoff/budget
    const retryMatch = line.match(HIGH_RETRIES_RE);
    if (retryMatch) {
      const count = Number.parseInt(retryMatch[1], 10);
      const win = getWindow(lines, i, 2, 6);
      if (count > maxRetriesCeiling || (count >= 2 && !BACKOFF_BUDGET_RE.test(win))) {
        findings.push(
          createFinding(RULE_MAP.get('LLM-009'), {
            file: relPath,
            line: lineNum,
            message:
              count > maxRetriesCeiling
                ? `Excessive LLM retry count (${count} > policy ceiling ${maxRetriesCeiling}) risks runaway retry token spend.`
                : `LLM retry setting (${count}) lacks exponential backoff or budget cap.`,
            evidence: truncate(line, 160),
          }),
        );
      }
    }

    // LLM-013: Fan-out multiplier (n > 1 / candidate_count > 1 / best_of > 1) or oversized max_tokens
    const fanoutMatch = line.match(FANOUT_RE);
    if (fanoutMatch) {
      const win = getWindow(lines, i, 8, 8);
      if (LLM_CALL_RE.test(win) || /\bmodel\s*[:=]/.test(win)) {
        findings.push(
          createFinding(RULE_MAP.get('LLM-013'), {
            file: relPath,
            line: lineNum,
            message: `Multi-completion fan-out multiplier (${fanoutMatch[0].trim()}) multiplies LLM token spend by ${fanoutMatch[1]}x.`,
            evidence: truncate(line, 160),
          }),
        );
      }
    }
    const maxTokNum = line.match(MAX_TOKENS_NUM_RE);
    if (maxTokNum) {
      const tokVal = Number.parseInt(maxTokNum[1], 10);
      if (Number.isFinite(tokVal) && tokVal > maxTokensCeiling) {
        findings.push(
          createFinding(RULE_MAP.get('LLM-013'), {
            file: relPath,
            line: lineNum,
            message: `Output token cap (${tokVal}) exceeds policy ceiling (${maxTokensCeiling}).`,
            evidence: truncate(line, 160),
          }),
        );
      }
    }

    // LLM-014: Deprecated legacy API endpoints / headers
    if (LEGACY_API_RE.test(line)) {
      findings.push(
        createFinding(RULE_MAP.get('LLM-014'), {
          file: relPath,
          line: lineNum,
          message: 'Deprecated legacy LLM completion endpoint, v0 SDK method, or Assistants v1 beta header detected.',
          evidence: truncate(line, 160),
        }),
      );
    }
  }

  return findings;
}
