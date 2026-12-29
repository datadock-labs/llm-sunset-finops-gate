# LLM Model Sunset & AI Token FinOps Gate

Offline, zero-dependency Node ESM CLI & GitHub Action (`node24`) that blocks retired or scheduled-retirement LLM model IDs and runaway AI token spend across **OpenAI, Anthropic, Google Gemini / Vertex AI, AWS Bedrock, and Azure OpenAI**.

- **Zero runtime/dev dependencies** (`dependencies: {}`, `devDependencies: {}`)
- **Zero API keys, zero network egress, zero telemetry** (`externalEgress: false`, `piiCollected: false`)
- **Curated offline sunset catalog (60+ model IDs + Azure API versions)** with exact sunset dates and recommended replacements
- **14 deterministic rules (`LLM-001`..`LLM-014`)** covering model sunset cutoffs, unpinned `-latest` aliases, missing `max_tokens`/`max_output_tokens`, unbounded LangGraph/CrewAI/AutoGen/while-loop agents, missing request timeouts, unbounded retry storms, frontier models inside batch loops, prompt caching/token-budget instrumentation, and `FOCUS` FinOps cost-allocation tags
- **Deterministic CI outputs**: SARIF 2.1.0, GitHub Step Summary Markdown + model lifecycle inventory + SHA-256 digest, SHA-256 JSON integrity envelope, and RFC 4180 CSV (CWE-1236 protected)

## GitHub Action Usage (`node24`)

```yaml
name: LLM Sunset & FinOps Gate

on:
  pull_request:

jobs:
  llm-finops:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    permissions:
      contents: read
      security-events: write
    steps:
      - uses: actions/checkout@v4
        with:
          persist-credentials: false

      - uses: datadock-labs/llm-sunset-finops-gate@v1
        with:
          path: src
          fail-on: error
          sarif-file: llm-finops.sarif
          csv-file: llm-finops.csv
          json-file: llm-finops.json
          write-summary: "true"

      - uses: github/codeql-action/upload-sarif@v3
        if: always()
        with:
          sarif_file: llm-finops.sarif
```

### Inputs

| Input | Default | Description |
| --- | --- | --- |
| `path` | `.` | Directory to scan relative to workspace root (or absolute path). |
| `fail-on` | `error` | Failure threshold: `error`, `warning`, or `none`. |
| `strict` | `false` | Fail on warnings as well as errors (`true`/`false`). |
| `config` | `""` | Optional path to `.datadock-policy.json`. |
| `disable-rules` | `""` | Comma-separated rule IDs to disable (e.g. `LLM-011,LLM-012`). |
| `max-tokens-ceiling` | `32768` | Maximum allowed `max_tokens` ceiling before `LLM-013` warning. |
| `sarif-file` | `""` | Output path for SARIF 2.1.0 report. |
| `csv-file` | `""` | Output path for RFC 4180 CSV report. |
| `json-file` | `""` | Output path for deterministic SHA-256 JSON report envelope. |
| `write-summary` | `true` | Write Markdown summary table + SHA-256 digest to `GITHUB_STEP_SUMMARY`. |

### Outputs

| Output | Description |
| --- | --- |
| `status` | `pass` or `fail`. |
| `retired-models` | Count of retired / scheduled-retirement model ID findings (`LLM-001`..`LLM-004`). |
| `finops-risks` | Count of AI token FinOps & agent-loop guard findings (`LLM-005`..`LLM-014`). |
| `errors` | Total error-level findings. |
| `warnings` | Total warning-level findings. |
| `total` | Total findings across all severities. |
| `sarif-file` | Written SARIF 2.1.0 path, if requested. |

## Standalone CLI Usage

```bash
# Scan codebase, IaC, and configs for retired LLM IDs and FinOps risks
node bin/cli.mjs scan ./src --sarif llm-finops.sarif --csv llm-finops.csv --json-file llm-finops.json

# Strict FinOps mode (fail on warnings too)
node bin/cli.mjs scan ./src --strict

# List all 14 deterministic rules
node bin/cli.mjs rules --json
```

## Rules (`LLM-001`..`LLM-014`)

| Rule ID | Family | Severity | Description |
| --- | --- | --- | --- |
| `LLM-001` | `openai-sunset` | `error` | Retired/deprecated OpenAI model ID (`gpt-3.5-turbo-0301/0613/1106`, `gpt-4-0314/0613/32k`, `gpt-4-vision-preview`, `gpt-4-turbo-preview`, `text-davinci-*`, `o1-preview`, `o1-mini`). |
| `LLM-002` | `anthropic-sunset` | `error` | Retired/deprecated Anthropic model ID (`claude-2`, `claude-2.1`, `claude-instant-*`, `claude-3-opus-20240229`, `claude-3-sonnet-20240229`, `claude-3-5-sonnet-20240620`). |
| `LLM-003` | `gemini-sunset` | `error` | Retired Google Gemini/PaLM model ID (`gemini-pro`, `gemini-1.0-pro`, `gemini-1.5-pro-001`, `gemini-1.5-flash-001`, `text-bison`, `palm-2`). |
| `LLM-004` | `cloud-ai-sunset` | `error` | Retired AWS Bedrock model ID or legacy Azure OpenAI deployment / 2023 preview `api_version`. |
| `LLM-005` | `unpinned-alias` | `warning` | Unpinned mutable `-latest` floating model alias. |
| `LLM-006` | `token-bounds` | `error` | Unbounded LLM generation call missing `max_tokens` / `max_output_tokens` / `maxTokens`. |
| `LLM-007` | `agent-loop-guard` | `error` | Recursive AI agent loop (LangGraph/CrewAI/AutoGen/tools/while-loop) missing `recursion_limit`/`max_iterations`/`maxSteps`. |
| `LLM-008` | `request-timeout` | `error` | LLM SDK client or call missing explicit request timeout. |
| `LLM-009` | `retry-budget` | `warning` | Excessive or unbounded LLM retries without backoff/budget cap. |
| `LLM-010` | `frontier-in-loop` | `warning` | Expensive frontier model invoked inside a batch/iteration loop without routing, batch API, or caching. |
| `LLM-011` | `prompt-caching` | `warning` | System-prompt / multi-turn LLM call missing prompt caching or token-budget tracking. |
| `LLM-012` | `focus-finops-tags` | `warning` | Missing `FOCUS` cost-allocation metadata/tags (`tenant`, `feature`, `env`) on LLM calls. |
| `LLM-013` | `fanout-spend` | `warning` | Multi-completion fan-out (`n > 1`, `candidate_count > 1`, `best_of > 1`) or oversized `max_tokens`. |
| `LLM-014` | `legacy-api` | `warning` | Deprecated legacy `/v1/completions`, v0 SDK `ChatCompletion.create`, or `Assistants v1` header. |

## Privacy & Security

This action runs 100% locally inside your GitHub Actions runner with zero outbound network requests, zero API keys, and zero telemetry. Read the full privacy policy at [https://datadock-labs.github.io/privacy/github-llm-sunset-finops-gate.html](https://datadock-labs.github.io/privacy/github-llm-sunset-finops-gate.html).

## License

MIT — Copyright (c) 2026 DataDock Labs.
