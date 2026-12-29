import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  SARIF_VERSION,
  formatCsv,
  formatJson,
  formatMarkdown,
  formatSarif,
  scanContent,
} from '../src/index.js';

describe('Reporters (SARIF, CSV, JSON, Markdown) — M57', () => {
  const sampleReport = scanContent(
    'src/ai.js',
    "const client = new OpenAI({ apiKey: k });\nawait client.chat.completions.create({ model: 'gpt-3.5-turbo-0613', messages });\n",
  );

  it('formats valid SARIF 2.1.0 with LLM rules, provider properties, and zero egress', () => {
    const sarif = JSON.parse(formatSarif(sampleReport));
    assert.equal(sarif.version, SARIF_VERSION);
    assert.equal(sarif.runs[0].properties.externalEgress, false);
    assert.equal(sarif.runs[0].properties.piiCollected, false);
    assert.equal(sarif.runs[0].tool.driver.rules.length, 14);
    assert.ok(sarif.runs[0].results.some((r) => r.ruleId === 'LLM-001'));
  });

  it('formats deterministic SHA-256 JSON integrity envelope', () => {
    const parsed = JSON.parse(formatJson(sampleReport));
    assert.equal(parsed.integrity.algorithm, 'SHA-256');
    const copy = { ...parsed };
    delete copy.integrity;
    const expected = crypto.createHash('sha256').update(JSON.stringify(copy)).digest('hex');
    assert.equal(parsed.integrity.sha256, expected);
  });

  it('formats RFC 4180 CRLF CSV and neutralizes formula injection (CWE-1236)', () => {
    const csv = formatCsv(sampleReport);
    assert.ok(csv.includes('\r\n'));
    assert.ok(csv.startsWith('severity,ruleId,provider,family,file,line,message,recommendation\r\n'));

    const safe = formatCsv({
      ...sampleReport,
      findings: [{ ...sampleReport.findings[0], message: '@SUM(1,2)' }],
    });
    assert.ok(safe.includes("'@SUM(1,2)"));
  });

  it('formats Markdown Step Summary with Flagged Model Lifecycle Inventory and SHA-256 digest', () => {
    const md = formatMarkdown(sampleReport);
    assert.ok(md.includes('LLM Model Sunset & AI Token FinOps Gate'));
    assert.ok(md.includes('Flagged Model Lifecycle Inventory'));
    assert.ok(md.includes('gpt-3.5-turbo-0613'));
    assert.ok(md.includes('SHA-256 Digest'));
  });

  it('formats passing Markdown summary when zero findings exist', () => {
    const clean = scanContent('src/util.js', 'export const add = (a, b) => a + b;\n');
    assert.equal(clean.status, 'pass');
    assert.ok(formatMarkdown(clean).includes('**PASS**'));
  });
});
