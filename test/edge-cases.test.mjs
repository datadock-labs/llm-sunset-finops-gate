import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveConfig, runPolicyGate, scanContent, scanDirectory } from '../src/index.js';

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('M57 Edge Cases, Multi-SDK & Policy File Tests', () => {
  it('LLM-006 & LLM-008: catches Gemini generateContent and AWS Bedrock invoke_model missing maxOutputTokens / timeout', () => {
    const gemini = "await model.generateContent({ contents: [{ role: 'user', parts: [{ text: q }] }] });\n";
    const gRes = scanContent('src/gemini.js', gemini);
    assert.ok(gRes.findings.some((f) => f.ruleId === 'LLM-006'));
    assert.ok(gRes.findings.some((f) => f.ruleId === 'LLM-008'));

    const bedrock = 'resp = bedrock.invoke_model(modelId="anthropic.claude-sonnet-4-5-v1:0", body=payload)\n';
    const bRes = scanContent('src/bedrock.py', bedrock);
    assert.ok(bRes.findings.some((f) => f.ruleId === 'LLM-006'));
  });

  it('LLM-007: catches AutoGen GroupChat and initiate_chat without max_round / max_turns', () => {
    const bad = 'group = GroupChat(agents=[a, b], messages=[])\nuser.initiate_chat(assistant, message="go")\n';
    const res = scanContent('src/autogen.py', bad);
    assert.equal(res.findings.filter((f) => f.ruleId === 'LLM-007').length, 2);

    const good = 'group = GroupChat(agents=[a, b], messages=[], max_round=10)\nuser.initiate_chat(assistant, message="go", max_turns=6)\n';
    assert.ok(!scanContent('src/autogen.py', good).findings.some((f) => f.ruleId === 'LLM-007'));
  });

  it('LLM-010: catches expensive Claude Opus inside Python for-loop without routing/cache', () => {
    const py = `for item in items:
    client.messages.create(
        model="claude-opus-4-5",
        max_tokens=500,
        timeout=20.0,
        messages=[{"role": "user", "content": item}],
    )
`;
    assert.ok(scanContent('src/worker.py', py).findings.some((f) => f.ruleId === 'LLM-010'));
  });

  it('loads .datadock-policy.json from workspace root and honors ruleSeverities & maxRetriesCeiling', () => {
    const tmp = makeTempDir('llm-policy-');
    try {
      fs.writeFileSync(
        path.join(tmp, '.datadock-policy.json'),
        JSON.stringify({
          maxRetriesCeiling: 2,
          ruleSeverities: { 'LLM-009': 'error' },
          disableRules: ['LLM-012'],
        }),
        'utf8',
      );
      fs.writeFileSync(
        path.join(tmp, 'client.js'),
        'const c = new OpenAI({ timeout: 10000, maxRetries: 3 }); // backoff\n',
        'utf8',
      );
      const cfg = resolveConfig({ rootDir: tmp });
      const report = runPolicyGate(scanDirectory(tmp, cfg), cfg);
      assert.equal(report.status, 'fail');
      assert.equal(report.findings.length, 1);
      assert.equal(report.findings[0].ruleId, 'LLM-009');
      assert.equal(report.findings[0].severity, 'error');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('throws ConfigError on invalid failOn, invalid maxTokensCeiling, or malformed policy JSON', () => {
    const tmp = makeTempDir('llm-cfg-err-');
    try {
      assert.throws(() => resolveConfig({ rootDir: tmp, overrides: { failOn: 'fatal' } }), /Invalid 'failOn'/);
      assert.throws(() => resolveConfig({ rootDir: tmp, overrides: { maxTokensCeiling: 10 } }), /Invalid 'maxTokensCeiling'/);
      const badPath = path.join(tmp, 'bad.json');
      fs.writeFileSync(badPath, '[1,2,3]', 'utf8');
      assert.throws(() => resolveConfig({ rootDir: tmp, configPath: badPath }), /must contain a JSON object/);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
