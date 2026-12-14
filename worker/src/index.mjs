import { renderJoinInviteHtml, renderLandingHtml, renderSharedDashboardHtml } from './web-dashboard.mjs';

const VERSION = '1.4.0';
const MAX_BODY_BYTES = 128 * 1024;
const CONTROL_RE = /[\u0000-\u001f\u007f]/g;
const TEAM_ID_RE = /^fam_[a-z0-9]{10,24}$/;
const MEMBER_ID_RE = /^mem_[a-z0-9]{10,24}$/;
const INVITE_ID_RE = /^inv_[a-z0-9]{8,24}$/;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS'
};

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...CORS_HEADERS
    }
  });
}

function htmlResponse(html, status = 200) {
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'"
    }
  });
}

function cleanText(raw, maxLen = 40, fallback = '') {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(CONTROL_RE, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return fallback;
  return Array.from(cleaned).slice(0, maxLen).join('').trim() || fallback;
}

function randomHex(bytes = 16) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, b => b.toString(16).padStart(2, '0')).join('');
}

function randomInviteCode() {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const buf = new Uint8Array(8);
  crypto.getRandomValues(buf);
  const chars = Array.from(buf, b => alphabet[b % alphabet.length]);
  return `${chars.slice(0, 4).join('')}-${chars.slice(4).join('')}`;
}

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqualStr(a, b) {
  const left = String(a || '');
  const right = String(b || '');
  if (!left || left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}

function extractBearer(request) {
  const auth = request.headers.get('Authorization') || '';
  const match = /^Bearer\s+([a-zA-Z0-9._-]{16,200})$/.exec(auth.trim());
  return match ? match[1] : '';
}

async function readJsonBody(request) {
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    throw Object.assign(new Error('请求体超过大小限制'), { status: 413 });
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
    throw Object.assign(new Error('请求体超过大小限制'), { status: 413 });
  }
  if (!text.trim()) return {};
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('JSON 必须是对象');
    }
    return parsed;
  } catch {
    throw Object.assign(new Error('请求 JSON 格式无效'), { status: 400 });
  }
}

function clampNonNegInt(v) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

function clampNullableCost(v) {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n < 1_000_000 ? Number(n.toFixed(4)) : null;
}

function sanitizeQuotas(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const q of raw.slice(0, 16)) {
    if (!q || typeof q !== 'object') continue;
    const pct = Number(q.remainingPercent);
    const frac = Number(q.remainingFraction);
    const remainingPercent = Number.isFinite(pct)
      ? Math.max(0, Math.min(100, Number(pct.toFixed(1))))
      : (Number.isFinite(frac) ? Math.max(0, Math.min(100, Number((frac * 100).toFixed(1)))) : null);
    if (remainingPercent === null) continue;
    const resetTimeMs = Number.isFinite(Number(q.resetTimeMs)) && Number(q.resetTimeMs) > 0
      ? Math.floor(Number(q.resetTimeMs))
      : null;
    out.push({
      groupKey: cleanText(String(q.groupKey || ''), 24, 'quota'),
      groupName: cleanText(String(q.groupName || q.groupKey || '配额'), 48, '配额'),
      bucketId: cleanText(String(q.bucketId || ''), 64, ''),
      window: q.window === 'weekly' ? 'weekly' : '5h',
      remainingPercent,
      resetTimeMs
    });
  }
  return out;
}

function sanitizeSeries(raw, maxLen = 32) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw.slice(0, maxLen)) {
    if (!Array.isArray(item)) continue;
    out.push([
      clampNonNegInt(item[0]),
      clampNonNegInt(item[1]),
      clampNonNegInt(item[2])
    ]);
  }
  return out;
}

