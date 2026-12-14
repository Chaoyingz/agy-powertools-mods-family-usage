import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { estimateRequestCostUsd, normalizeModelKey } from './pricing.mjs';

const HALF_HOUR_MS = 1_800_000;
const FIVE_HOURS_MS = 5 * 3_600_000;
const DAY_MS = 86_400_000;
const SEVEN_DAYS_MS = 7 * DAY_MS;

function readJsonSafe(filePath) {
  try {
    if (!existsSync(filePath)) return null;
    const raw = readFileSync(filePath, 'utf8');
    if (!raw.trim()) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function maskEmail(email = '') {
  const clean = String(email || '').trim().toLowerCase();
  const at = clean.indexOf('@');
  if (at <= 0) return '';
  const local = clean.slice(0, at);
  const domain = clean.slice(at + 1);
  if (!domain) return '';
  const visible = local.length <= 2 ? local[0] : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

function quotaGroupKey(groupName = '', bucketId = '') {
  const combined = `${groupName} ${bucketId}`;
  if (/argon/i.test(combined)) return 'argon';
  if (/claude|gpt|\b3p\b/i.test(combined)) return 'claude';
  if (/gemini/i.test(combined)) return 'gemini';
  return 'other';
}

function requestPoolKey(modelLabel = '') {
  const raw = String(modelLabel || '');
  if (/claude|gpt/i.test(raw)) return 'claude';
  if (/argon/i.test(raw)) return 'argon';
  return 'gemini';
}

function friendlyGroupName(groupKey, fallback = '') {
  if (groupKey === 'gemini') return 'Gemini';
  if (groupKey === 'claude') return 'Claude / GPT';
  if (groupKey === 'argon') return 'Argon';
  return fallback || '配额';
}

function extractQuotasFromGroups(groups) {
  if (!Array.isArray(groups)) return [];
  const out = [];
  const seen = new Set();
  for (const g of groups) {
    const groupNameRaw = String(g?.displayName || '');
    for (const b of Array.isArray(g?.buckets) ? g.buckets : []) {
      if (!b || b.disabled === true) continue;
      const bucketId = String(b.bucketId || '');
      const win = b.window === 'weekly' || /weekly/i.test(bucketId) ? 'weekly' : '5h';
      const frac = typeof b.remainingFraction === 'number' && Number.isFinite(b.remainingFraction)
        ? Math.max(0, Math.min(1, b.remainingFraction))
        : (typeof b.remainingPercent === 'number' && Number.isFinite(b.remainingPercent)
          ? Math.max(0, Math.min(1, b.remainingPercent / 100))
          : null);
      if (frac === null) continue;
      const key = quotaGroupKey(groupNameRaw, bucketId);
      const dedupeKey = `${key}:${win}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      const rawReset = Number(b.resetTimeMs ?? b.resetAt);
      const resetTimeMs = Number.isFinite(rawReset) && rawReset > 0 ? Math.floor(rawReset) : null;
      out.push({
        groupKey: key,
        groupName: friendlyGroupName(key, groupNameRaw),
        bucketId,
        window: win,
        remainingPercent: Number((frac * 100).toFixed(1)),
        resetTimeMs
      });
    }
  }
  const order = { gemini: 0, claude: 1, argon: 2, other: 3 };
  out.sort((a, b) => {
    const gd = (order[a.groupKey] ?? 9) - (order[b.groupKey] ?? 9);
    if (gd !== 0) return gd;
    return (a.window === '5h' ? 0 : 1) - (b.window === '5h' ? 0 : 1);
  });
  return out;
}

function resolveActiveAccount(accountsJson, snapshotsJson) {
  const list = Array.isArray(accountsJson?.accounts) ? accountsJson.accounts : [];
  let active = accountsJson?.activeId
    ? list.find(a => a?.id === accountsJson.activeId) || null
    : null;
  if (!active && list.length > 0) {
    active = [...list].sort((a, b) => (Number(b?.lastUsedAtMs) || 0) - (Number(a?.lastUsedAtMs) || 0))[0];
  }

  const email = String(active?.email || '').trim().toLowerCase();
  const tier = String(active?.tier?.name || active?.tier?.description || '').trim();
  const accountObserved = Number(active?.quotaObservedAtMs || active?.syncedAtMs || 0);

  let quotas = extractQuotasFromGroups(active?.groups);
  let quotaObservedAtMs = accountObserved;

  if (snapshotsJson && typeof snapshotsJson === 'object' && !Array.isArray(snapshotsJson)) {
    const snap = (email && snapshotsJson[email])
      || Object.values(snapshotsJson).sort((a, b) => (Number(b?.observedAt) || 0) - (Number(a?.observedAt) || 0))[0];
    if (snap) {
      const snapObserved = Number(snap.observedAt || 0);
      const snapQuotas = extractQuotasFromGroups(snap.groups);
      if (snapQuotas.length > 0 && (!quotas.length || snapObserved >= quotaObservedAtMs)) {
        quotas = snapQuotas;
        quotaObservedAtMs = snapObserved;
      }
    }
  }

  return { email, tier, quotas, quotaObservedAtMs };
}

function cleanModelLabel(rawModel, fallback = '') {
  const label = String(rawModel || fallback || '').trim();
  if (!label) return 'unknown';
  return label.slice(0, 80);
}

function summarizeEvents(events, {
  startMs,
  endMs,
  seriesSlots = 24,
  activeEmail = '',
  onlyActiveAccount = false,
  shareModels = true,
  shareCost = true
}) {
  let requests = 0;
  let successRequests = 0;
  let errorRequests = 0;
  let retryCount = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let thinkingTokens = 0;
  let costSum = 0;
  let pricedCount = 0;
  const modelMap = new Map();
  const poolTotals = {
    gemini: { tokens: 0, requests: 0, costUsd: 0 },
    claude: { tokens: 0, requests: 0, costUsd: 0 },
    argon: { tokens: 0, requests: 0, costUsd: 0 }
  };

  const spanMs = Math.max(1, endMs - startMs);
  const series = Array.from({ length: seriesSlots }, () => [0, 0, 0]);

  for (const ev of events) {
    if (!ev || typeof ev !== 'object') continue;
    const ts = Number(ev.timestampMs);
    if (!Number.isFinite(ts) || ts < startMs || ts > endMs) continue;
    if (onlyActiveAccount && activeEmail) {
      const evEmail = String(ev.accountEmail || '').trim().toLowerCase();
      if (evEmail && evEmail !== activeEmail) continue;
    }

    const inTok = Number.isFinite(ev.inputTokens) && ev.inputTokens > 0 ? Math.floor(ev.inputTokens) : 0;
    const outTok = Number.isFinite(ev.outputTokens) && ev.outputTokens > 0 ? Math.floor(ev.outputTokens) : 0;
    const cacheTok = Number.isFinite(ev.cacheReadTokens) && ev.cacheReadTokens > 0 ? Math.floor(ev.cacheReadTokens) : 0;
    const thinkTok = Number.isFinite(ev.thinkingTokens) && ev.thinkingTokens > 0 ? Math.floor(ev.thinkingTokens) : 0;
    const totTok = inTok + outTok + cacheTok;

    requests++;
    if (ev.status === 'error' || (typeof ev.error === 'string' && ev.error.trim())) {
      errorRequests++;
    } else {
      successRequests++;
    }
    if (Number.isFinite(ev.retries) && ev.retries > 0) {
      retryCount += Math.floor(ev.retries);
    }

    inputTokens += inTok;
    outputTokens += outTok;
    cacheReadTokens += cacheTok;
    thinkingTokens += thinkTok;

    const rawCost = estimateRequestCostUsd(ev);
    const cost = shareCost ? rawCost : null;
    if (cost !== null) {
      costSum += cost;
      pricedCount++;
    }

    const pKey = requestPoolKey(ev.model || ev.responseModel);
    const pBucket = poolTotals[pKey] || poolTotals.gemini;
    pBucket.tokens += totTok;
    pBucket.requests += 1;
    pBucket.costUsd += rawCost ?? (totTok * 1e-6);

    const slotIdx = Math.min(seriesSlots - 1, Math.max(0, Math.floor(((ts - startMs) / spanMs) * seriesSlots)));
    series[slotIdx][0] += totTok;
    series[slotIdx][1] += 1;
    if (cost !== null) series[slotIdx][2] += cost * 100;

    if (shareModels) {
      const modelName = cleanModelLabel(ev.model, ev.responseModel);
      const slug = normalizeModelKey(modelName) || modelName;
      let entry = modelMap.get(slug);
      if (!entry) {
        entry = {
          model: slug,
          displayName: modelName,
          requests: 0,
          inputTokens: 0,
          outputTokens: 0,
          cacheReadTokens: 0,
          totalTokens: 0,
          _costSum: 0,
          _priced: 0
        };
        modelMap.set(slug, entry);
      }
      entry.requests++;
      entry.inputTokens += inTok;
      entry.outputTokens += outTok;
      entry.cacheReadTokens += cacheTok;
      entry.totalTokens += totTok;
      if (cost !== null) {
        entry._costSum += cost;
        entry._priced++;
      }
    }
  }

  for (const s of series) s[2] = Math.round(s[2]);
  for (const k of Object.keys(poolTotals)) {
    poolTotals[k].costUsd = Number(poolTotals[k].costUsd.toFixed(4));
  }

  const totalTokens = inputTokens + outputTokens + cacheReadTokens;
  const nonCachedTokens = inputTokens + outputTokens;
  const cacheBase = inputTokens + cacheReadTokens;
  const cacheHitPercent = cacheBase > 0 ? Number(((cacheReadTokens / cacheBase) * 100).toFixed(1)) : null;

  const models = shareModels
    ? Array.from(modelMap.values())
      .sort((a, b) => (b.totalTokens - a.totalTokens) || (b.requests - a.requests))
      .slice(0, 12)
      .map(m => ({
        model: m.model,
        displayName: m.displayName,
        requests: m.requests,
        inputTokens: m.inputTokens,
        outputTokens: m.outputTokens,
        cacheReadTokens: m.cacheReadTokens,
        totalTokens: m.totalTokens,
        estimatedCostUsd: shareCost && m._priced > 0 ? Number(m._costSum.toFixed(4)) : null
      }))
    : [];

  return {
    startMs,
    endMs,
    requests,
    successRequests,
    errorRequests,
    retryCount,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    thinkingTokens,
    totalTokens,
    nonCachedTokens,
    cacheHitPercent,
    estimatedCostUsd: shareCost && pricedCount > 0 ? Number(costSum.toFixed(4)) : null,
    pools: poolTotals,
    series,
    models
  };
}

function buildSparseHeatmap(events, { now, activeEmail = '', onlyActiveAccount = false, shareCost = true }) {
  // 7 days x 48 half-hour slots = 336 cells; stored sparsely as [[idx, tokens, reqs, costCents], ...]
  const todayMidnight = new Date(now);
  todayMidnight.setHours(0, 0, 0, 0);
  const startDayMs = todayMidnight.getTime() - 6 * DAY_MS;
  const endMs = todayMidnight.getTime() + DAY_MS;
  const map = new Map();

  for (const ev of events) {
    if (!ev || typeof ev !== 'object') continue;
    const ts = Number(ev.timestampMs);
    if (!Number.isFinite(ts) || ts < startDayMs || ts >= endMs) continue;
    if (onlyActiveAccount && activeEmail) {
      const evEmail = String(ev.accountEmail || '').trim().toLowerCase();
      if (evEmail && evEmail !== activeEmail) continue;
    }
    const idx = Math.floor((ts - startDayMs) / HALF_HOUR_MS);
    if (idx < 0 || idx >= 336) continue;
    const inTok = Number.isFinite(ev.inputTokens) && ev.inputTokens > 0 ? Math.floor(ev.inputTokens) : 0;
    const outTok = Number.isFinite(ev.outputTokens) && ev.outputTokens > 0 ? Math.floor(ev.outputTokens) : 0;
    const cacheTok = Number.isFinite(ev.cacheReadTokens) && ev.cacheReadTokens > 0 ? Math.floor(ev.cacheReadTokens) : 0;
    let cur = map.get(idx);
    if (!cur) {
      cur = [idx, 0, 0, 0];
      map.set(idx, cur);
    }
    cur[1] += inTok + outTok + cacheTok;
    cur[2] += 1;
    if (shareCost) {
      const c = estimateRequestCostUsd(ev);
      if (c !== null) cur[3] += c * 100;
    }
  }

  const entries = Array.from(map.values())
    .sort((a, b) => a[0] - b[0])
    .map(([i, t, r, c]) => [i, t, r, Math.round(c)]);

  return { startDayMs, slotsPerDay: 48, entries };
}

function resolveQuotaWindowStart(quotas, winType, durationMs, now) {
  const active = (quotas || [])
    .filter(q => q.window === winType && Number.isFinite(q.resetTimeMs) && q.resetTimeMs > now)
    .map(q => q.resetTimeMs - durationMs);
  if (active.length > 0) return Math.min(...active);
  return now - durationMs;
}

export function collectLocalUsage({
  powertoolsDataDir,
  privacy = {},
  now = Date.now()
}) {
  const accountsPath = join(powertoolsDataDir, 'accounts.json');
  const snapshotsPath = join(powertoolsDataDir, 'quota-snapshots.json');
  const historyPath = join(powertoolsDataDir, 'usage-history-cache.json');

  const accountsJson = readJsonSafe(accountsPath);
  const snapshotsJson = readJsonSafe(snapshotsPath);
  const historyRaw = readJsonSafe(historyPath);
  const events = Array.isArray(historyRaw) ? historyRaw : [];

  const { email, tier, quotas, quotaObservedAtMs } = resolveActiveAccount(accountsJson, snapshotsJson);
  const shareModels = privacy.shareModels !== false;
  const shareCost = privacy.shareCost !== false;
  const shareMaskedEmail = privacy.shareMaskedEmail === true;
  const onlyActiveAccount = privacy.onlyActiveAccount === true;

  // Quantize "now" to 5-minute boundary for sparkline end so fingerprint stays stable between idle ticks!
  const stableEndMs = Math.ceil(now / 300_000) * 300_000;
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const startTodayMs = todayStart.getTime();
  const startWeekMs = startTodayMs - 6 * DAY_MS;
  const startMonthMs = startTodayMs - 29 * DAY_MS;

  const startWeeklyQuotaMs = resolveQuotaWindowStart(quotas, 'weekly', SEVEN_DAYS_MS, now);
  const start5hQuotaMs = resolveQuotaWindowStart(quotas, '5h', FIVE_HOURS_MS, now);

  const heatmap = buildSparseHeatmap(events, { now, activeEmail: email, onlyActiveAccount, shareCost });
  const common = { activeEmail: email, onlyActiveAccount, shareModels, shareCost };

  const payload = {
    tier,
    maskedEmail: shareMaskedEmail ? maskEmail(email) : '',
    quotas,
    quotaObservedAtMs,
    heatmap,
    windows: {
      weeklyQuota: summarizeEvents(events, { startMs: startWeeklyQuotaMs, endMs: stableEndMs, seriesSlots: 28, ...common }),
      quota5h: summarizeEvents(events, { startMs: start5hQuotaMs, endMs: stableEndMs, seriesSlots: 20, ...common }),
      today: summarizeEvents(events, { startMs: startTodayMs, endMs: Math.max(startTodayMs + 3_600_000, stableEndMs), seriesSlots: 24, ...common }),
      week: summarizeEvents(events, { startMs: startWeekMs, endMs: stableEndMs, seriesSlots: 28, ...common }),
      month: summarizeEvents(events, { startMs: startMonthMs, endMs: stableEndMs, seriesSlots: 30, ...common })
    },
    collectedAtMs: now
  };

  // Fingerprint excludes volatile boundary timestamps so idle ticks don't burn KV writes
  const stableObj = {
    tier: payload.tier,
    maskedEmail: payload.maskedEmail,
    quotas: payload.quotas,
    heatmap: payload.heatmap,
    windows: {
      weeklyQuota: { r: payload.windows.weeklyQuota.requests, t: payload.windows.weeklyQuota.totalTokens },
      quota5h: { r: payload.windows.quota5h.requests, t: payload.windows.quota5h.totalTokens },
      today: { r: payload.windows.today.requests, t: payload.windows.today.totalTokens, m: payload.windows.today.models.length },
      week: { r: payload.windows.week.requests, t: payload.windows.week.totalTokens },
      month: { r: payload.windows.month.requests, t: payload.windows.month.totalTokens }
    }
  };
  const fingerprint = createHash('sha256').update(JSON.stringify(stableObj)).digest('hex');

  return {
    payload,
    fingerprint,
    meta: {
      powertoolsDetected: Boolean(accountsJson || snapshotsJson || historyRaw),
      eventCount: events.length,
      quotaObservedAtMs,
      activeEmailMasked: maskEmail(email)
    }
  };
}
