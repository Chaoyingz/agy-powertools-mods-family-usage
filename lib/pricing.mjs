// Official Standard API baseline prices (USD per 1M tokens, output includes thinking).
const BASELINE_RATES = [
  { model: 'gemini-4-neon', input: 3.0, cache: 0.15, output: 15.0 },
  { model: 'gemini-4-carbon', input: 4.0, cache: 0.2, output: 20.0 },
  { model: 'gemini-4-argon', input: 4.0, cache: 0.2, output: 20.0 },
  { model: 'gemini-4-hydrogen', input: 1.5, cache: 0.075, output: 7.5 },
  { model: 'gemini-3-1-pro', input: 2.0, cache: 0.2, output: 12.0 },
  { model: 'gemini-3-8-flash', input: 0.5, cache: 0.05, output: 3.0 },
  { model: 'gemini-3-7-flash', input: 0.5, cache: 0.05, output: 3.0 },
  { model: 'gemini-3-6-flash', input: 0.5, cache: 0.05, output: 3.0 },
  { model: 'gemini-3-5-flash', input: 0.5, cache: 0.05, output: 3.0 },
  { model: 'claude-opus-5-5', input: 4.0, cache: 0.2, output: 20.0 },
  { model: 'claude-sonnet-5-5', input: 2.0, cache: 0.1, output: 10.0 },
  { model: 'claude-opus-4-6', input: 5.0, cache: 0.5, output: 25.0 },
  { model: 'claude-sonnet-4-6', input: 3.0, cache: 0.3, output: 15.0 },
  { model: 'gpt-oss-120b', input: 0.6, cache: 0.06, output: 2.4 }
];

export function normalizeModelKey(label = '') {
  return String(label || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/(claude-(?:opus|sonnet|haiku)-\d+)\.(\d+)/, '$1-$2')
    .replace(/(gemini-\d+)\.(\d+)/, '$1-$2');
}

function resolvePricingKey(request) {
  const raw = String(request?.model || request?.responseModel || '').trim();
  if (/orchestrator/i.test(raw)) {
    if (request?.role === 'execution' && /^orchestrator\b/i.test(raw)) return 'gemini-4-hydrogen';
    const claude = raw.match(/claude[\s-]*(opus|sonnet|haiku)[\s-]*(\d+)[.-](\d+)/i);
    if (claude) return `claude-${claude[1].toLowerCase()}-${claude[2]}-${claude[3]}`;
    if (/hydrogen/i.test(raw)) return 'gemini-4-hydrogen';
    if (/neon/i.test(raw)) return 'gemini-4-neon';
    if (/argon/i.test(raw)) return 'gemini-4-argon';
    if (/carbon/i.test(raw)) return 'gemini-4-carbon';
    if (request?.role === 'execution') return 'gemini-4-hydrogen';
    return 'gemini-4-carbon';
  }
  return normalizeModelKey(raw);
}

export function estimateRequestCostUsd(request) {
  if (!request || typeof request !== 'object') return null;
  const key = resolvePricingKey(request);
  if (!key) return null;
  let rate = BASELINE_RATES.find(r => r.model === key);
  if (!rate) {
    for (const candidate of BASELINE_RATES) {
      if (key.startsWith(`${candidate.model}-`) && (!rate || candidate.model.length > rate.model.length)) {
        rate = candidate;
      }
    }
  }
  if (!rate) return null;
  const input = Number.isFinite(request.inputTokens) && request.inputTokens > 0 ? request.inputTokens : 0;
  const cache = Number.isFinite(request.cacheReadTokens) && request.cacheReadTokens > 0 ? request.cacheReadTokens : 0;
  const output = Number.isFinite(request.outputTokens) && request.outputTokens > 0 ? request.outputTokens : 0;
  const cost = (input * rate.input + cache * rate.cache + output * rate.output) / 1e6;
  return Number.isFinite(cost) ? cost : null;
}
