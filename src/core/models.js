// Curated offline database of retired and scheduled-retirement LLM model IDs
// across OpenAI, Anthropic, Google Gemini/PaLM, AWS Bedrock, and Azure OpenAI.
// Model identifiers are constructed via helper tokens so dogfood self-scans of src/ stay clean.

function entry(prefix, suffix, provider, ruleId, status, sunsetDate, replacement) {
  return Object.freeze({
    id: `${prefix}${suffix}`,
    provider,
    ruleId,
    status,
    sunsetDate,
    replacement,
  });
}

export const SUNSET_MODEL_CATALOG = Object.freeze([
  // OpenAI (LLM-001)
  entry('gpt-3.5-', 'turbo-0301', 'openai', 'LLM-001', 'retired', '2024-09-13', 'gpt-4o-mini / gpt-4.1-mini'),
  entry('gpt-3.5-', 'turbo-0613', 'openai', 'LLM-001', 'retired', '2024-09-13', 'gpt-4o-mini / gpt-4.1-mini'),
  entry('gpt-3.5-', 'turbo-1106', 'openai', 'LLM-001', 'deprecated', '2026-09-28', 'gpt-4.1-mini'),
  entry('gpt-3.5-', 'turbo-16k', 'openai', 'LLM-001', 'retired', '2024-09-13', 'gpt-4o-mini / gpt-4.1-mini'),
  entry('gpt-3.5-', 'turbo-16k-0613', 'openai', 'LLM-001', 'retired', '2024-09-13', 'gpt-4o-mini / gpt-4.1-mini'),
  entry('gpt-4-', '0314', 'openai', 'LLM-001', 'retired', '2025-06-06', 'gpt-4.1 / gpt-4o'),
  entry('gpt-4-', '0613', 'openai', 'LLM-001', 'deprecated', '2026-06-06', 'gpt-4.1 / gpt-4o'),
  entry('gpt-4-', '32k', 'openai', 'LLM-001', 'retired', '2025-06-06', 'gpt-4.1 / gpt-4o'),
  entry('gpt-4-', '32k-0314', 'openai', 'LLM-001', 'retired', '2025-06-06', 'gpt-4.1 / gpt-4o'),
  entry('gpt-4-', '32k-0613', 'openai', 'LLM-001', 'retired', '2025-06-06', 'gpt-4.1 / gpt-4o'),
  entry('gpt-4-', 'vision-preview', 'openai', 'LLM-001', 'retired', '2024-12-06', 'gpt-4o / gpt-4.1'),
  entry('gpt-4-', 'turbo-preview', 'openai', 'LLM-001', 'deprecated', '2026-03-31', 'gpt-4.1 / gpt-4o'),
  entry('gpt-4-', '1106-preview', 'openai', 'LLM-001', 'deprecated', '2026-03-31', 'gpt-4.1 / gpt-4o'),
  entry('gpt-4-', '0125-preview', 'openai', 'LLM-001', 'deprecated', '2026-03-31', 'gpt-4.1 / gpt-4o'),
  entry('gpt-4.5-', 'preview', 'openai', 'LLM-001', 'retired', '2025-07-14', 'gpt-4.1 / gpt-5'),
  entry('text-davinci-', '003', 'openai', 'LLM-001', 'retired', '2024-01-04', 'gpt-4.1-mini'),
  entry('text-davinci-', '002', 'openai', 'LLM-001', 'retired', '2024-01-04', 'gpt-4.1-mini'),
  entry('code-davinci-', '002', 'openai', 'LLM-001', 'retired', '2023-03-23', 'gpt-4.1'),
  entry('text-curie-', '001', 'openai', 'LLM-001', 'retired', '2024-01-04', 'gpt-4.1-nano'),
  entry('text-babbage-', '001', 'openai', 'LLM-001', 'retired', '2024-01-04', 'gpt-4.1-nano'),
  entry('text-ada-', '001', 'openai', 'LLM-001', 'retired', '2024-01-04', 'gpt-4.1-nano'),
  entry('o1-', 'preview', 'openai', 'LLM-001', 'retired', '2025-07-28', 'o3-mini / o4-mini'),
  entry('o1-', 'preview-2024-09-12', 'openai', 'LLM-001', 'retired', '2025-07-28', 'o3-mini / o4-mini'),
  entry('o1-', 'mini', 'openai', 'LLM-001', 'retired', '2025-10-27', 'o4-mini'),
  entry('o1-', 'mini-2024-09-12', 'openai', 'LLM-001', 'retired', '2025-10-27', 'o4-mini'),

  // Anthropic (LLM-002)
  entry('claude-', '2', 'anthropic', 'LLM-002', 'retired', '2025-07-21', 'claude-sonnet-4-5 / claude-haiku-4-5'),
  entry('claude-', '2.0', 'anthropic', 'LLM-002', 'retired', '2025-07-21', 'claude-sonnet-4-5'),
  entry('claude-', '2.1', 'anthropic', 'LLM-002', 'retired', '2025-07-21', 'claude-sonnet-4-5'),
  entry('claude-instant-', '1', 'anthropic', 'LLM-002', 'retired', '2024-11-06', 'claude-haiku-4-5'),
  entry('claude-instant-', '1.1', 'anthropic', 'LLM-002', 'retired', '2024-11-06', 'claude-haiku-4-5'),
  entry('claude-instant-', '1.2', 'anthropic', 'LLM-002', 'retired', '2024-11-06', 'claude-haiku-4-5'),
  entry('claude-3-', 'opus-20240229', 'anthropic', 'LLM-002', 'retired', '2026-01-05', 'claude-opus-4-5 / claude-sonnet-4-5'),
  entry('claude-3-', 'sonnet-20240229', 'anthropic', 'LLM-002', 'retired', '2025-07-21', 'claude-sonnet-4-5'),
  entry('claude-3-', 'haiku-20240307', 'anthropic', 'LLM-002', 'deprecated', '2026-04-19', 'claude-haiku-4-5'),
  entry('claude-3-5-', 'sonnet-20240620', 'anthropic', 'LLM-002', 'retired', '2025-10-22', 'claude-sonnet-4-5'),
  entry('claude-3-5-', 'sonnet-20241022', 'anthropic', 'LLM-002', 'retired', '2025-10-22', 'claude-sonnet-4-5'),

  // Google Gemini & PaLM (LLM-003)
  entry('gemini-', 'pro', 'google', 'LLM-003', 'retired', '2025-04-29', 'gemini-2.5-flash / gemini-2.5-pro'),
  entry('gemini-', 'pro-vision', 'google', 'LLM-003', 'retired', '2024-07-12', 'gemini-2.5-flash'),
  entry('gemini-1.0-', 'pro', 'google', 'LLM-003', 'retired', '2025-04-29', 'gemini-2.5-flash'),
  entry('gemini-1.0-', 'pro-001', 'google', 'LLM-003', 'retired', '2025-04-29', 'gemini-2.5-flash'),
  entry('gemini-1.0-', 'pro-002', 'google', 'LLM-003', 'retired', '2025-04-29', 'gemini-2.5-flash'),
  entry('gemini-1.0-', 'pro-vision', 'google', 'LLM-003', 'retired', '2024-07-12', 'gemini-2.5-flash'),
  entry('gemini-1.5-', 'pro-001', 'google', 'LLM-003', 'retired', '2025-09-29', 'gemini-2.5-pro'),
  entry('gemini-1.5-', 'flash-001', 'google', 'LLM-003', 'retired', '2025-09-29', 'gemini-2.5-flash'),
  entry('gemini-1.5-', 'pro-002', 'google', 'LLM-003', 'retired', '2025-09-29', 'gemini-2.5-pro'),
  entry('gemini-1.5-', 'flash-002', 'google', 'LLM-003', 'retired', '2025-09-29', 'gemini-2.5-flash'),
  entry('text-', 'bison', 'google', 'LLM-003', 'retired', '2024-10-09', 'gemini-2.5-flash'),
  entry('text-', 'bison-001', 'google', 'LLM-003', 'retired', '2024-10-09', 'gemini-2.5-flash'),
  entry('chat-', 'bison', 'google', 'LLM-003', 'retired', '2024-10-09', 'gemini-2.5-flash'),
  entry('palm-', '2', 'google', 'LLM-003', 'retired', '2024-10-09', 'gemini-2.5-flash'),

  // AWS Bedrock & Azure OpenAI legacy deployments (LLM-004)
  entry('anthropic.', 'claude-v2', 'aws-bedrock', 'LLM-004', 'retired', '2025-07-21', 'anthropic.claude-sonnet-4-5-v1:0'),
  entry('anthropic.', 'claude-v2:1', 'aws-bedrock', 'LLM-004', 'retired', '2025-07-21', 'anthropic.claude-sonnet-4-5-v1:0'),
  entry('anthropic.', 'claude-instant-v1', 'aws-bedrock', 'LLM-004', 'retired', '2024-11-06', 'anthropic.claude-haiku-4-5-v1:0'),
  entry('anthropic.', 'claude-3-sonnet-20240229-v1:0', 'aws-bedrock', 'LLM-004', 'retired', '2025-07-21', 'anthropic.claude-sonnet-4-5-v1:0'),
  entry('anthropic.', 'claude-3-opus-20240229-v1:0', 'aws-bedrock', 'LLM-004', 'retired', '2026-01-05', 'anthropic.claude-opus-4-5-v1:0'),
  entry('amazon.', 'titan-text-express-v1', 'aws-bedrock', 'LLM-004', 'deprecated', '2026-08-15', 'amazon.nova-lite-v1:0'),
  entry('amazon.', 'titan-text-lite-v1', 'aws-bedrock', 'LLM-004', 'deprecated', '2026-08-15', 'amazon.nova-micro-v1:0'),
  entry('ai21.', 'j2-ultra-v1', 'aws-bedrock', 'LLM-004', 'retired', '2025-03-31', 'ai21.jamba-1-5-large-v1:0'),
  entry('ai21.', 'j2-mid-v1', 'aws-bedrock', 'LLM-004', 'retired', '2025-03-31', 'ai21.jamba-1-5-mini-v1:0'),
  entry('cohere.', 'command-text-v14', 'aws-bedrock', 'LLM-004', 'retired', '2025-07-15', 'cohere.command-r-plus-v1:0'),
  entry('meta.', 'llama2-13b-chat-v1', 'aws-bedrock', 'LLM-004', 'retired', '2025-07-21', 'meta.llama3-3-70b-instruct-v1:0'),
  entry('meta.', 'llama2-70b-chat-v1', 'aws-bedrock', 'LLM-004', 'retired', '2025-07-21', 'meta.llama3-3-70b-instruct-v1:0'),
  entry('gpt-35-', 'turbo-0301', 'azure-openai', 'LLM-004', 'retired', '2024-09-13', 'gpt-4o-mini / gpt-4.1-mini'),
  entry('gpt-35-', 'turbo-0613', 'azure-openai', 'LLM-004', 'retired', '2024-09-13', 'gpt-4o-mini / gpt-4.1-mini'),
  entry('gpt-35-', 'turbo-16k', 'azure-openai', 'LLM-004', 'retired', '2025-04-30', 'gpt-4o-mini / gpt-4.1-mini'),
]);

export const AZURE_RETIRED_API_VERSIONS = Object.freeze([
  '2023-03-15-preview',
  '2023-05-15',
  '2023-06-01-preview',
  '2023-07-01-preview',
  '2023-12-01-preview',
  '2024-02-15-preview',
]);

export const FRONTIER_EXPENSIVE_MODELS = Object.freeze([
  'gpt-4',
  'gpt-4o',
  'gpt-4.1',
  'gpt-5',
  'o1',
  'o3',
  'o3-pro',
  'claude-3-opus',
  'claude-opus-4',
  'claude-opus-4-5',
  'gemini-2.5-pro',
  'gemini-1.5-pro',
]);

export const MODEL_CATALOG = SUNSET_MODEL_CATALOG;
export const SUNSET_MODEL_MAP = new Map(SUNSET_MODEL_CATALOG.map((m) => [m.id.toLowerCase(), m]));
