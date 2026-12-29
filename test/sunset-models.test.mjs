import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MODEL_CATALOG, RULES, scanContent } from '../src/index.js';

function ids(report) {
  return report.findings.map((f) => f.ruleId);
}

describe('LLM Model Sunset Rules (LLM-001..LLM-005)', () => {
  it('exposes exactly 14 LLM rules and >= 55 curated sunset model entries', () => {
    assert.equal(RULES.length, 14);
    assert.equal(RULES[0].id, 'LLM-001');
    assert.equal(RULES[13].id, 'LLM-014');
    assert.ok(MODEL_CATALOG.length >= 55);
  });

  it('LLM-001: catches retired OpenAI GPT-3.5 snapshots (0301, 0613, 1106, 16k)', () => {
    for (const model of ['gpt-3.5-turbo-0301', 'gpt-3.5-turbo-0613', 'gpt-3.5-turbo-1106', 'gpt-3.5-turbo-16k']) {
      const res = scanContent('config.json', JSON.stringify({ model }));
      assert.ok(ids(res).includes('LLM-001'), `should flag ${model}`);
      assert.equal(res.counts.retiredModels, 1);
    }
  });

  it('LLM-001: catches retired OpenAI GPT-4 legacy, previews, Davinci, o1-preview & o1-mini', () => {
    for (const model of [
      'gpt-4-0314', 'gpt-4-0613', 'gpt-4-32k', 'gpt-4-vision-preview',
      'gpt-4-turbo-preview', 'text-davinci-003', 'o1-preview', 'o1-mini',
    ]) {
      const res = scanContent('agent.py', `MODEL = "${model}"\n`);
      assert.ok(ids(res).includes('LLM-001'), `should flag ${model}`);
    }
  });

  it('LLM-001: passes active pinned OpenAI models without false positives', () => {
    const res = scanContent('config.json', JSON.stringify({ model: 'gpt-4.1-mini-2025-04-14' }));
    assert.equal(res.counts.total, 0);
  });

  it('LLM-002: catches retired Anthropic Claude 2/2.1, Instant, Claude 3 Opus/Sonnet & 3.5 Sonnet 20240620', () => {
    for (const model of [
      'claude-2', 'claude-2.1', 'claude-instant-1.2',
      'claude-3-opus-20240229', 'claude-3-sonnet-20240229', 'claude-3-5-sonnet-20240620',
    ]) {
      const res = scanContent('config.yaml', `model: ${model}\n`);
      assert.ok(ids(res).includes('LLM-002'), `should flag ${model}`);
    }
  });

  it('LLM-002: passes active pinned Claude 4.x models', () => {
    const res = scanContent('config.yaml', 'model: claude-sonnet-4-5-20250929\n');
    assert.equal(res.counts.total, 0);
  });

  it('LLM-003: catches retired Google Gemini & PaLM models', () => {
    for (const model of ['gemini-pro', 'gemini-1.0-pro', 'gemini-1.5-pro-001', 'gemini-1.5-flash-001', 'text-bison', 'palm-2']) {
      const res = scanContent('.env.example', `GEMINI_MODEL=${model}\n`);
      assert.ok(ids(res).includes('LLM-003'), `should flag ${model}`);
    }
  });

  it('LLM-003: passes active Gemini 2.5 models', () => {
    const res = scanContent('.env.example', 'GEMINI_MODEL=gemini-2.5-flash\n');
    assert.equal(res.counts.total, 0);
  });

  it('LLM-004: catches retired AWS Bedrock model IDs and Azure OpenAI legacy deployments & API versions', () => {
    const bedrock = scanContent('infra/ai.tf', 'model_id = "anthropic.claude-v2:1"\nfallback = "amazon.titan-text-express-v1"\n');
    assert.equal(bedrock.findings.filter((f) => f.ruleId === 'LLM-004').length, 2);

    const azure = scanContent('azure.py', 'api_version = "2023-05-15"\ndeployment = "gpt-35-turbo-0613"\n');
    assert.equal(azure.findings.filter((f) => f.ruleId === 'LLM-004').length, 2);
  });

  it('LLM-005: flags unpinned -latest model aliases across code, YAML, and env files', () => {
    assert.ok(ids(scanContent('a.js', "const cfg = { model: 'claude-3-5-sonnet-latest' };\n")).includes('LLM-005'));
    assert.ok(ids(scanContent('a.yaml', 'model: gemini-pro-latest\n')).includes('LLM-005'));
    assert.ok(ids(scanContent('.env.example', 'OPENAI_MODEL=chatgpt-4o-latest\n')).includes('LLM-005'));
  });

  it('honors allowedLegacyModels policy override for deliberate grandfathering', () => {
    const res = scanContent('cfg.json', JSON.stringify({ model: 'gpt-4-0613' }), {
      overrides: { allowedLegacyModels: ['gpt-4-0613'] },
    });
    assert.equal(res.counts.total, 0);
  });
});
