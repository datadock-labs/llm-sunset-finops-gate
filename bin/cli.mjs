#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {
  ConfigError,
  TOOL_DISPLAY_NAME,
  TOOL_VERSION,
  formatCsv,
  formatJson,
  formatMarkdown,
  formatSarif,
  listRules,
  resolveConfig,
  runPolicyGate,
  scanDirectory,
} from '../src/index.js';

const USAGE = `${TOOL_DISPLAY_NAME} v${TOOL_VERSION}

Usage:
  llm-finops-gate scan [dir] [options]
  llm-finops-gate rules [--family <family>] [--json]

Options:
  --config <file>          Path to .datadock-policy.json config file
  --sarif <file>           Write SARIF 2.1.0 report to file
  --csv <file>             Write RFC 4180 CSV report to file
  --json-file <file>       Write deterministic SHA-256 JSON report to file
  --json                   Output deterministic JSON report to stdout
  --markdown               Output Markdown summary report to stdout
  --fail-on <level>        Failure threshold: error | warning | none (default: error)
  --strict                 Fail on warnings as well as errors
  --disable-rules <r1,r2>  Comma-separated list of rule IDs to disable
  --disable <r1,r2>        Alias for --disable-rules
  --max-tokens-ceiling <n> Ceiling for LLM-013 max_tokens check (default: 32768)
  --family <family>        Filter rules list by family
  -h, --help               Show help
  -v, --version            Show version

Exit codes:
  0  Policy gate passed
  1  Policy violation exceeded failure threshold
  2  Usage, configuration, or runtime error
`;

class UsageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UsageError';
  }
}

function readFlagValue(argv, index, flagName) {
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new UsageError(`Missing value for option '${flagName}'.`);
  }
  return value;
}

function parseArgs(argv) {
  const opts = {
    command: null,
    positionals: [],
    configPath: '',
    sarifFile: '',
    csvFile: '',
    jsonFile: '',
    format: 'text',
    failOn: undefined,
    strict: undefined,
    disableRules: undefined,
    maxTokensCeiling: undefined,
    family: '',
    help: false,
    version: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg === '-v' || arg === '--version') {
      opts.version = true;
    } else if (arg === '--json') {
      opts.format = 'json';
    } else if (arg === '--markdown') {
      opts.format = 'markdown';
    } else if (arg === '--strict') {
      opts.strict = true;
    } else if (arg === '--config') {
      opts.configPath = readFlagValue(argv, i, '--config');
      i += 1;
    } else if (arg.startsWith('--config=')) {
      opts.configPath = arg.slice('--config='.length);
    } else if (arg === '--sarif') {
      opts.sarifFile = readFlagValue(argv, i, '--sarif');
      i += 1;
    } else if (arg.startsWith('--sarif=')) {
      opts.sarifFile = arg.slice('--sarif='.length);
    } else if (arg === '--csv') {
      opts.csvFile = readFlagValue(argv, i, '--csv');
      i += 1;
    } else if (arg.startsWith('--csv=')) {
      opts.csvFile = arg.slice('--csv='.length);
    } else if (arg === '--json-file') {
      opts.jsonFile = readFlagValue(argv, i, '--json-file');
      i += 1;
    } else if (arg.startsWith('--json-file=')) {
      opts.jsonFile = arg.slice('--json-file='.length);
    } else if (arg === '--fail-on') {
      opts.failOn = readFlagValue(argv, i, '--fail-on');
      i += 1;
    } else if (arg.startsWith('--fail-on=')) {
      opts.failOn = arg.slice('--fail-on='.length);
    } else if (arg === '--disable-rules' || arg === '--disable') {
      opts.disableRules = readFlagValue(argv, i, arg);
      i += 1;
    } else if (arg.startsWith('--disable-rules=')) {
      opts.disableRules = arg.slice('--disable-rules='.length);
    } else if (arg.startsWith('--disable=')) {
      opts.disableRules = arg.slice('--disable='.length);
    } else if (arg === '--max-tokens-ceiling') {
      opts.maxTokensCeiling = readFlagValue(argv, i, '--max-tokens-ceiling');
      i += 1;
    } else if (arg.startsWith('--max-tokens-ceiling=')) {
      opts.maxTokensCeiling = arg.slice('--max-tokens-ceiling='.length);
    } else if (arg === '--family') {
      opts.family = readFlagValue(argv, i, '--family');
      i += 1;
    } else if (arg.startsWith('--family=')) {
      opts.family = arg.slice('--family='.length);
    } else if (arg.startsWith('-')) {
      throw new UsageError(`Unknown option: '${arg}'. Run with --help for usage.`);
    } else {
      opts.positionals.push(arg);
    }
  }

  if (opts.positionals.length > 0) {
    const first = opts.positionals[0];
    if (first === 'scan' || first === 'rules') {
      opts.command = first;
      opts.positionals = opts.positionals.slice(1);
    } else {
      throw new UsageError(`Unknown command: '${first}'. Expected scan or rules.`);
    }
  }

  return opts;
}

