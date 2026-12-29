# Changelog

All notable changes to `@datadock-labs/llm-sunset-finops-gate` will be documented in this file.

## [1.0.0] - 2026-12-29

### Added
- Zero-dependency offline LLM model retirement/sunset catalog covering 60+ legacy OpenAI, Anthropic, Google Gemini/PaLM, AWS Bedrock, and Azure OpenAI model IDs and retired Azure API versions (`src/core/models.js`).
- 14 deterministic model lifecycle and AI token FinOps rules (`LLM-001`..`LLM-014`).
- Deterministic SARIF 2.1.0, RFC 4180 CSV (CWE-1236 protected), SHA-256 JSON envelope, and GitHub Step Summary Markdown (with model lifecycle inventory table) reporters.
- GitHub Marketplace Action `node24` entry point (`bin/action-entry.mjs`, `action.yml`) and standalone CLI (`bin/cli.mjs`).
- Comprehensive `node:test` test suite covering all 14 rules, multi-provider sunset catalogs, reporters, CLI/Action E2E, and hygiene.