function sanitizeHeatmap(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const startDayMs = Number(raw.startDayMs);
  if (!Number.isFinite(startDayMs) || startDayMs <= 0) return null;
  // Support v4 sparse 7x48 format { startDayMs, slotsPerDay: 48, entries: [[idx, tok, req, cost], ...] }
  if (Array.isArray(raw.entries)) {
    const slotsPerDay = raw.slotsPerDay === 48 ? 48 : 24;
    const maxIdx = slotsPerDay * 7;
    const entries = [];
    for (const item of raw.entries.slice(0, maxIdx)) {
      if (!Array.isArray(item)) continue;
      const idx = clampNonNegInt(item[0]);
      if (idx >= maxIdx) continue;
      entries.push([idx, clampNonNegInt(item[1]), clampNonNegInt(item[2]), clampNonNegInt(item[3])]);
    }
    return { startDayMs: Math.floor(startDayMs), slotsPerDay, entries };
  }
  // Legacy v3 dense 168-cell fallback
  if (Array.isArray(raw.cells)) {
    const entries = [];
    for (let i = 0; i < Math.min(168, raw.cells.length); i++) {
      const item = raw.cells[i];
      if (!Array.isArray(item)) continue;
      const t = clampNonNegInt(item[0]), r = clampNonNegInt(item[1]), c = clampNonNegInt(item[2]);
      if (t > 0 || r > 0) entries.push([i * 2, t, r, c]);
    }
    return { startDayMs: Math.floor(startDayMs), slotsPerDay: 48, entries };
  }
  return null;
}

function sanitizePools(raw) {
  const out = {};
  for (const key of ['gemini', 'claude', 'argon']) {
    const p = raw?.[key];
    out[key] = {
      tokens: clampNonNegInt(p?.tokens),
      requests: clampNonNegInt(p?.requests),
      costUsd: clampNullableCost(p?.costUsd) ?? 0
    };
  }
  return out;
}

function sanitizeWindow(raw) {
  if (!raw || typeof raw !== 'object') {
    return {
      startMs: null,
      endMs: null,
      requests: 0,
      successRequests: 0,
      errorRequests: 0,
      retryCount: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      thinkingTokens: 0,
      totalTokens: 0,
      nonCachedTokens: 0,
      cacheHitPercent: null,
      estimatedCostUsd: null,
      pools: sanitizePools(null),
      series: [],
      models: []
    };
  }
  const requests = clampNonNegInt(raw.requests);
  const errorRequests = clampNonNegInt(raw.errorRequests);
  const successRequests = raw.successRequests !== undefined ? clampNonNegInt(raw.successRequests) : Math.max(0, requests - errorRequests);
  const retryCount = clampNonNegInt(raw.retryCount);
  const inputTokens = clampNonNegInt(raw.inputTokens);
  const outputTokens = clampNonNegInt(raw.outputTokens);
  const cacheReadTokens = clampNonNegInt(raw.cacheReadTokens);
  const thinkingTokens = clampNonNegInt(raw.thinkingTokens);
  const totalTokens = clampNonNegInt(raw.totalTokens) || (inputTokens + outputTokens + cacheReadTokens);
  const nonCachedTokens = clampNonNegInt(raw.nonCachedTokens) || (inputTokens + outputTokens);
  const cacheHitRaw = Number(raw.cacheHitPercent);
  const cacheHitPercent = Number.isFinite(cacheHitRaw) && cacheHitRaw >= 0 && cacheHitRaw <= 100
    ? Number(cacheHitRaw.toFixed(1))
    : (inputTokens + cacheReadTokens > 0
      ? Number(((cacheReadTokens / (inputTokens + cacheReadTokens)) * 100).toFixed(1))
      : null);

  const models = [];
  if (Array.isArray(raw.models)) {
    for (const m of raw.models.slice(0, 16)) {
      if (!m || typeof m !== 'object') continue;
      const name = cleanText(String(m.model || ''), 80, '');
      if (!name) continue;
      const mIn = clampNonNegInt(m.inputTokens);
      const mOut = clampNonNegInt(m.outputTokens);
      const mCache = clampNonNegInt(m.cacheReadTokens);
      models.push({
        model: name,
        displayName: cleanText(String(m.displayName || name), 80, name),
        requests: clampNonNegInt(m.requests),
        inputTokens: mIn,
        outputTokens: mOut,
        cacheReadTokens: mCache,
        totalTokens: clampNonNegInt(m.totalTokens) || (mIn + mOut + mCache),
        estimatedCostUsd: clampNullableCost(m.estimatedCostUsd)
      });
    }
  }

  return {
    startMs: Number.isFinite(Number(raw.startMs)) ? Math.floor(Number(raw.startMs)) : null,
    endMs: Number.isFinite(Number(raw.endMs)) ? Math.floor(Number(raw.endMs)) : null,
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
    estimatedCostUsd: clampNullableCost(raw.estimatedCostUsd),
    pools: sanitizePools(raw.pools),
    series: sanitizeSeries(raw.series, 32),
    models
  };
}

