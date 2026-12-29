import { resolveConfig, shouldFailGate } from './config.js';
import {
  ALL_RULES,
  RETIRED_MODEL_RULE_IDS,
  RULES,
  scanFileForLlmRules,
} from './rules/index.js';
import { classifyFile } from './scanner.js';
import {
  canonicalStringify,
  normalizeLineEndings,
  sha256Hex,
  sortFindings,
  toPosixPath,
} from './utils.js';

export const TOOL_NAME = 'llm-sunset-finops-gate';
export const TOOL_DISPLAY_NAME = 'LLM Model Sunset & AI Token FinOps Gate';
export const TOOL_VERSION = '1.0.0';
export const TOOL_URI = 'https://github.com/datadock-labs/llm-sunset-finops-gate';
export const PRIVACY_URI = 'https://datadock-labs.github.io/privacy/github-llm-sunset-finops-gate.html';

export { ALL_RULES, RETIRED_MODEL_RULE_IDS, RULES };

function applyPolicy(findings, config) {
  const disabled = new Set((config.disableRules || []).map((r) => String(r).toUpperCase()));
  const sevOverrides = config.ruleSeverities || {};
  const out = [];
  for (const f of findings) {
    if (disabled.has(f.ruleId)) continue;
    const override = sevOverrides[f.ruleId];
    if (override === 'off') continue;
    out.push({ ...f, severity: override || f.severity });
  }
  return sortFindings(out);
}

export function runPolicyGate(scanResult, config = {}) {
  const start = Date.now();
  const resolvedConfig = {
    failOn: config.failOn || 'error',
    strict: Boolean(config.strict),
    maxTokensCeiling: config.maxTokensCeiling ?? 32768,
    maxRetriesCeiling: config.maxRetriesCeiling ?? 5,
    allowedLegacyModels: config.allowedLegacyModels || [],
    disableRules: config.disableRules || [],
    ruleSeverities: config.ruleSeverities || {},
  };

  const disabled = new Set(resolvedConfig.disableRules.map((r) => String(r).toUpperCase()));
  const rulesEvaluated = RULES
    .filter((r) => !disabled.has(r.id) && resolvedConfig.ruleSeverities[r.id] !== 'off')
    .map((r) => r.id);

  const rawFindings = [];
  const modelInventory = [];
  let filesScanned = 0;

  for (const file of scanResult.files || []) {
    if (file.isBinary || file.skippedLarge || !file.kind || file.kind === 'ignore') continue;
    filesScanned += 1;
    rawFindings.push(...scanFileForLlmRules(file, resolvedConfig, modelInventory));
  }

  const findings = applyPolicy(rawFindings, resolvedConfig);

  let errors = 0;
  let warnings = 0;
  let notes = 0;
  let retiredModels = 0;
  let finopsRisks = 0;

  for (const f of findings) {
    if (f.severity === 'error') errors += 1;
    else if (f.severity === 'warning') warnings += 1;
    else notes += 1;

    if (RETIRED_MODEL_RULE_IDS.has(f.ruleId)) retiredModels += 1;
    else finopsRisks += 1;
  }

  const failed = shouldFailGate({
    errors,
    warnings,
    failOn: resolvedConfig.failOn,
    strict: resolvedConfig.strict,
  });

  const counts = {
    filesScanned,
    retiredModels,
    finopsRisks,
    errors,
    warnings,
    notes,
    total: findings.length,
  };

  const summarySha256 = sha256Hex(
    canonicalStringify({
      tool: TOOL_NAME,
      version: TOOL_VERSION,
      status: failed ? 'fail' : 'pass',
      counts,
      findings: findings.map((f) => ({
        ruleId: f.ruleId,
        severity: f.severity,
        file: f.file,
        line: f.line,
        message: f.message,
      })),
    }),
  );

  return {
    tool: {
      name: TOOL_NAME,
      displayName: TOOL_DISPLAY_NAME,
      version: TOOL_VERSION,
      informationUri: TOOL_URI,
      privacyUri: PRIVACY_URI,
    },
    status: failed ? 'fail' : 'pass',
    failed,
    failOn: resolvedConfig.failOn,
    strict: resolvedConfig.strict,
    externalEgress: false,
    piiCollected: false,
    rulesEvaluated,
    counts,
    modelInventory,
    summarySha256,
    durationMs: Date.now() - start,
    findings,
  };
}

export function scanContent(
  relPath,
  content,
  { kind = 'auto', rootDir = process.cwd(), configPath = '', overrides = {} } = {},
) {
  const config = resolveConfig({ rootDir, configPath, overrides });
  const posixRel = toPosixPath(relPath || 'agent.js');
  const normalized = normalizeLineEndings(content);
  const resolvedKind = kind && kind !== 'auto' ? String(kind).toLowerCase() : classifyFile(posixRel);
  const effectiveKind = resolvedKind === 'ignore' ? 'code' : resolvedKind;

  return runPolicyGate(
    {
      mode: 'content',
      rootDir,
      files: [{ path: posixRel, content: normalized, kind: effectiveKind, isBinary: false, skippedLarge: false }],
    },
    config,
  );
}

export function listRules({ family = '' } = {}) {
  const filter = String(family || '').trim().toLowerCase();
  const rules = filter ? RULES.filter((r) => r.family === filter) : RULES;
  return {
    tool: TOOL_NAME,
    version: TOOL_VERSION,
    externalEgress: false,
    total: rules.length,
    rules: rules.map((r) => ({ ...r })),
  };
}
