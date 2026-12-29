import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { classifyFile, listRules, scanContent } from '../src/index.js';

function ids(report) {
  return report.findings.map((f) => f.ruleId);
}

describe('AI Token FinOps, Agent Loops & Telemetry Rules (LLM-006..LLM-014)', () => {
  it('classifies source code, JSON/YAML/TOML/TF/env configs, and ignores package-lock', () => {
    assert.equal(classifyFile('src/chat.ts'), 'code');
    assert.equal(classifyFile('agents/graph.py'), 'code');
    assert.equal(classifyFile('config/models.yaml'), 'config');
    assert.equal(classifyFile('infra/bedrock.tf'), 'config');
    assert.equal(classifyFile('.env.example'), 'config');
    assert.equal(classifyFile('package-lock.json'), 'ignore');
  });

  it('listRules filters by family accurately', () => {
    const all = listRules();
    assert.equal(all.total, 14);
    assert.equal(listRules({ family: 'agent-loop-guard' }).rules[0].id, 'LLM-007');
  });

  it('LLM-006: flags unbounded OpenAI/Anthropic/Gemini/Bedrock/Vercel AI SDK calls missing max_tokens', () => {
    const badJs = `const res = await client.chat.completions.create({
  model: 'gpt-4.1-mini',
  messages: [{ role: 'user', content: q }],
  timeout: 15000,
});`;
    assert.ok(ids(scanContent('src/chat.js', badJs)).includes('LLM-006'));

    const goodJs = `const res = await client.chat.completions.create({
  model: 'gpt-4.1-mini',
  max_completion_tokens: 1024,
  messages: [{ role: 'user', content: q }],
  timeout: 15000,
  metadata: { tenant: 'acme', feature: 'chat', env: 'prod' },
});`;
    assert.ok(!ids(scanContent('src/chat.js', goodJs)).includes('LLM-006'));
  });

  it('LLM-007: flags LangGraph, CrewAI, AutoGen, tool-calling AI SDK, and while-true agent loops missing step caps', () => {
    const lgBad = 'const app = new StateGraph(State).compile();\nawait app.invoke({ messages });\n';
    assert.ok(ids(scanContent('src/agent.ts', lgBad)).includes('LLM-007'));

    const lgGood = 'const app = new StateGraph(State).compile();\nawait app.invoke({ messages }, { recursion_limit: 12 });\n';
    assert.ok(!ids(scanContent('src/agent.ts', lgGood)).includes('LLM-007'));

    const crewBad = 'crew = Crew(agents=[researcher], tasks=[task])\n';
    assert.ok(ids(scanContent('src/crew.py', crewBad)).includes('LLM-007'));

    const crewGood = 'crew = Crew(agents=[researcher], tasks=[task], max_iter=8)\n';
    assert.ok(!ids(scanContent('src/crew.py', crewGood)).includes('LLM-007'));

    const whileBad = 'while (true) {\n  await client.messages.create({ model: "claude-haiku-4-5", max_tokens: 200 });\n}\n';
    assert.ok(ids(scanContent('src/loop.js', whileBad)).includes('LLM-007'));

    const toolsBad = 'await generateText({ model: m, tools: { search }, maxTokens: 500, timeout: 10000 });\n';
    assert.ok(ids(scanContent('src/tools.ts', toolsBad)).includes('LLM-007'));

    const toolsGood = 'await generateText({ model: m, tools: { search }, maxSteps: 5, maxTokens: 500, timeout: 10000 });\n';
    assert.ok(!ids(scanContent('src/tools.ts', toolsGood)).includes('LLM-007'));
  });

  it('LLM-008: flags LLM SDK client init or call without timeout, passes when timeout configured', () => {
    assert.ok(ids(scanContent('src/oai.js', 'const client = new OpenAI({ apiKey: process.env.KEY });\n')).includes('LLM-008'));
    assert.ok(!ids(scanContent('src/oai.js', 'const client = new OpenAI({ apiKey: process.env.KEY, timeout: 20000 });\n')).includes('LLM-008'));
    assert.ok(ids(scanContent('src/ant.py', 'client = Anthropic(api_key=key)\n')).includes('LLM-008'));
    assert.ok(!ids(scanContent('src/ant.py', 'client = Anthropic(api_key=key, timeout=30.0)\n')).includes('LLM-008'));
  });

  it('LLM-009: flags excessive maxRetries (> 5) and retries without backoff or budget cap', () => {
    assert.ok(ids(scanContent('src/r.js', 'const c = new OpenAI({ timeout: 10000, maxRetries: 12 });\n')).includes('LLM-009'));
    assert.ok(ids(scanContent('src/r.js', 'const c = new OpenAI({ timeout: 10000, maxRetries: 4 });\n')).includes('LLM-009'));
    assert.ok(!ids(scanContent('src/r.js', 'const c = new OpenAI({ timeout: 10000, maxRetries: 3 }); // backoff budget guard\n')).includes('LLM-009'));
  });

  it('LLM-010: flags expensive frontier model inside batch/for/map loop without routing/batch/cache', () => {
    const badLoop = `for (const doc of documents) {
  await client.chat.completions.create({
    model: 'gpt-4o',
    max_tokens: 512,
    timeout: 15000,
  });
}`;
    assert.ok(ids(scanContent('src/batch.js', badLoop)).includes('LLM-010'));

    const goodLoop = `for (const doc of documents) {
  const cached = cache.get(doc.id);
  if (cached) continue;
  await client.chat.completions.create({
    model: 'gpt-4o',
    max_tokens: 512,
    timeout: 15000,
  });
}`;
    assert.ok(!ids(scanContent('src/batch.js', goodLoop)).includes('LLM-010'));
  });

  it('LLM-011: flags system-prompt LLM call missing prompt caching or token-budget tracking', () => {
    const bad = `await client.messages.create({
  model: 'claude-sonnet-4-5',
  max_tokens: 512,
  timeout: 15000,
  system: 'You are a helpful enterprise assistant...',
  messages: [{ role: 'user', content: q }],
});`;
    assert.ok(ids(scanContent('src/prompt.js', bad)).includes('LLM-011'));

    const good = `await client.messages.create({
  model: 'claude-sonnet-4-5',
  max_tokens: 512,
  timeout: 15000,
  system: [{ type: 'text', text: 'System', cache_control: { type: 'ephemeral' } }],
  messages: [{ role: 'user', content: q }],
});`;
    assert.ok(!ids(scanContent('src/prompt.js', good)).includes('LLM-011'));
  });

  it('LLM-012: flags missing FOCUS FinOps cost-allocation tags and passes when metadata has tenant/feature/env', () => {
    const bad = `await client.responses.create({
  model: 'gpt-4.1-mini',
  max_output_tokens: 500,
  timeout: 15000,
});`;
    assert.ok(ids(scanContent('src/finops.js', bad)).includes('LLM-012'));

    const good = `await client.responses.create({
  model: 'gpt-4.1-mini',
  max_output_tokens: 500,
  timeout: 15000,
  metadata: { tenant: 'org-42', feature: 'summary', env: 'prod' },
});`;
    assert.ok(!ids(scanContent('src/finops.js', good)).includes('LLM-012'));
  });

  it('LLM-013: flags n > 1 / candidate_count > 1 fan-out and max_tokens exceeding ceiling', () => {
    const badFanout = `await client.chat.completions.create({
  model: 'gpt-4.1-mini',
  n: 5,
  max_tokens: 64000,
  timeout: 15000,
});`;
    const res = scanContent('src/fanout.js', badFanout);
    assert.equal(res.findings.filter((f) => f.ruleId === 'LLM-013').length, 2);
  });

  it('LLM-014: flags legacy /v1/completions, v0 ChatCompletion.create, and Assistants v1 header', () => {
    assert.ok(ids(scanContent('src/old.js', "const url = 'https://api.openai.com/v1/completions';\n")).includes('LLM-014'));
    assert.ok(ids(scanContent('src/old.py', 'openai.ChatCompletion.create(model="gpt-4.1")\n')).includes('LLM-014'));
    assert.ok(ids(scanContent('src/old.js', "const headers = { 'OpenAI-Beta': 'assistants=v1' };\n")).includes('LLM-014'));
  });

  it('honors custom maxTokensCeiling policy override', () => {
    const code = 'const cfg = { max_tokens: 8000 };\n';
    assert.ok(!ids(scanContent('src/c.js', code)).includes('LLM-013'));
    assert.ok(ids(scanContent('src/c.js', code, { overrides: { maxTokensCeiling: 4096 } })).includes('LLM-013'));
  });
});
