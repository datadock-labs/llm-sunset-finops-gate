import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const CLI_PATH = path.join(REPO_ROOT, 'bin', 'cli.mjs');
const ACTION_PATH = path.join(REPO_ROOT, 'bin', 'action-entry.mjs');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeRel(root, rel, content) {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
  return abs;
}

function runNode(scriptPath, args = [], env = {}) {
  return spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: REPO_ROOT,
    env: { ...process.env, ...env },
    encoding: 'utf8',
  });
}

function parseGitHubOutput(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    if (!line) continue;
    const eq = line.indexOf('=');
    if (eq > 0) out[line.slice(0, eq)] = line.slice(eq + 1);
  }
  return out;
}

describe('CLI & GitHub Action E2E (M57)', () => {
  it('CLI: --help, --version, and rules --json expose all 14 LLM rules', () => {
    const help = runNode(CLI_PATH, ['--help']);
    assert.equal(help.status, 0);
    assert.ok(help.stdout.includes('LLM Model Sunset & AI Token FinOps Gate'));

    assert.equal(runNode(CLI_PATH, ['--version']).stdout.trim(), '1.0.0');

    const rules = runNode(CLI_PATH, ['rules', '--json']);
    assert.equal(rules.status, 0);
    const list = JSON.parse(rules.stdout);
    assert.equal(list.length, 14);
    assert.equal(list[0].id, 'LLM-001');
    assert.equal(list[13].id, 'LLM-014');
  });

  it('CLI: scans workspace, writes SARIF/CSV/JSON, supports --strict, --fail-on none, and --disable-rules', () => {
    const tmp = makeTempDir('llm-cli-');
    try {
      writeRel(tmp, 'config.json', JSON.stringify({ model: 'claude-3-5-sonnet-latest' }));
      assert.equal(runNode(CLI_PATH, ['scan', tmp]).status, 0);
      assert.equal(runNode(CLI_PATH, ['scan', tmp, '--strict']).status, 1);

      writeRel(tmp, 'legacy.py', 'MODEL = "gemini-1.0-pro"\n');
      const sarif = path.join(tmp, 'out.sarif');
      const csv = path.join(tmp, 'out.csv');
      const jsonFile = path.join(tmp, 'out.json');
      const res = runNode(CLI_PATH, ['scan', tmp, '--sarif', sarif, '--csv', csv, '--json-file', jsonFile]);
      assert.equal(res.status, 1);
      assert.equal(JSON.parse(fs.readFileSync(sarif, 'utf8')).version, '2.1.0');
      assert.ok(fs.readFileSync(csv, 'utf8').includes('LLM-003'));
      assert.equal(JSON.parse(fs.readFileSync(jsonFile, 'utf8')).integrity.algorithm, 'SHA-256');

      assert.equal(runNode(CLI_PATH, ['scan', tmp, '--disable-rules', 'LLM-003']).status, 0);
      assert.equal(runNode(CLI_PATH, ['scan', tmp, '--fail-on', 'none']).status, 0);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('CLI: returns exit code 2 on invalid command, flag, or missing config', () => {
    assert.equal(runNode(CLI_PATH, ['invalid']).status, 2);
    assert.equal(runNode(CLI_PATH, ['--unknown']).status, 2);
    assert.equal(runNode(CLI_PATH, ['scan', '.', '--config', 'missing.json']).status, 2);
  });

  it('Action: writes GITHUB_OUTPUT, GITHUB_STEP_SUMMARY, annotations, SARIF, CSV, and JSON', () => {
    const tmp = makeTempDir('llm-act-');
    try {
      writeRel(tmp, 'src/ai.js', "const m = 'gpt-4-vision-preview';\n");
      const outPath = path.join(tmp, 'gh-out.txt');
      const sumPath = path.join(tmp, 'gh-sum.md');

      const res = runNode(ACTION_PATH, [], {
        GITHUB_WORKSPACE: tmp,
        INPUT_PATH: 'src',
        INPUT_SARIF_FILE: 'reports/llm.sarif',
        INPUT_CSV_FILE: 'reports/llm.csv',
        INPUT_JSON_FILE: 'reports/llm.json',
        INPUT_WRITE_SUMMARY: 'true',
        GITHUB_OUTPUT: outPath,
        GITHUB_STEP_SUMMARY: sumPath,
      });

      assert.equal(res.status, 1);
      assert.ok(res.stdout.includes('::error file=ai.js'));
      const outputs = parseGitHubOutput(fs.readFileSync(outPath, 'utf8'));
      assert.equal(outputs.status, 'fail');
      assert.equal(outputs['retired-models'], '1');
      assert.equal(outputs['sarif-file'], 'reports/llm.sarif');
      assert.ok(fs.readFileSync(sumPath, 'utf8').includes('Flagged Model Lifecycle Inventory'));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('Action: passes cleanly (exit 0) on modern bounded FOCUS-tagged LLM client', () => {
    const tmp = makeTempDir('llm-act-pass-');
    try {
      writeRel(
        tmp,
        'src/ai.js',
        `const client = new OpenAI({ apiKey: process.env.KEY, timeout: 20000, maxRetries: 2 }); // backoff budget
export async function ask(prompt) {
  return client.responses.create({
    model: 'gpt-4.1-mini-2025-04-14',
    max_output_tokens: 1024,
    metadata: { tenant: 'acme', feature: 'helpdesk', env: 'prod' },
    input: prompt,
  });
}
`,
      );
      const outPath = path.join(tmp, 'gh-out.txt');
      const res = runNode(ACTION_PATH, [], {
        GITHUB_WORKSPACE: tmp,
        INPUT_PATH: 'src',
        INPUT_STRICT: 'true',
        GITHUB_OUTPUT: outPath,
      });
      assert.equal(res.status, 0);
      const outputs = parseGitHubOutput(fs.readFileSync(outPath, 'utf8'));
      assert.equal(outputs.status, 'pass');
      assert.equal(outputs.total, '0');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