function writeFileEnsuringDir(filePath, content) {
  const resolved = path.resolve(filePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, content, 'utf8');
  return resolved;
}

function formatTextReport(report) {
  const lines = [];
  const c = report.counts;
  lines.push(
    `LLM Sunset & FinOps Gate ${report.status.toUpperCase()} | files=${c.filesScanned} | retired=${c.retiredModels} | finops=${c.finopsRisks} | errors=${c.errors} | warnings=${c.warnings} | total=${c.total} | ${report.durationMs}ms`,
  );

  if (report.findings.length === 0) {
    lines.push('No retired LLM model IDs or AI token FinOps violations found.');
    return `${lines.join('\n')}\n`;
  }

  lines.push('');
  for (const f of report.findings) {
    const tag = f.severity === 'error' ? 'ERROR' : f.severity === 'note' ? 'NOTE ' : 'WARN ';
    lines.push(`[${tag}] ${f.ruleId} (${f.provider}) ${f.file}:${f.line} — ${f.message}`);
    if (f.recommendation) {
      lines.push(`        fix: ${f.recommendation}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.help) {
    process.stdout.write(USAGE);
    process.exitCode = 0;
    return;
  }

  if (opts.version) {
    process.stdout.write(`${TOOL_VERSION}\n`);
    process.exitCode = 0;
    return;
  }

  const command = opts.command || 'scan';

  if (command === 'rules') {
    const payload = listRules({ family: opts.family });
    if (opts.format === 'json') {
      process.stdout.write(`${JSON.stringify(payload.rules, null, 2)}\n`);
    } else {
      for (const r of payload.rules) {
        process.stdout.write(
          `${r.id} (${r.defaultSeverity}, ${r.family}) — ${r.title}\n  ${r.description}\n`,
        );
      }
    }
    process.exitCode = 0;
    return;
  }

  if (opts.positionals.length > 1) {
    throw new UsageError(`Unexpected extra argument: '${opts.positionals[1]}'.`);
  }
  const rootDir = path.resolve(opts.positionals[0] || '.');
  const config = resolveConfig({
    rootDir,
    configPath: opts.configPath,
    overrides: {
      failOn: opts.failOn,
      strict: opts.strict,
      disableRules: opts.disableRules,
      maxTokensCeiling: opts.maxTokensCeiling,
    },
  });

  const scanResult = scanDirectory(rootDir, config);
  const report = runPolicyGate(scanResult, config);

  if (opts.sarifFile) {
    writeFileEnsuringDir(opts.sarifFile, formatSarif(report));
  }
  if (opts.csvFile) {
    writeFileEnsuringDir(opts.csvFile, formatCsv(report));
  }
  if (opts.jsonFile) {
    writeFileEnsuringDir(opts.jsonFile, formatJson(report));
  }

  if (opts.format === 'json') {
    process.stdout.write(formatJson(report));
  } else if (opts.format === 'markdown') {
    process.stdout.write(formatMarkdown(report));
  } else {
    process.stdout.write(formatTextReport(report));
  }

  process.exitCode = report.failed ? 1 : 0;
}

try {
  main();
} catch (err) {
  if (err instanceof UsageError || err instanceof ConfigError) {
    process.stderr.write(`Error: ${err.message}\n`);
    process.exitCode = 2;
  } else {
    process.stderr.write(`Error: ${err.message}\n`);
    process.exitCode = 2;
  }
}