function sanitizeUsagePayload(body, now) {
  return {
    tier: cleanText(String(body.tier || ''), 48, ''),
    maskedEmail: cleanText(String(body.maskedEmail || ''), 80, ''),
    quotas: sanitizeQuotas(body.quotas),
    quotaObservedAtMs: Number.isFinite(Number(body.quotaObservedAtMs)) ? Math.floor(Number(body.quotaObservedAtMs)) : now,
    heatmap: sanitizeHeatmap(body.heatmap),
    windows: {
      weeklyQuota: sanitizeWindow(body.windows?.weeklyQuota || body.windows?.week),
      quota5h: sanitizeWindow(body.windows?.quota5h || body.windows?.today),
      today: sanitizeWindow(body.windows?.today),
      week: sanitizeWindow(body.windows?.week),
      month: sanitizeWindow(body.windows?.month)
    },
    collectedAtMs: Number.isFinite(Number(body.collectedAtMs)) ? Math.floor(Number(body.collectedAtMs)) : now,
    updatedAtMs: now
  };
}

function teamKey(teamId) {
  return `team:${teamId}`;
}

function usageKey(teamId, memberId) {
  return `usage:${teamId}:${memberId}`;
}

async function getTeam(kv, teamId) {
  if (!TEAM_ID_RE.test(teamId)) return null;
  const raw = await kv.get(teamKey(teamId));
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function putTeam(kv, team) {
  await kv.put(teamKey(team.id), JSON.stringify(team));
}

async function authenticateTeamRequest(team, request) {
  const token = extractBearer(request);
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  if (timingSafeEqualStr(tokenHash, team.captainTokenHash)) {
    const captainMember = team.members.find(m => m.role === 'captain') || null;
    return { isCaptain: true, member: captainMember };
  }
  for (const m of team.members) {
    if (timingSafeEqualStr(tokenHash, m.tokenHash)) {
      return { isCaptain: m.role === 'captain', member: m };
    }
  }
  return null;
}

async function buildBoard(kv, team, { viewerMember = null, isCaptain = false, isPublicShare = false } = {}) {
  const restrictedView = !isCaptain && !isPublicShare && team.settings?.membersCanSeeAll === false;
  const visibleMembers = restrictedView && viewerMember
    ? team.members.filter(m => m.id === viewerMember.id)
    : team.members;

  const usageEntries = await Promise.all(
    visibleMembers.map(async m => {
      const raw = await kv.get(usageKey(team.id, m.id));
      let usage = null;
      if (raw) {
        try { usage = JSON.parse(raw); } catch {}
      }
      return {
        id: m.id,
        nickname: m.nickname,
        deviceLabel: m.deviceLabel || '',
        role: m.role,
        joinedAtMs: m.joinedAtMs,
        isSelf: Boolean(viewerMember && viewerMember.id === m.id),
        usage
      };
    })
  );

  return {
    team: {
      id: team.id,
      name: team.name,
      createdAtMs: team.createdAtMs,
      memberCount: team.members.length,
      settings: {
        membersCanSeeAll: team.settings?.membersCanSeeAll !== false,
        webShareEnabled: team.settings?.webShareEnabled !== false
      },
      ...(isCaptain ? { shareToken: team.shareToken } : {})
    },
    restrictedView,
    members: usageEntries
  };
}

function envInt(env, key, fallback, min = 1, max = 100) {
  const n = Number(env?.[key]);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

export async function handleRequest(request, env) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const kv = env?.FAMILY_KV;
  if (!kv) {
    return jsonResponse({ error: 'FAMILY_KV 未绑定，请先在 wrangler.toml 中配置 KV 命名空间' }, 500);
  }

  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const now = Date.now();

  try {
    if ((request.method === 'GET' || request.method === 'HEAD') && path === '/health') {
      const res = jsonResponse({
        ok: true,
        service: 'agy-family-usage',
        version: VERSION,
        requiresAdminSecret: Boolean(env?.ADMIN_SECRET)
      });
      return request.method === 'HEAD' ? new Response(null, { status: res.status, headers: res.headers }) : res;
    }

    if ((request.method === 'GET' || request.method === 'HEAD') && path === '/') {
      const res = htmlResponse(renderLandingHtml({
        origin: url.origin,
        requiresAdminSecret: Boolean(env?.ADMIN_SECRET)
      }));
      return request.method === 'HEAD' ? new Response(null, { status: res.status, headers: res.headers }) : res;
    }

    if (request.method === 'GET' && path === '/join') {
      const inviteToken = url.searchParams.get('invite') || '';
      return htmlResponse(renderJoinInviteHtml({ inviteToken }));
    }

    // Read-only mobile web dashboard HTML: GET /s/:teamId/:shareToken
    const sharePageMatch = /^\/s\/([^/]+)\/([^/]+)$/.exec(path);
    if (request.method === 'GET' && sharePageMatch) {
      const [, teamId, shareToken] = sharePageMatch;
      return htmlResponse(renderSharedDashboardHtml({ teamId, shareToken }));
    }

    // Read-only mobile web dashboard API: GET /api/share/:teamId/:shareToken
    const shareApiMatch = /^\/api\/share\/([^/]+)\/([^/]+)$/.exec(path);
    if (request.method === 'GET' && shareApiMatch) {
      const [, teamId, shareToken] = shareApiMatch;
      const team = await getTeam(kv, teamId);
      if (!team || team.settings?.webShareEnabled === false || !timingSafeEqualStr(team.shareToken, shareToken)) {
        return jsonResponse({ error: '分享链接无效或已被队长关闭' }, 404);
      }
      const board = await buildBoard(kv, team, { isPublicShare: true });
      return jsonResponse(board);
    }

    // Create team: POST /api/teams
    if (request.method === 'POST' && path === '/api/teams') {
      const body = await readJsonBody(request);
      if (env?.ADMIN_SECRET) {
        const provided = String(body.adminSecret || '');
        if (!timingSafeEqualStr(provided, String(env.ADMIN_SECRET))) {
          return jsonResponse({ error: '建队口令（ADMIN_SECRET）不正确' }, 403);
        }
      }
      const teamName = cleanText(body.teamName, 40, '我的家庭组');
      const nickname = cleanText(body.nickname, 32, '队长');
      const deviceLabel = cleanText(body.deviceLabel, 32, '');
      const teamId = `fam_${randomHex(7)}`;
      const memberId = `mem_${randomHex(7)}`;
      const captainToken = `cap_${randomHex(24)}`;
      const memberToken = `mbr_${randomHex(24)}`;
      const shareToken = `shr_${randomHex(16)}`;
      const captainTokenHash = await sha256Hex(captainToken);
      const memberTokenHash = await sha256Hex(memberToken);

      const team = {
        id: teamId,
        name: teamName,
        createdAtMs: now,
        captainTokenHash,
        shareToken,
        settings: {
          membersCanSeeAll: true,
          webShareEnabled: true
        },
        members: [
          {
            id: memberId,
            nickname,
            deviceLabel,
            role: 'captain',
            tokenHash: memberTokenHash,
            joinedAtMs: now
          }
        ],
        invites: []
      };
      await putTeam(kv, team);

      return jsonResponse({
        teamId,
        teamName,
        memberId,
        role: 'captain',
        captainToken,
        memberToken,
        shareToken,
        shareUrl: `${url.origin}/s/${teamId}/${shareToken}`,
        settings: team.settings
      }, 201);
    }

    // Team-scoped routes: /api/teams/:teamId/...
    const teamRoute = /^\/api\/teams\/([^/]+)(\/.*)?$/.exec(path);
    if (!teamRoute) {
      return jsonResponse({ error: 'Not found' }, 404);
    }
    const teamId = teamRoute[1];
    const subPath = teamRoute[2] || '';
    const team = await getTeam(kv, teamId);
    if (!team) {
      return jsonResponse({ error: '家庭组不存在或已解散' }, 404);
    }

    // Join team with invite code: POST /api/teams/:teamId/join
    if (request.method === 'POST' && subPath === '/join') {
      const body = await readJsonBody(request);
      const rawCode = cleanText(String(body.inviteCode || ''), 32, '').toUpperCase();
      if (!rawCode) {
        return jsonResponse({ error: '请输入邀请码' }, 400);
      }
      const maxMembers = envInt(env, 'MAX_MEMBERS_PER_TEAM', 20, 2, 100);
      if (team.members.length >= maxMembers) {
        return jsonResponse({ error: `家庭组成员数量已达上限（${maxMembers} 人）` }, 409);
      }
      const invite = (team.invites || []).find(inv =>
        !inv.revoked && timingSafeEqualStr(String(inv.code || '').toUpperCase(), rawCode)
      );
      if (!invite) {
        return jsonResponse({ error: '邀请码无效或已作废' }, 403);
      }
      if (invite.expiresAtMs && invite.expiresAtMs <= now) {
        return jsonResponse({ error: '该邀请码已过期' }, 403);
      }
      if (invite.maxUses > 0 && invite.usedCount >= invite.maxUses) {
        return jsonResponse({ error: '该邀请码已达到最大使用次数' }, 403);
      }

      const nickname = cleanText(body.nickname, 32, `成员 ${team.members.length + 1}`);
      const deviceLabel = cleanText(body.deviceLabel, 32, '');
      const memberId = `mem_${randomHex(7)}`;
      const memberToken = `mbr_${randomHex(24)}`;
      const memberTokenHash = await sha256Hex(memberToken);

      invite.usedCount = (invite.usedCount || 0) + 1;
      team.members.push({
        id: memberId,
        nickname,
        deviceLabel,
        role: 'member',
        tokenHash: memberTokenHash,
        joinedAtMs: now,
        invitedByCodeId: invite.id
      });
      await putTeam(kv, team);

      return jsonResponse({
        teamId: team.id,
        teamName: team.name,
        memberId,
        role: 'member',
        memberToken,
        settings: team.settings
      }, 201);
    }

    // All remaining endpoints require member or captain auth
    const auth = await authenticateTeamRequest(team, request);
    if (!auth) {
      return jsonResponse({ error: '未授权或已被移出家庭组' }, 401);
    }

    // Push usage snapshot: PUT /api/teams/:teamId/usage
    if (request.method === 'PUT' && subPath === '/usage') {
      if (!auth.member) {
        return jsonResponse({ error: '当前令牌未关联成员身份' }, 403);
      }
      const body = await readJsonBody(request);
      const nextNickname = body.nickname !== undefined ? cleanText(body.nickname, 32, auth.member.nickname) : auth.member.nickname;
      const nextDevice = body.deviceLabel !== undefined ? cleanText(body.deviceLabel, 32, '') : (auth.member.deviceLabel || '');
      let teamDirty = false;
      if (nextNickname && nextNickname !== auth.member.nickname) {
        auth.member.nickname = nextNickname;
        teamDirty = true;
      }
      if (nextDevice !== (auth.member.deviceLabel || '')) {
        auth.member.deviceLabel = nextDevice;
        teamDirty = true;
      }
      const usage = sanitizeUsagePayload(body, now);
      await kv.put(usageKey(team.id, auth.member.id), JSON.stringify(usage));
      if (teamDirty) {
        await putTeam(kv, team);
      }
      return jsonResponse({ ok: true, memberId: auth.member.id, updatedAtMs: now });
    }

    // Fetch team board: GET /api/teams/:teamId/board
    if (request.method === 'GET' && subPath === '/board') {
      const board = await buildBoard(kv, team, {
        viewerMember: auth.member,
        isCaptain: auth.isCaptain
      });
      return jsonResponse(board);
    }

    // Leave team (non-captain): POST /api/teams/:teamId/leave
    if (request.method === 'POST' && subPath === '/leave') {
      if (!auth.member) return jsonResponse({ error: '成员不存在' }, 404);
      if (auth.member.role === 'captain') {
        return jsonResponse({ error: '队长不能直接退出，请使用解散家庭组' }, 400);
      }
      team.members = team.members.filter(m => m.id !== auth.member.id);
      await Promise.all([
        putTeam(kv, team),
        kv.delete(usageKey(team.id, auth.member.id))
      ]);
      return jsonResponse({ ok: true });
    }

    // Captain-only endpoints below
    if (!auth.isCaptain) {
      return jsonResponse({ error: '仅队长可执行此操作' }, 403);
    }

    // List invites: GET /api/teams/:teamId/invites
    if (request.method === 'GET' && subPath === '/invites') {
      const invites = (team.invites || []).filter(inv => !inv.revoked).map(inv => ({
        id: inv.id,
        code: inv.code,
        maxUses: inv.maxUses,
        usedCount: inv.usedCount || 0,
        expiresAtMs: inv.expiresAtMs || null,
        expired: Boolean(inv.expiresAtMs && inv.expiresAtMs <= now),
        exhausted: Boolean(inv.maxUses > 0 && (inv.usedCount || 0) >= inv.maxUses),
        note: inv.note || '',
        createdAtMs: inv.createdAtMs
      }));
      return jsonResponse({ invites });
    }

    // Create invite: POST /api/teams/:teamId/invites
    if (request.method === 'POST' && subPath === '/invites') {
      const body = await readJsonBody(request);
      const maxInvites = envInt(env, 'MAX_INVITES_PER_TEAM', 20, 1, 100);
      // Prune revoked invites first
      team.invites = (team.invites || []).filter(inv => !inv.revoked);
      if (team.invites.length >= maxInvites) {
        return jsonResponse({ error: `有效邀请码数量已达上限（${maxInvites} 个），请先作废旧邀请码` }, 409);
      }
      const rawMaxUses = Number(body.maxUses);
      const maxUses = Number.isFinite(rawMaxUses) && rawMaxUses >= 0 ? Math.min(50, Math.floor(rawMaxUses)) : 5;
      const rawHours = Number(body.expiresInHours);
      const expiresInHours = Number.isFinite(rawHours) && rawHours >= 0 ? Math.min(24 * 365, rawHours) : 168;
      const invite = {
        id: `inv_${randomHex(6)}`,
        code: randomInviteCode(),
        maxUses,
        usedCount: 0,
        expiresAtMs: expiresInHours > 0 ? now + Math.floor(expiresInHours * 3600 * 1000) : null,
        note: cleanText(body.note, 40, ''),
        createdAtMs: now,
        revoked: false
      };
      team.invites.push(invite);
      await putTeam(kv, team);
      return jsonResponse({ invite }, 201);
    }

    // Revoke invite: DELETE /api/teams/:teamId/invites/:inviteId
    const revokeMatch = /^\/invites\/([^/]+)$/.exec(subPath);
    if (request.method === 'DELETE' && revokeMatch) {
      const inviteId = revokeMatch[1];
      if (!INVITE_ID_RE.test(inviteId)) {
        return jsonResponse({ error: '无效的邀请码 ID' }, 400);
      }
      const before = (team.invites || []).length;
      team.invites = (team.invites || []).filter(inv => inv.id !== inviteId);
      if (team.invites.length === before) {
        return jsonResponse({ error: '邀请码不存在' }, 404);
      }
      await putTeam(kv, team);
      return jsonResponse({ ok: true });
    }

    // Update team settings: PATCH /api/teams/:teamId/settings
    if (request.method === 'PATCH' && subPath === '/settings') {
      const body = await readJsonBody(request);
      if (typeof body.teamName === 'string') {
        team.name = cleanText(body.teamName, 40, team.name);
      }
      if (typeof body.membersCanSeeAll === 'boolean') {
        team.settings.membersCanSeeAll = body.membersCanSeeAll;
      }
      if (typeof body.webShareEnabled === 'boolean') {
        team.settings.webShareEnabled = body.webShareEnabled;
      }
      if (body.rotateShareToken === true) {
        team.shareToken = `shr_${randomHex(16)}`;
      }
      await putTeam(kv, team);
      return jsonResponse({
        ok: true,
        team: {
          id: team.id,
          name: team.name,
          shareToken: team.shareToken,
          shareUrl: `${url.origin}/s/${team.id}/${team.shareToken}`,
          settings: team.settings
        }
      });
    }

    // Kick member: DELETE /api/teams/:teamId/members/:memberId
    const kickMatch = /^\/members\/([^/]+)$/.exec(subPath);
    if (request.method === 'DELETE' && kickMatch) {
      const targetId = kickMatch[1];
      if (!MEMBER_ID_RE.test(targetId)) {
        return jsonResponse({ error: '无效的成员 ID' }, 400);
      }
      const target = team.members.find(m => m.id === targetId);
      if (!target) {
        return jsonResponse({ error: '成员不存在' }, 404);
      }
      if (target.role === 'captain') {
        return jsonResponse({ error: '不能移除队长本人' }, 400);
      }
      team.members = team.members.filter(m => m.id !== targetId);
      await Promise.all([
        putTeam(kv, team),
        kv.delete(usageKey(team.id, targetId))
      ]);
      return jsonResponse({ ok: true });
    }

    // Dissolve team: DELETE /api/teams/:teamId
    if (request.method === 'DELETE' && subPath === '') {
      await Promise.all([
        kv.delete(teamKey(team.id)),
        ...team.members.map(m => kv.delete(usageKey(team.id, m.id)))
      ]);
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: 'Not found' }, 404);
  } catch (error) {
    const status = Number.isInteger(error?.status) ? error.status : 500;
    return jsonResponse({ error: error?.message || '服务器内部错误' }, status);
  }
}

export default {
  async fetch(request, env) {
    return handleRequest(request, env);
  }
};
