import { App, applyDocumentTheme } from '@modelcontextprotocol/ext-apps';
import { buildArcGauge, buildDonutCard, buildHeatmapCard, buildSparklineSvg } from './charts.mjs';
import { createIcon } from './icons.mjs';

const PLUGIN_REPO_URL = 'https://github.com/Chaoyingz/agy-powertools-mods-family-usage';

function buildAgyInvitePrompt({ teamName = '', inviteToken = '', inviteLink = '' } = {}) {
  const safeTeam = teamName ? `「${teamName}」` : '';
  const tokenStr = String(inviteToken || inviteLink || '').trim();
  return [
    `帮我安装 Antigravity「家庭组用量」插件并加入家庭组${safeTeam}：`,
    '',
    '1. 拉取或更新仓库（仓库已内置打包产物，无需 npm install）：',
    '   - macOS / Linux：`~/.gemini/antigravity/scratch/agy-powertools-mods-family-usage`',
    '   - Windows：`%USERPROFILE%\\.gemini\\antigravity\\scratch\\agy-powertools-mods-family-usage`',
    `   - 目录不存在则运行：\`git clone ${PLUGIN_REPO_URL}.git <上述目录>\``,
    '   - 目录已存在则运行：`git -C <上述目录> pull --ff-only`',
    '2. 执行安装脚本：',
    '   `node <上述目录>/scripts/install.mjs`',
    '3. 执行入队脚本并同步一次本地用量（如需指定显示昵称可加 `--nickname 昵称`，默认使用本机用户名）：',
    `   \`node <上述目录>/scripts/join.mjs --token "${tokenStr}"\``,
    '4. 完成后若环境有 `ANTIGRAVITY_CSRF_TOKEN` 请顺便刷新 MCP 服务 `agy-powertools-mods-family-usage_ui`，然后告诉我打开 Antigravity 左侧栏「家庭组用量」即可查看全队共享配额与用量归因。'
  ].join('\n');
}

const CHART_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--chart-6)'
];

const AVATAR_TINTS = [
  { bg: 'rgba(65, 118, 232, 0.13)', fg: '#3b71e8' },
  { bg: 'rgba(217, 119, 87, 0.14)', fg: '#d97757' },
  { bg: 'rgba(16, 185, 129, 0.13)', fg: '#10b981' },
  { bg: 'rgba(139, 92, 246, 0.14)', fg: '#8b5cf6' },
  { bg: 'rgba(245, 158, 11, 0.14)', fg: '#d97706' }
];

function memberColor(index) {
  return CHART_COLORS[index % CHART_COLORS.length];
}

function avatarStyle(name) {
  const s = String(name || '?');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return AVATAR_TINTS[Math.abs(h) % AVATAR_TINTS.length];
}

function el(tag, cls = '', text = null) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = String(text);
  return node;
}

function fmtTokens(n) {
  const v = Number(n) || 0;
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(2)}K`;
  return String(Math.round(v));
}

function fmtInt(n) {
  return (Number(n) || 0).toLocaleString('en-US');
}

function fmtUsd(v) {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  const n = Number(v);
  if (n > 0 && n < 0.01) return '<$0.01';
  return `$${n.toFixed(2)}`;
}

function fmtAgo(ts) {
  if (!ts) return '尚未上报';
  const diff = Math.max(0, Date.now() - ts);
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return `${Math.floor(diff / 86_400_000)} 天前`;
}

function fmtReset(ts, { withClock = false } = {}) {
  if (!ts || ts <= Date.now()) return '';
  const diff = ts - Date.now();
  const h = Math.floor(diff / 3_600_000);
  const m = Math.floor((diff % 3_600_000) / 60_000);
  const rel = h >= 24 ? `${Math.floor(h / 24)}d${h % 24}h` : (h > 0 ? `${h}h${m}m` : `${Math.max(1, m)}m`);
  if (!withClock) return rel;
  const d = new Date(ts);
  const pad2 = x => String(x).padStart(2, '0');
  return `${pad2(d.getMonth() + 1)}/${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())} 重置`;
}

function fmtWindowSubtitle(winKey, sharedPools) {
  const pad2 = x => String(x).padStart(2, '0');
  const fmtDt = ms => {
    const d = new Date(ms);
    return `${d.getFullYear()}/${pad2(d.getMonth() + 1)}/${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  };
  const now = Date.now();
  if (winKey === 'weeklyQuota') {
    const q = sharedPools.find(p => p.window === 'weekly' && p.resetTimeMs);
    if (q) {
      const start = q.resetTimeMs - 7 * 86_400_000;
      const d = new Date(q.resetTimeMs);
      return `${fmtDt(start)} - 现在 (${pad2(d.getMonth() + 1)}/${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())} 重置)`;
    }
    return `${fmtDt(now - 7 * 86_400_000)} - 现在`;
  }
  if (winKey === 'quota5h') {
    const q = sharedPools.find(p => p.window === '5h' && p.resetTimeMs);
    if (q) {
      const start = q.resetTimeMs - 5 * 3_600_000;
      const d = new Date(q.resetTimeMs);
      return `${fmtDt(start)} - 现在 (${pad2(d.getHours())}:${pad2(d.getMinutes())} 重置)`;
    }
    return `${fmtDt(now - 5 * 3_600_000)} - 现在`;
  }
  const d = new Date(now);
  if (winKey === 'today') { d.setHours(0, 0, 0, 0); return `${fmtDt(d.getTime())} - 现在`; }
  if (winKey === 'week') return `${fmtDt(now - 7 * 86_400_000)} - 现在`;
  return `${fmtDt(now - 30 * 86_400_000)} - 现在`;
}

function shortModelSlug(raw = '') {
  return String(raw || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/(claude-(?:opus|sonnet|haiku)-\d+)\.(\d+)/, '$1-$2')
    .replace(/(gemini-\d+)\.(\d+)/, '$1-$2') || 'unknown';
}

function quotaTone(pct) {
  if (pct <= 15) return 'danger';
  if (pct <= 40) return 'warn';
  return '';
}

function quotaColorVar(pct) {
  if (pct <= 15) return 'var(--danger)';
  if (pct <= 40) return 'var(--warning)';
  return 'var(--success)';
}

function buildAvatar(name) {
  const pal = avatarStyle(name);
  const ch = Array.from(String(name || '?').trim())[0]?.toUpperCase() || '?';
  const node = el('span', 'nc-avatar', ch);
  node.style.background = pal.bg;
  node.style.color = pal.fg;
  return node;
}

function buildBtn(label, { variant = '', size = '', icon = '', loading = false, disabled = false, onClick } = {}) {
  const cls = ['nc-btn', variant, size].filter(Boolean).join(' ');
  const b = el('button', cls);
  b.type = 'button';
  b.disabled = disabled || loading;
  if (loading) b.appendChild(createIcon('spinner', { size: size === 'sm' ? 12 : 14 }));
  else if (icon) b.appendChild(createIcon(icon, { size: size === 'sm' ? 12 : 14 }));
  if (label) b.appendChild(el('span', '', label));
  if (onClick) b.addEventListener('click', onClick);
  return b;
}

function buildSwitch(checked, onToggle, label = '') {
  const b = el('button', 'nc-switch');
  b.type = 'button';
  b.setAttribute('role', 'switch');
  b.setAttribute('aria-checked', checked ? 'true' : 'false');
  if (label) b.setAttribute('aria-label', label);
  b.addEventListener('click', () => {
    const next = b.getAttribute('aria-checked') !== 'true';
    b.setAttribute('aria-checked', next ? 'true' : 'false');
    onToggle(next);
  });
  return b;
}

/** Resolve the single unified shared quota pool from the freshest member observation */
function resolveSharedPools(members) {
  const sorted = [...(members || [])]
    .filter(m => Array.isArray(m.usage?.quotas) && m.usage.quotas.length > 0)
    .sort((a, b) => (Number(b.usage?.quotaObservedAtMs || b.usage?.updatedAtMs || 0)) - (Number(a.usage?.quotaObservedAtMs || a.usage?.updatedAtMs || 0)));

  if (!sorted.length) return { pools: [], tier: '', observedAtMs: 0, observerName: '' };
  const freshest = sorted[0];
  return {
    pools: freshest.usage.quotas,
    tier: freshest.usage.tier || '',
    observedAtMs: Number(freshest.usage.quotaObservedAtMs || freshest.usage.updatedAtMs || 0),
    observerName: freshest.nickname || ''
  };
}

/** Full layout-matched v4 Skeleton Screen */
function buildSkeletonScreen() {
  const wrap = el('div', '');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.gap = '14px';

  // Shared pool skeleton
  const poolCard = el('div', 'nc-card');
  const ph = el('div', 'nc-card-head');
  const pt = el('span', 'nc-skel'); pt.style.cssText = 'width:150px;height:14px';
  ph.appendChild(pt); poolCard.appendChild(ph);
  const pg = el('div', 'nc-pool-grid');
  for (let i = 0; i < 2; i++) {
    const cell = el('div', 'nc-pool-cell');
    const s1 = el('span', 'nc-skel'); s1.style.cssText = 'width:130px;height:13px';
    const s2 = el('span', 'nc-skel'); s2.style.cssText = 'width:100%;height:7px;border-radius:999px';
    const s3 = el('span', 'nc-skel'); s3.style.cssText = 'width:170px;height:11px';
    cell.appendChild(s1); cell.appendChild(s2); cell.appendChild(s3);
    pg.appendChild(cell);
  }
  poolCard.appendChild(pg);
  wrap.appendChild(poolCard);

  // 3 KPI card skeletons
  const kpiGrid = el('div', 'nc-kpi-grid');
  for (let i = 0; i < 3; i++) {
    const c = el('div', 'nc-kpi-card');
    const top = el('div', 'nc-kpi-top');
    const s1 = el('span', 'nc-skel'); s1.style.cssText = 'width:68px;height:12px';
    const s2 = el('span', 'nc-skel'); s2.style.cssText = 'width:26px;height:26px;border-radius:8px';
    top.appendChild(s1); top.appendChild(s2);
    const val = el('span', 'nc-skel'); val.style.cssText = 'width:105px;height:28px;margin-top:4px';
    const sub = el('span', 'nc-skel'); sub.style.cssText = 'width:140px;height:12px;margin-top:4px';
    const sp = el('span', 'nc-skel'); sp.style.cssText = 'width:100%;height:26px;margin-top:10px';
    c.appendChild(top); c.appendChild(val); c.appendChild(sub); c.appendChild(sp);
    kpiGrid.appendChild(c);
  }
  wrap.appendChild(kpiGrid);

  // Dense heatmap skeleton
  const hmCard = el('div', 'nc-card');
  const hmH = el('div', 'nc-card-head');
  const hmt = el('span', 'nc-skel'); hmt.style.cssText = 'width:80px;height:14px';
  hmH.appendChild(hmt); hmCard.appendChild(hmH);
  const hmw = el('div', 'nc-heatmap-wrap');
  const hmg = el('div', 'nc-hm-grid-48');
  for (let i = 0; i < 192; i++) {
    const cell = el('span', 'nc-skel');
    cell.style.cssText = 'aspect-ratio:1;border-radius:3px';
    hmg.appendChild(cell);
  }
  hmw.appendChild(hmg); hmCard.appendChild(hmw);
  wrap.appendChild(hmCard);

  // Dual Donut Ring Skeletons
  const dg = el('div', 'nc-grid-2');
  for (let i = 0; i < 2; i++) {
    const dc = el('div', 'nc-card');
    const dh = el('div', 'nc-card-head');
    const dt = el('span', 'nc-skel'); dt.style.cssText = 'width:76px;height:14px';
    dh.appendChild(dt); dc.appendChild(dh);
    const db = el('div', 'nc-donut-body');
    db.appendChild(el('div', 'nc-skel-ring'));
    const leg = el('div', 'nc-donut-legend');
    for (let j = 0; j < 3; j++) {
      const l = el('span', 'nc-skel'); l.style.cssText = `width:${86 - j * 15}%;height:12px`;
      leg.appendChild(l);
    }
    db.appendChild(leg); dc.appendChild(db); dg.appendChild(dc);
  }
  wrap.appendChild(dg);
  return wrap;
}

async function createTransport() {
  const inIframe = (() => {
    try { return window.parent !== window; } catch { return true; }
  })();

  if (inIframe) {
    const app = new App({ name: 'Agy Family Usage', version: '1.4.0' }, {});
    let initialStructured = null;
    const listeners = new Set();

    app.ontoolresult = result => {
      if (result?.structuredContent) {
        initialStructured = result.structuredContent;
        for (const fn of listeners) fn(initialStructured);
      }
    };

    const applyTheme = ctx => {
      if (ctx?.theme === 'light' || ctx?.theme === 'dark') {
        document.documentElement.setAttribute('data-theme', ctx.theme);
        applyDocumentTheme(ctx.theme);
      }
    };

    app.onhostcontextchanged = applyTheme;
    await app.connect();
    applyTheme(app.getHostContext());

    return {
      mode: 'mcp',
      getInitial: () => initialStructured,
      onInitial: fn => listeners.add(fn),
      async call(action, payload = {}) {
        const res = await app.callServerTool({
          name: 'rpc',
          arguments: { action, payload }
        });
        const sc = res?.structuredContent;
        if (res?.isError || sc?.error) throw new Error(sc?.error || res?.content?.[0]?.text || '操作失败');
        return sc || {};
      },
      openExternal(url) {
        try { void app.openLink({ url }); } catch {}
      }
    };
  }

  return {
    mode: 'http',
    getInitial: () => null,
    onInitial: () => {},
    async call(action, payload = {}) {
      const res = await fetch('/api/rpc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, payload })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.error) throw new Error(data?.error || `请求失败 (${res.status})`);
      return data;
    },
    openExternal(url) {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };
}

async function bootApp() {
  const root = document.getElementById('app');
  const transport = await createTransport();

  const ui = {
    boot: null,
    board: null,
    invites: [],
    tab: 'overview',          // 'overview' | 'manage' | 'settings'
    onboardTab: 'join',       // 'join' | 'create'
    win: 'weeklyQuota',       // 'weeklyQuota' | 'quota5h' | 'today' | 'week' | 'month'
    memberFilter: 'all',
    heatmapMetric: 'tokens',
    donutMode: 'model',
    sortBy: 'share',          // 'share' | 'tokens' | 'cost'
    expandedIds: new Set(),
    confirmKey: '',
    copiedKey: '',
    loadingInitial: true,
    syncing: false,
    busyAction: '',
    errorText: '',
    toastText: '',
    lastInvite: null,
    drafts: {
      inviteInput: '',
      joinNickname: '',
      serverUrl: '',
      teamName: '',
      captainNickname: '',
      adminSecret: '',
      inviteNote: '',
      inviteMaxUses: '4',
      inviteExpires: '168'
    }
  };

  function showToast(text) {
    ui.errorText = '';
    ui.toastText = String(text || '');
    render();
    if (ui.toastText) {
      const cap = ui.toastText;
      setTimeout(() => { if (ui.toastText === cap) { ui.toastText = ''; render(); } }, 3000);
    }
  }

  function showError(text) {
    ui.errorText = String(text || '操作失败');
    render();
  }

  async function copyWithFeedback(text, key) {
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {}

    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = String(text ?? '');
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {}
    }

    if (!copied) {
      try {
        await transport.call('copy_text', { text: String(text ?? '') });
        copied = true;
      } catch {}
    }

    if (copied) {
      ui.errorText = '';
      ui.copiedKey = key;
      showToast('已复制到剪贴板');
      setTimeout(() => { if (ui.copiedKey === key) { ui.copiedKey = ''; render(); } }, 1800);
    } else {
      showError('自动复制失败，请手动选中文本复制');
    }
  }

  function applyBootstrap(data) {
    if (!data) return;
    ui.boot = data;
    ui.loadingInitial = false;
    const st = data.state || {};
    if (!ui.drafts.serverUrl && st.serverUrl) ui.drafts.serverUrl = st.serverUrl;
    if (!ui.drafts.joinNickname && st.nickname) ui.drafts.joinNickname = st.nickname;
    if (!ui.drafts.captainNickname) ui.drafts.captainNickname = st.nickname || '队长';
    if (data.board) {
      ui.board = data.board;
      if (ui.memberFilter !== 'all' && !(data.board.members || []).some(m => m.id === ui.memberFilter)) {
        ui.memberFilter = 'all';
      }
      if ((data.board.members || []).length >= 2 && !ui._userPickedDonut) {
        ui.donutMode = 'member';
      }
    }
    if (Array.isArray(data.invites)) ui.invites = data.invites;
  }

  async function refreshAll({ forcePush = false } = {}) {
    ui.syncing = true;
    render();
    try {
      if (forcePush) await transport.call('sync', { force: true });
      const data = await transport.call('bootstrap', { includeBoard: true });
      applyBootstrap(data);
      ui.errorText = '';
    } catch (err) {
      ui.loadingInitial = false;
      showError(err.message || '同步失败');
    } finally {
      ui.syncing = false;
      render();
    }
  }

  function getWindowData(member, winKey) {
    const wins = member?.usage?.windows;
    if (!wins) return null;
    if (wins[winKey]) return wins[winKey];
    if (winKey === 'weeklyQuota') return wins.week || wins.today || null;
    if (winKey === 'quota5h') return wins.today || null;
    return wins.today || null;
  }

  function memberWeightForPool(member, poolGroupKey, winType) {
    const winKey = winType === '5h' ? 'quota5h' : 'weeklyQuota';
    const w = getWindowData(member, winKey);
    if (!w) return 0;
    const poolBucket = w.pools?.[poolGroupKey];
    if (poolBucket && (poolBucket.costUsd > 0 || poolBucket.tokens > 0)) {
      return poolBucket.costUsd > 0 ? poolBucket.costUsd : poolBucket.tokens * 1e-6;
    }
    // Fallback for legacy payloads without per-pool breakdown
    if (poolGroupKey === 'gemini') {
      return w.estimatedCostUsd != null ? Number(w.estimatedCostUsd) : (Number(w.totalTokens) || 0) * 1e-6;
    }
    return 0;
  }

  function aggregateFiltered(members, winKey) {
    let requests = 0, successRequests = 0, errorRequests = 0, retryCount = 0;
    let inputTokens = 0, outputTokens = 0, cacheReadTokens = 0, totalTokens = 0;
    let totalCost = 0, hasCost = false;
    const slotCount = winKey === 'quota5h' ? 20 : winKey === 'today' ? 24 : winKey === 'month' ? 30 : 28;
    const seriesTok = new Array(slotCount).fill(0);
    const seriesReq = new Array(slotCount).fill(0);
    const seriesCost = new Array(slotCount).fill(0);
    const hmMap = new Map();
    let startDayMs = 0;
    const modelMap = new Map();

    for (const m of members) {
      const w = getWindowData(m, winKey);
      if (w) {
        const req = Number(w.requests) || 0;
        const err = Number(w.errorRequests) || 0;
        requests += req;
        errorRequests += err;
        successRequests += w.successRequests !== undefined ? (Number(w.successRequests) || 0) : Math.max(0, req - err);
        retryCount += Number(w.retryCount) || 0;
        inputTokens += Number(w.inputTokens) || 0;
        outputTokens += Number(w.outputTokens) || 0;
        cacheReadTokens += Number(w.cacheReadTokens) || 0;
        totalTokens += Number(w.totalTokens) || 0;
        if (w.estimatedCostUsd != null) { totalCost += Number(w.estimatedCostUsd) || 0; hasCost = true; }

        if (Array.isArray(w.series)) {
          for (let i = 0; i < Math.min(slotCount, w.series.length); i++) {
            const pt = w.series[i];
            if (Array.isArray(pt)) {
              seriesTok[i] += Number(pt[0]) || 0;
              seriesReq[i] += Number(pt[1]) || 0;
              seriesCost[i] += Number(pt[2]) || 0;
            }
          }
        }

        for (const it of w.models || []) {
          const slug = shortModelSlug(it.model);
          const cur = modelMap.get(slug) || { model: slug, totalTokens: 0, requests: 0, estimatedCostUsd: 0, hasCost: false };
          cur.totalTokens += Number(it.totalTokens) || 0;
          cur.requests += Number(it.requests) || 0;
          if (it.estimatedCostUsd != null) { cur.estimatedCostUsd += Number(it.estimatedCostUsd) || 0; cur.hasCost = true; }
          modelMap.set(slug, cur);
        }
      }

      const hm = m.usage?.heatmap;
      if (hm) {
        if (!startDayMs && Number(hm.startDayMs) > 0) startDayMs = Number(hm.startDayMs);
        if (Array.isArray(hm.entries)) {
          for (const [idx, t, r, c] of hm.entries) {
            const cur = hmMap.get(idx) || [idx, 0, 0, 0];
            cur[1] += Number(t) || 0;
            cur[2] += Number(r) || 0;
            cur[3] += Number(c) || 0;
            hmMap.set(idx, cur);
          }
        }
      }
    }

    const cacheHitPct = (inputTokens + cacheReadTokens) > 0
      ? Number(((cacheReadTokens / (inputTokens + cacheReadTokens)) * 100).toFixed(1))
      : null;

    const models = Array.from(modelMap.values()).sort((a, b) => (b.totalTokens - a.totalTokens) || (b.requests - a.requests));
    return {
      requests, successRequests, errorRequests, retryCount,
      inputTokens, outputTokens, cacheReadTokens, totalTokens,
      cacheHitPct, totalCost, hasCost,
      seriesTok, seriesReq, seriesCost,
      heatmapEntries: Array.from(hmMap.values()),
      startDayMs,
      models
    };
  }

  function buildSharedPoolsCard(allMembers, shared, colorByMemberId) {
    const card = el('section', 'nc-card');
    const head = el('div', 'nc-card-head');
    const titleWrap = el('h2', 'nc-card-title');
    titleWrap.appendChild(el('span', '', '家庭组共享配额池'));
    if (shared.tier) titleWrap.appendChild(el('span', 'nc-tier-badge', shared.tier));
    head.appendChild(titleWrap);
    head.appendChild(el('span', 'nc-muted', shared.observedAtMs ? `最新观测：${fmtAgo(shared.observedAtMs)} · 全队共用额度并按成员归因` : '等待成员上报共享池快照'));
    card.appendChild(head);

    if (!shared.pools.length) {
      const b = el('div', 'nc-card-body');
      b.appendChild(el('div', 'nc-muted', '暂无共享配额快照，请先点击右上角刷新同步。'));
      card.appendChild(b);
      return card;
    }

    const grid = el('div', 'nc-pool-grid');
    for (const pool of shared.pools.slice(0, 4)) {
      const cell = el('div', 'nc-pool-cell');
      const remPct = Math.max(0, Math.min(100, Number(pool.remainingPercent ?? 100)));
      const usedPct = Math.max(0, Number((100 - remPct).toFixed(1)));

      const top = el('div', 'nc-pool-top');
      const left = el('div', '');
      left.appendChild(el('span', 'nc-pool-name', `${pool.groupName || pool.groupKey} · ${pool.window === 'weekly' ? '周限额' : '5h 窗口'}`));
      const resetTxt = fmtReset(pool.resetTimeMs, { withClock: true });
      if (resetTxt) left.appendChild(el('span', 'nc-pool-reset num', resetTxt));
      top.appendChild(left);

      top.appendChild(el('span', `nc-pool-rem num ${quotaTone(remPct)}`.trim(), `剩余 ${remPct.toFixed(1)}%`));
      cell.appendChild(top);

      // Compute per-member attribution of the USED portion of this shared pool!
      const weights = allMembers
        .map(m => ({
          member: m,
          weight: memberWeightForPool(m, pool.groupKey, pool.window),
          color: colorByMemberId.get(m.id) || CHART_COLORS[0]
        }))
        .filter(x => x.weight > 0)
        .sort((a, b) => b.weight - a.weight);

      const totalWeight = weights.reduce((s, x) => s + x.weight, 0);

      const track = el('div', 'nc-attr-track');
      if (usedPct > 0) {
        if (totalWeight > 0) {
          for (const w of weights) {
            const shareFrac = w.weight / totalWeight;
            const segPct = usedPct * shareFrac;
            const seg = el('div', 'nc-attr-seg');
            seg.style.width = `${Math.max(1.2, segPct).toFixed(2)}%`;
            seg.style.background = w.color;
            seg.title = `${w.member.nickname || '未命名'}：占本池消耗 ${(shareFrac * 100).toFixed(1)}%（约消耗 ${segPct.toFixed(1)}% 共享额度）`;
            track.appendChild(seg);
          }
        } else {
          const seg = el('div', 'nc-attr-seg');
          seg.style.width = `${usedPct}%`;
          seg.style.background = quotaColorVar(remPct);
          track.appendChild(seg);
        }
      }
      cell.appendChild(track);

      const leg = el('div', 'nc-pool-legend');
      if (usedPct <= 0) {
        leg.appendChild(el('span', '', '本周期满额未消耗'));
      } else if (totalWeight > 0) {
        const chips = el('div', 'nc-pool-chips');
        for (const w of weights.slice(0, 3)) {
          const sharePct = Math.round((w.weight / totalWeight) * 100);
          const poolPts = (usedPct * (w.weight / totalWeight)).toFixed(1);
          const chip = el('span', 'nc-chip num');
          const d = el('span', 'nc-dot-sm'); d.style.background = w.color;
          chip.appendChild(d);
          chip.appendChild(el('span', '', `${w.member.nickname || '未命名'} ${sharePct}% (~${poolPts}%)`));
          chips.appendChild(chip);
        }
        leg.appendChild(chips);
        leg.appendChild(el('span', 'num', `共已用 ${usedPct.toFixed(1)}%`));
      } else {
        leg.appendChild(el('span', 'num', `已消耗 ${usedPct.toFixed(1)}% · 等待成员明细归因`));
      }
      cell.appendChild(leg);
      grid.appendChild(cell);
    }

    card.appendChild(grid);
    return card;
  }

  function renderHeader(state, joined) {
    const header = el('header', 'nc-header');
    const brand = el('div', 'nc-brand');
    const iconBox = el('span', 'nc-brand-icon');
    iconBox.appendChild(createIcon('users', { size: 15 }));
    brand.appendChild(iconBox);
    brand.appendChild(el('h1', 'nc-brand-title', joined ? (state.teamName || '家庭组用量') : '家庭组用量'));
    if (joined) {
      brand.appendChild(el('span', 'nc-tier-badge', state.role === 'captain' ? '队长' : '组员'));
    }
    header.appendChild(brand);

    if (joined) {
      const right = el('div', 'nc-header-right');
      const tabs = el('nav', 'nc-tabs');
      for (const [key, label] of [
        ['overview', '概览'],
        ['manage', state.role === 'captain' ? '邀请管理' : '队伍'],
        ['settings', '设置']
      ]) {
        const b = el('button', `nc-tab ${ui.tab === key ? 'active' : ''}`.trim(), label);
        b.type = 'button';
        b.addEventListener('click', () => {
          ui.tab = key;
          ui.confirmKey = '';
          ui.errorText = '';
          render();
        });
        tabs.appendChild(b);
      }
      right.appendChild(tabs);

      const refBtn = el('button', 'nc-icon-btn');
      refBtn.type = 'button';
      refBtn.title = '立即同步最新共享池与用量';
      refBtn.disabled = ui.syncing;
      refBtn.appendChild(createIcon('refresh', { size: 14, className: ui.syncing ? 'nc-spin' : '' }));
      refBtn.addEventListener('click', async () => {
        await refreshAll({ forcePush: true });
        if (!ui.errorText) showToast('已同步最新数据');
      });
      right.appendChild(refBtn);
      header.appendChild(right);
    }

    return header;
  }

  function renderWelcome() {
    const grid = el('div', 'nc-welcome-grid');

    const leftCard = el('section', 'nc-card');
    const lHead = el('div', 'nc-card-head');
    lHead.appendChild(el('h2', 'nc-card-title', '本机实时共享池预览'));
    const local = ui.boot?.local;
    const statusBadge = el('span', 'nc-time-meta');
    statusBadge.appendChild(el('span', `nc-live-dot ${local?.meta?.powertoolsDetected ? '' : 'idle'}`.trim()));
    statusBadge.appendChild(el('span', '', local?.meta?.powertoolsDetected ? '已连接 powertools' : '未检测到数据'));
    lHead.appendChild(statusBadge);
    leftCard.appendChild(lHead);

    const lBody = el('div', 'nc-card-body');
    const qs = local?.payload?.quotas || [];
    const primaryTwo = [
      qs.find(q => q.groupKey === 'gemini' && q.window === '5h') || qs[0] || { groupName: 'Gemini', window: '5h', remainingPercent: 0, resetTimeMs: null },
      qs.find(q => q.groupKey === 'gemini' && q.window === 'weekly') || qs[1] || { groupName: 'Gemini', window: 'weekly', remainingPercent: 0, resetTimeMs: null }
    ];

    const arcs = el('div', 'nc-arcs');
    for (const q of primaryTwo) {
      const r = fmtReset(q.resetTimeMs);
      arcs.appendChild(buildArcGauge({
        percent: q.remainingPercent,
        title: `${q.groupName || 'Gemini'} · ${q.window === 'weekly' ? '周限额' : '5h 窗口'}`,
        subtitle: r ? `${r}后重置` : '满额可用',
        color: quotaColorVar(q.remainingPercent)
      }));
    }
    lBody.appendChild(arcs);

    const wk = local?.payload?.windows?.weeklyQuota || local?.payload?.windows?.today;
    const kv = el('div', 'nc-kv-list');
    for (const [k, v] of [
      ['本轮周限额消耗', `${fmtTokens(wk?.totalTokens || 0)} tok · ${fmtInt(wk?.requests || 0)} 次`],
      ['估算费用', fmtUsd(wk?.estimatedCostUsd)],
      ['主力模型', shortModelSlug(wk?.models?.[0]?.model || '暂无记录')],
      ['账号方案', local?.payload?.tier || '未检测到方案']
    ]) {
      const r = el('div', 'nc-kv-row');
      r.appendChild(el('span', 'nc-muted', k));
      r.appendChild(el('span', 'num', v));
      kv.appendChild(r);
    }
    lBody.appendChild(kv);
    leftCard.appendChild(lBody);
    grid.appendChild(leftCard);

    const rightCard = el('section', 'nc-card');
    const rHead = el('div', 'nc-card-head');
    rHead.appendChild(el('h2', 'nc-card-title', '加入或创建家庭组'));
    const sw = el('div', 'nc-pill-switch');
    for (const [k, label] of [['join', '组员加入'], ['create', '队长建队']]) {
      const b = el('button', `nc-pill-btn ${ui.onboardTab === k ? 'active' : ''}`.trim(), label);
      b.type = 'button';
      b.addEventListener('click', () => { ui.onboardTab = k; ui.errorText = ''; render(); });
      sw.appendChild(b);
    }
    rHead.appendChild(sw);
    rightCard.appendChild(rHead);

    const rBody = el('div', 'nc-card-body');
    if (ui.onboardTab === 'join') {
      const f1 = el('div', 'nc-field');
      f1.appendChild(el('label', 'nc-label', '邀请口令或邀请链接'));
      const ta = el('textarea', 'nc-textarea');
      ta.placeholder = '粘贴队长发来的 AGYFAM1:... 口令或邀请链接';
      ta.value = ui.drafts.inviteInput;
      ta.addEventListener('input', () => { ui.drafts.inviteInput = ta.value; });
      f1.appendChild(ta);
      rBody.appendChild(f1);

      const f2 = el('div', 'nc-field');
      f2.appendChild(el('label', 'nc-label', '我的显示昵称'));
      const nick = el('input', 'nc-input');
      nick.placeholder = '例如：小明';
      nick.value = ui.drafts.joinNickname;
      nick.addEventListener('input', () => { ui.drafts.joinNickname = nick.value; });
      f2.appendChild(nick);
      rBody.appendChild(f2);

      rBody.appendChild(buildBtn(ui.busyAction === 'join' ? '正在加入家庭组…' : '加入家庭组', {
        variant: 'primary full',
        loading: ui.busyAction === 'join',
        onClick: async () => {
          try {
            ui.busyAction = 'join'; ui.errorText = ''; render();
            await transport.call('join_team', {
              inviteInput: ui.drafts.inviteInput.trim(),
              nickname: ui.drafts.joinNickname.trim()
            });
            ui.tab = 'overview';
            await refreshAll({ forcePush: true });
            showToast('成功加入家庭组并已上报用量');
          } catch (err) { showError(err.message); }
          finally { ui.busyAction = ''; render(); }
        }
      }));
    } else {
      const fUrl = el('div', 'nc-field');
      fUrl.appendChild(el('label', 'nc-label', 'Cloudflare Worker 节点地址'));
      const urlIn = el('input', 'nc-input mono');
      urlIn.placeholder = 'https://agy-family-usage.yourname.workers.dev';
      urlIn.value = ui.drafts.serverUrl;
      urlIn.addEventListener('input', () => { ui.drafts.serverUrl = urlIn.value; });
      fUrl.appendChild(urlIn);
      rBody.appendChild(fUrl);

      const g2 = el('div', 'nc-grid-2');
      const fTeam = el('div', 'nc-field');
      fTeam.appendChild(el('label', 'nc-label', '家庭组名称'));
      const tIn = el('input', 'nc-input'); tIn.placeholder = '例如：AI 家庭小队'; tIn.value = ui.drafts.teamName;
      tIn.addEventListener('input', () => { ui.drafts.teamName = tIn.value; });
      fTeam.appendChild(tIn);

      const fNick = el('div', 'nc-field');
      fNick.appendChild(el('label', 'nc-label', '队长昵称'));
      const nIn = el('input', 'nc-input'); nIn.value = ui.drafts.captainNickname;
      nIn.addEventListener('input', () => { ui.drafts.captainNickname = nIn.value; });
      fNick.appendChild(nIn);
      g2.appendChild(fTeam); g2.appendChild(fNick);
      rBody.appendChild(g2);

      const fSec = el('div', 'nc-field');
      fSec.appendChild(el('label', 'nc-label', '建队口令 ADMIN_SECRET（未设置可留空）'));
      const sIn = el('input', 'nc-input'); sIn.type = 'password'; sIn.placeholder = '选填'; sIn.value = ui.drafts.adminSecret;
      sIn.addEventListener('input', () => { ui.drafts.adminSecret = sIn.value; });
      fSec.appendChild(sIn);
      rBody.appendChild(fSec);

      const acts = el('div', 'nc-grid-2');
      acts.appendChild(buildBtn(ui.busyAction === 'health' ? '检测中…' : '测试节点连通', {
        loading: ui.busyAction === 'health',
        onClick: async () => {
          try {
            ui.busyAction = 'health'; render();
            const h = await transport.call('health_check', { serverUrl: ui.drafts.serverUrl.trim() });
            showToast(`节点在线 v${h.version || '1.4'}${h.requiresAdminSecret ? ' · 需建队口令' : ''}`);
          } catch (err) { showError(err.message); }
          finally { ui.busyAction = ''; render(); }
        }
      }));
      acts.appendChild(buildBtn(ui.busyAction === 'create' ? '创建中…' : '创建家庭组', {
        variant: 'primary',
        loading: ui.busyAction === 'create',
        onClick: async () => {
          try {
            ui.busyAction = 'create'; ui.errorText = ''; render();
            await transport.call('create_team', {
              serverUrl: ui.drafts.serverUrl.trim(),
              teamName: ui.drafts.teamName.trim() || '我的家庭组',
              nickname: ui.drafts.captainNickname.trim() || '队长',
              adminSecret: ui.drafts.adminSecret.trim()
            });
            ui.tab = 'manage';
            await refreshAll({ forcePush: true });
            showToast('家庭组已创建，去生成邀请码吧');
          } catch (err) { showError(err.message); }
          finally { ui.busyAction = ''; render(); }
        }
      }));
      rBody.appendChild(acts);
    }

    const note = el('div', 'nc-time-meta');
    note.appendChild(createIcon('shield', { size: 13 }));
    note.appendChild(el('span', '', '仅同步脱敏汇总与共享池状态，账号凭据与对话正文永不离开本机'));
    rBody.appendChild(note);
    rightCard.appendChild(rBody);
    grid.appendChild(rightCard);
    return grid;
  }

  function renderOverview(container) {
    if (!ui.board) {
      container.appendChild(buildSkeletonScreen());
      return;
    }

    const allMembers = ui.board.members || [];
    const onlineCount = allMembers.filter(m => m.usage?.updatedAtMs && (Date.now() - m.usage.updatedAtMs) < 30 * 60_000).length;
    const shared = resolveSharedPools(allMembers);

    // Stable color map per member sorted by weekly cost/tokens
    const colorByMemberId = new Map();
    [...allMembers]
      .sort((a, b) => (getWindowData(b, ui.win)?.totalTokens || 0) - (getWindowData(a, ui.win)?.totalTokens || 0))
      .forEach((m, idx) => colorByMemberId.set(m.id, memberColor(idx)));

    // Filter Bar
    const fBar = el('div', 'nc-filter-bar');
    const fLeft = el('div', 'nc-filters-left');

    const winSel = el('select', 'nc-select-pill');
    for (const [v, l] of [
      ['weeklyQuota', '本轮周限额内用量'],
      ['quota5h', '本轮 5h 窗口内用量'],
      ['today', '今日用量'],
      ['week', '近 7 天用量'],
      ['month', '近 30 天用量']
    ]) {
      const o = el('option', '', l); o.value = v;
      if (ui.win === v) o.selected = true;
      winSel.appendChild(o);
    }
    winSel.addEventListener('change', () => { ui.win = winSel.value; render(); });
    fLeft.appendChild(winSel);

    const memSel = el('select', 'nc-select-pill');
    const allOpt = el('option', '', `全部成员 (${allMembers.length}人)`);
    allOpt.value = 'all';
    if (ui.memberFilter === 'all') allOpt.selected = true;
    memSel.appendChild(allOpt);
    for (const m of allMembers) {
      const o = el('option', '', `${m.nickname || '未命名'}${m.isSelf ? ' (我)' : ''}`);
      o.value = m.id;
      if (ui.memberFilter === m.id) o.selected = true;
      memSel.appendChild(o);
    }
    memSel.addEventListener('change', () => { ui.memberFilter = memSel.value; render(); });
    fLeft.appendChild(memSel);
    fBar.appendChild(fLeft);

    const meta = el('div', 'nc-time-meta');
    meta.appendChild(el('span', `nc-live-dot ${onlineCount > 0 ? '' : 'idle'}`.trim()));
    meta.appendChild(el('span', 'num', `${fmtWindowSubtitle(ui.win, shared.pools)} · ${onlineCount}/${allMembers.length} 在线`));
    fBar.appendChild(meta);
    container.appendChild(fBar);

    if (ui.board.restrictedView) {
      container.appendChild(el('div', 'nc-muted', '队长当前关闭了「组员互看全员用量」，目前仅展示你自己的数据。'));
    }

    // 1. HERO: Unified Shared Family Quota Pools with Member Attribution
    container.appendChild(buildSharedPoolsCard(allMembers, shared, colorByMemberId));

    const filteredMembers = ui.memberFilter === 'all'
      ? allMembers
      : allMembers.filter(m => m.id === ui.memberFilter);
    const agg = aggregateFiltered(filteredMembers, ui.win);

    // 2. 3 Crisp Sparkline KPI Cards
    const kpiGrid = el('section', 'nc-kpi-grid');

    const c1 = el('article', 'nc-kpi-card');
    const c1Top = el('div', 'nc-kpi-top');
    c1Top.appendChild(el('span', 'nc-kpi-label', '请求次数'));
    const ic1 = el('span', 'nc-kpi-icon'); ic1.appendChild(createIcon('pulse', { size: 14 }));
    c1Top.appendChild(ic1); c1.appendChild(c1Top);
    c1.appendChild(el('div', 'nc-kpi-val num', fmtInt(agg.requests)));
    const c1Sub = el('div', 'nc-kpi-sub');
    const stRow = el('div', 'nc-kpi-status-row');
    const okChip = el('span', 'nc-status-chip ok num');
    const okD = el('span', 'nc-dot-sm'); okD.style.background = 'var(--success)';
    okChip.appendChild(okD); okChip.appendChild(el('span', '', `${fmtInt(agg.successRequests)} 成功`));
    stRow.appendChild(okChip);
    if (agg.errorRequests > 0) {
      const errChip = el('span', 'nc-status-chip err num');
      const errD = el('span', 'nc-dot-sm'); errD.style.background = 'var(--danger)';
      errChip.appendChild(errD); errChip.appendChild(el('span', '', `${fmtInt(agg.errorRequests)} 错误`));
      stRow.appendChild(errChip);
    }
    c1Sub.appendChild(stRow);
    c1Sub.appendChild(el('div', 'num', agg.retryCount > 0 ? `${fmtInt(agg.retryCount)} 次重试` : `${filteredMembers.length} 位成员合计`));
    c1.appendChild(c1Sub);
    c1.appendChild(buildSparklineSvg(agg.seriesReq));
    kpiGrid.appendChild(c1);

    const c2 = el('article', 'nc-kpi-card');
    const c2Top = el('div', 'nc-kpi-top');
    c2Top.appendChild(el('span', 'nc-kpi-label', '累计 Token'));
    const ic2 = el('span', 'nc-kpi-icon'); ic2.appendChild(createIcon('layers', { size: 14 }));
    c2Top.appendChild(ic2); c2.appendChild(c2Top);
    c2.appendChild(el('div', 'nc-kpi-val num', fmtTokens(agg.totalTokens)));
    const c2Sub = el('div', 'nc-kpi-sub');
    c2Sub.appendChild(el('div', 'num', `${fmtTokens(agg.inputTokens + agg.cacheReadTokens)} 输入 / ${fmtTokens(agg.outputTokens)} 输出`));
    c2Sub.appendChild(el('div', 'num', agg.cacheHitPct != null ? `缓存命中 ${agg.cacheHitPct}% (${fmtTokens(agg.cacheReadTokens)})` : '暂无缓存命中数据'));
    c2.appendChild(c2Sub);
    c2.appendChild(buildSparklineSvg(agg.seriesTok));
    kpiGrid.appendChild(c2);

    const c3 = el('article', 'nc-kpi-card');
    const c3Top = el('div', 'nc-kpi-top');
    c3Top.appendChild(el('span', 'nc-kpi-label', '费用'));
    const ic3 = el('span', 'nc-kpi-icon'); ic3.appendChild(createIcon('receipt', { size: 14 }));
    c3Top.appendChild(ic3); c3.appendChild(c3Top);
    c3.appendChild(el('div', 'nc-kpi-val num', agg.hasCost ? fmtUsd(agg.totalCost) : '未共享'));
    const c3Sub = el('div', 'nc-kpi-sub');
    const avgCost = agg.hasCost && agg.requests > 0 ? fmtUsd(agg.totalCost / agg.requests) : '—';
    c3Sub.appendChild(el('div', 'num', `单次均价 ${avgCost}`));
    c3Sub.appendChild(el('div', '', '标准 API 费率折算（用于归因权重）'));
    c3.appendChild(c3Sub);
    c3.appendChild(buildSparklineSvg(agg.seriesCost));
    kpiGrid.appendChild(c3);

    container.appendChild(kpiGrid);

    // 3. Member Consumption Attribution Leaderboard (ZERO duplicate quota bars!)
    const memCard = el('section', 'nc-card');
    const mHead = el('div', 'nc-card-head');
    mHead.appendChild(el('h2', 'nc-card-title', `成员消耗贡献榜 (${filteredMembers.length})`));
    const mSort = el('div', 'nc-pill-switch');
    for (const [k, label] of [['share', '按消耗占比'], ['tokens', '按 Token'], ['cost', '按费用']]) {
      const b = el('button', `nc-pill-btn ${ui.sortBy === k ? 'active' : ''}`.trim(), label);
      b.type = 'button';
      b.addEventListener('click', () => { ui.sortBy = k; render(); });
      mSort.appendChild(b);
    }
    mHead.appendChild(mSort);
    memCard.appendChild(mHead);

    const totalTeamWeight = allMembers.reduce((s, m) => {
      const w = getWindowData(m, ui.win);
      const val = w?.estimatedCostUsd != null ? Number(w.estimatedCostUsd) : (Number(w?.totalTokens) || 0) * 1e-6;
      return s + val;
    }, 0);

    // Reference shared pool used % matching current window (for estimated pool points burned)
    const refPool = ui.win === 'quota5h'
      ? shared.pools.find(p => p.groupKey === 'gemini' && p.window === '5h')
      : shared.pools.find(p => p.groupKey === 'gemini' && p.window === 'weekly');
    const refUsedPct = refPool ? Math.max(0, 100 - Number(refPool.remainingPercent ?? 100)) : null;

    const scored = filteredMembers.map(m => {
      const w = getWindowData(m, ui.win);
      const weight = w?.estimatedCostUsd != null ? Number(w.estimatedCostUsd) : (Number(w?.totalTokens) || 0) * 1e-6;
      const sharePct = totalTeamWeight > 0 ? (weight / totalTeamWeight) * 100 : 0;
      return { m, w, weight, sharePct };
    }).sort((a, b) => {
      if (ui.sortBy === 'tokens') return (b.w?.totalTokens || 0) - (a.w?.totalTokens || 0);
      if (ui.sortBy === 'cost') return (b.w?.estimatedCostUsd || 0) - (a.w?.estimatedCostUsd || 0);
      return (b.sharePct - a.sharePct) || ((b.w?.totalTokens || 0) - (a.w?.totalTokens || 0));
    });

    scored.forEach(({ m, w, sharePct }, idx) => {
      const isExp = ui.expandedIds.has(m.id);
      const row = el('div', `nc-member-row ${isExp ? 'expanded' : ''}`.trim());
      const btn = el('button', 'nc-member-btn');
      btn.type = 'button';
      btn.addEventListener('click', () => {
        if (ui.expandedIds.has(m.id)) ui.expandedIds.delete(m.id);
        else ui.expandedIds.add(m.id);
        render();
      });

      const ident = el('div', 'nc-member-ident');
      ident.appendChild(el('span', 'nc-rank num', `#${idx + 1}`));
      ident.appendChild(buildAvatar(m.nickname));
      const mTxt = el('div', 'nc-member-text');
      const mName = el('div', 'nc-member-name');
      mName.appendChild(el('span', '', m.nickname || '未命名'));
      if (m.role === 'captain') mName.appendChild(el('span', 'nc-tag', '队长'));
      mTxt.appendChild(mName);
      mTxt.appendChild(el('div', 'nc-member-meta', [m.deviceLabel, m.usage?.maskedEmail, fmtAgo(m.usage?.updatedAtMs)].filter(Boolean).join(' · ')));
      ident.appendChild(mTxt);
      btn.appendChild(ident);

      // Middle: Attribution Share Bar + Top Model Slugs
      const col = el('div', 'nc-contrib-col');
      const cTop = el('div', 'nc-contrib-top');
      cTop.appendChild(el('span', 'nc-contrib-pct num', `占全队消耗 ${sharePct.toFixed(1)}%`));
      if (refUsedPct != null && refUsedPct > 0 && (ui.win === 'weeklyQuota' || ui.win === 'quota5h')) {
        const estPts = (refUsedPct * (sharePct / 100)).toFixed(1);
        cTop.appendChild(el('span', 'nc-contrib-est num', `约消耗 ${estPts}% ${ui.win === 'quota5h' ? '5h池' : '周池'}`));
      }
      col.appendChild(cTop);

      const tr = el('div', 'nc-contrib-track');
      const fl = el('div', 'nc-contrib-fill');
      fl.style.width = `${Math.max(sharePct > 0 ? 2 : 0, Math.min(100, sharePct)).toFixed(1)}%`;
      fl.style.background = colorByMemberId.get(m.id) || 'var(--primary)';
      tr.appendChild(fl);
      col.appendChild(tr);

      const topModels = (w?.models || []).slice(0, 2);
      if (topModels.length) {
        const mp = el('div', 'nc-model-pills');
        for (const tm of topModels) mp.appendChild(el('span', 'nc-model-slug', shortModelSlug(tm.model)));
        col.appendChild(mp);
      }
      btn.appendChild(col);

      // Right: Tokens + Reqs + Cost
      const right = el('div', 'nc-member-right');
      const numCol = el('div', '');
      numCol.appendChild(el('div', 'nc-member-tok num', fmtTokens(w?.totalTokens || 0)));
      numCol.appendChild(el('div', 'nc-member-cost num', [`${fmtInt(w?.requests || 0)} 次`, w?.estimatedCostUsd != null ? fmtUsd(w.estimatedCostUsd) : ''].filter(Boolean).join(' · ')));
      right.appendChild(numCol);
      const ch = el('span', 'nc-chev'); ch.appendChild(createIcon('chevronRight', { size: 14 }));
      right.appendChild(ch);
      btn.appendChild(right);
      row.appendChild(btn);

      if (isExp) {
        const dr = el('div', 'nc-member-drawer');
        const box = el('div', 'nc-drawer-box');
        const st = el('div', 'nc-drawer-stats');
        for (const [l, v] of [
          ['输入 Token', fmtTokens(w?.inputTokens || 0)],
          ['输出 Token', fmtTokens(w?.outputTokens || 0)],
          ['缓存读取', fmtTokens(w?.cacheReadTokens || 0)],
          ['缓存命中', w?.cacheHitPercent != null ? `${w.cacheHitPercent}%` : '—']
        ]) {
          const b = el('div', '');
          b.appendChild(el('div', 'nc-mini-l', l));
          b.appendChild(el('div', 'nc-mini-v num', v));
          st.appendChild(b);
        }
        box.appendChild(st);

        if (w?.models?.length) {
          const ml = el('div', 'nc-model-list');
          w.models.slice(0, 8).forEach((item, i) => {
            const mr = el('div', 'nc-model-row');
            const left = el('div', 'nc-model-left');
            const d = el('span', 'nc-dot-sm'); d.style.background = CHART_COLORS[i % CHART_COLORS.length];
            left.appendChild(d); left.appendChild(el('span', '', shortModelSlug(item.model)));
            mr.appendChild(left);
            mr.appendChild(el('span', 'nc-model-right num', [fmtTokens(item.totalTokens), `${fmtInt(item.requests)}次`, item.estimatedCostUsd != null ? fmtUsd(item.estimatedCostUsd) : ''].filter(Boolean).join(' · ')));
            ml.appendChild(mr);
          });
          box.appendChild(ml);
        } else {
          box.appendChild(el('div', 'nc-muted', '暂无模型使用明细'));
        }
        dr.appendChild(box);
        row.appendChild(dr);
      }
      memCard.appendChild(row);
    });
    container.appendChild(memCard);

    // 4. Jewel-like 7x48 Activity Heatmap
    container.appendChild(buildHeatmapCard({
      entries: agg.heatmapEntries,
      startDayMs: agg.startDayMs,
      metric: ui.heatmapMetric,
      onMetricChange: m => { ui.heatmapMetric = m; render(); },
      fmtTokens,
      fmtUsd,
      fmtInt
    }));

    // 5. Refined Dual SVG Donut Charts
    const effectiveDonutMode = ui.memberFilter !== 'all' ? 'model' : ui.donutMode;
    const onDonutToggle = ui.memberFilter === 'all'
      ? m => { ui._userPickedDonut = true; ui.donutMode = m; render(); }
      : null;

    let tokenItems = [];
    let costItems = [];
    if (effectiveDonutMode === 'member') {
      const byTok = [...filteredMembers].sort((a, b) => (getWindowData(b, ui.win)?.totalTokens || 0) - (getWindowData(a, ui.win)?.totalTokens || 0));
      tokenItems = byTok.map(m => ({
        name: m.nickname || '未命名',
        value: getWindowData(m, ui.win)?.totalTokens || 0,
        displayValue: fmtTokens(getWindowData(m, ui.win)?.totalTokens || 0),
        color: colorByMemberId.get(m.id) || CHART_COLORS[0]
      }));
      const byCost = [...filteredMembers].sort((a, b) => (getWindowData(b, ui.win)?.estimatedCostUsd || 0) - (getWindowData(a, ui.win)?.estimatedCostUsd || 0));
      costItems = byCost.map(m => ({
        name: m.nickname || '未命名',
        value: getWindowData(m, ui.win)?.estimatedCostUsd || 0,
        displayValue: fmtUsd(getWindowData(m, ui.win)?.estimatedCostUsd || 0),
        color: colorByMemberId.get(m.id) || CHART_COLORS[0]
      }));
    } else {
      tokenItems = agg.models.map((item, i) => ({
        name: item.model,
        value: item.totalTokens,
        displayValue: fmtTokens(item.totalTokens),
        color: CHART_COLORS[i % CHART_COLORS.length]
      }));
      costItems = [...agg.models]
        .sort((a, b) => (b.estimatedCostUsd || 0) - (a.estimatedCostUsd || 0))
        .map((item, i) => ({
          name: item.model,
          value: item.estimatedCostUsd || 0,
          displayValue: fmtUsd(item.estimatedCostUsd || 0),
          color: CHART_COLORS[i % CHART_COLORS.length]
        }));
    }

    const donutGrid = el('section', 'nc-grid-2');
    donutGrid.appendChild(buildDonutCard({
      title: 'Token 分布',
      centerValue: fmtTokens(agg.totalTokens),
      centerLabel: 'Token',
      items: tokenItems,
      mode: effectiveDonutMode,
      onModeChange: onDonutToggle
    }));
    donutGrid.appendChild(buildDonutCard({
      title: '费用分布',
      centerValue: agg.hasCost ? fmtUsd(agg.totalCost) : '—',
      centerLabel: '费用 (USD)',
      items: costItems,
      mode: effectiveDonutMode,
      onModeChange: onDonutToggle
    }));
    container.appendChild(donutGrid);
  }

  function renderManageTab(container) {
    const state = ui.boot.state;
    const isCaptain = state.role === 'captain';

    if (!isCaptain) {
      const card = el('section', 'nc-card');
      const h = el('div', 'nc-card-head'); h.appendChild(el('h2', 'nc-card-title', '当前家庭组'));
      card.appendChild(h);
      const r1 = el('div', 'nc-row');
      const i1 = el('div', 'nc-row-info');
      i1.appendChild(el('div', 'nc-row-title', state.teamName || state.teamId));
      i1.appendChild(el('div', 'nc-row-desc', '你以组员身份加入，仅队长可生成邀请码或管理成员权限。'));
      r1.appendChild(i1); card.appendChild(r1);

      const r2 = el('div', 'nc-row');
      const i2 = el('div', 'nc-row-info');
      i2.appendChild(el('div', 'nc-row-title', '退出家庭组'));
      i2.appendChild(el('div', 'nc-row-desc', '退出后将清除云端用量快照，本地历史不受影响。'));
      r2.appendChild(i2);
      if (ui.confirmKey === 'leave') {
        const g = el('div', 'nc-actions');
        g.appendChild(buildBtn('取消', { size: 'sm', onClick: () => { ui.confirmKey = ''; render(); } }));
        g.appendChild(buildBtn(ui.busyAction === 'leave' ? '退出中…' : '确认退出', {
          variant: 'danger', size: 'sm', loading: ui.busyAction === 'leave',
          onClick: async () => {
            try {
              ui.busyAction = 'leave'; render();
              await transport.call('leave_team');
              ui.board = null; ui.confirmKey = '';
              await refreshAll(); showToast('已退出家庭组');
            } catch (err) { showError(err.message); }
            finally { ui.busyAction = ''; render(); }
          }
        }));
        r2.appendChild(g);
      } else {
        r2.appendChild(buildBtn('退出家庭组', { variant: 'danger', size: 'sm', onClick: () => { ui.confirmKey = 'leave'; render(); } }));
      }
      card.appendChild(r2); container.appendChild(card);
      return;
    }

    const invCard = el('section', 'nc-card');
    const iHead = el('div', 'nc-card-head');
    iHead.appendChild(el('h2', 'nc-card-title', '邀请新成员'));
    iHead.appendChild(el('span', 'nc-muted', '口令自动内嵌节点与队伍信息，组员粘贴即入队'));
    invCard.appendChild(iHead);

    const iBody = el('div', 'nc-card-body');
    const g3 = el('div', 'nc-grid-3');

    const fU = el('div', 'nc-field'); fU.appendChild(el('label', 'nc-label', '使用上限'));
    const uSel = el('select', 'nc-select');
    for (const [v, l] of [['1', '限 1 人'], ['4', '限 4 人'], ['5', '限 5 人'], ['10', '限 10 人'], ['0', '不限人数']]) {
      const o = el('option', '', l); o.value = v; if (ui.drafts.inviteMaxUses === v) o.selected = true;
      uSel.appendChild(o);
    }
    uSel.addEventListener('change', () => { ui.drafts.inviteMaxUses = uSel.value; });
    fU.appendChild(uSel);

    const fE = el('div', 'nc-field'); fE.appendChild(el('label', 'nc-label', '有效期'));
    const eSel = el('select', 'nc-select');
    for (const [v, l] of [['24', '24 小时'], ['168', '7 天'], ['720', '30 天'], ['0', '永久有效']]) {
      const o = el('option', '', l); o.value = v; if (ui.drafts.inviteExpires === v) o.selected = true;
      eSel.appendChild(o);
    }
    eSel.addEventListener('change', () => { ui.drafts.inviteExpires = eSel.value; });
    fE.appendChild(eSel);

    const fN = el('div', 'nc-field'); fN.appendChild(el('label', 'nc-label', '备注（选填）'));
    const nIn = el('input', 'nc-input'); nIn.placeholder = '例如：给小明'; nIn.value = ui.drafts.inviteNote;
    nIn.addEventListener('input', () => { ui.drafts.inviteNote = nIn.value; });
    fN.appendChild(nIn);
    g3.appendChild(fU); g3.appendChild(fE); g3.appendChild(fN);
    iBody.appendChild(g3);

    const gRow = el('div', ''); gRow.style.display = 'flex'; gRow.style.justifyContent = 'flex-end';
    gRow.appendChild(buildBtn(ui.busyAction === 'invite' ? '生成中…' : '生成邀请码', {
      variant: 'primary', icon: 'plus', loading: ui.busyAction === 'invite',
      onClick: async () => {
        try {
          ui.busyAction = 'invite'; render();
          const res = await transport.call('create_invite', {
            maxUses: Number(ui.drafts.inviteMaxUses),
            expiresInHours: Number(ui.drafts.inviteExpires),
            note: ui.drafts.inviteNote.trim()
          });
          ui.lastInvite = res.invite; ui.drafts.inviteNote = '';
          await refreshAll(); showToast(`已生成邀请码 ${res.invite.code}`);
        } catch (err) { showError(err.message); }
        finally { ui.busyAction = ''; render(); }
      }
    }));
    iBody.appendChild(gRow);

    const teamTitle = state.teamName || ui.board?.team?.name || '';

    if (ui.lastInvite) {
      const promptText = buildAgyInvitePrompt({
        teamName: teamTitle,
        inviteToken: ui.lastInvite.inviteToken,
        inviteLink: ui.lastInvite.inviteLink
      });
      const v = el('div', 'nc-voucher');
      const vt = el('div', 'nc-voucher-top');
      vt.appendChild(el('span', 'nc-voucher-code', ui.lastInvite.code));
      const va = el('div', 'nc-actions');
      va.appendChild(buildBtn(ui.copiedKey === 'v-p' ? '已复制 AGY 指令' : '复制 AGY 安装指令', {
        variant: 'primary', size: 'sm', icon: ui.copiedKey === 'v-p' ? 'check' : 'copy',
        onClick: () => copyWithFeedback(promptText, 'v-p')
      }));
      va.appendChild(buildBtn(ui.copiedKey === 'v-t' ? '已复制口令' : '复制口令', {
        size: 'sm', icon: ui.copiedKey === 'v-t' ? 'check' : 'copy',
        onClick: () => copyWithFeedback(ui.lastInvite.inviteToken, 'v-t')
      }));
      va.appendChild(buildBtn(ui.copiedKey === 'v-l' ? '已复制链接' : '复制链接', {
        size: 'sm', icon: ui.copiedKey === 'v-l' ? 'check' : 'link',
        onClick: () => copyWithFeedback(ui.lastInvite.inviteLink, 'v-l')
      }));
      vt.appendChild(va); v.appendChild(vt);
      v.appendChild(el('div', 'nc-row-desc', '发给群友直接粘贴到 Antigravity 对话框，AI 会自动安装插件并完成入队：'));
      v.appendChild(el('pre', 'nc-prompt-preview', promptText));
      iBody.appendChild(v);
    }
    invCard.appendChild(iBody);

    for (const inv of ui.invites) {
      const r = el('div', 'nc-row');
      const info = el('div', 'nc-row-info');
      info.appendChild(el('div', 'nc-row-title mono', `${inv.code}${inv.note ? ` · ${inv.note}` : ''}`));
      const useStr = inv.maxUses > 0 ? `已用 ${inv.usedCount}/${inv.maxUses}` : `已用 ${inv.usedCount} 次`;
      const expStr = inv.expired ? '已过期' : inv.exhausted ? '已用完' : (inv.expiresAtMs ? `到期 ${new Date(inv.expiresAtMs).toLocaleDateString()}` : '永久有效');
      info.appendChild(el('div', 'nc-row-desc', `${useStr} · ${expStr}`));
      r.appendChild(info);

      const acts = el('div', 'nc-actions');
      const pk = `p:${inv.id}`, tk = `t:${inv.id}`, lk = `l:${inv.id}`, rk = `revoke:${inv.id}`;
      const invPrompt = buildAgyInvitePrompt({
        teamName: teamTitle,
        inviteToken: inv.inviteToken,
        inviteLink: inv.inviteLink
      });
      acts.appendChild(buildBtn(ui.copiedKey === pk ? '已复制' : 'AGY 指令', {
        variant: 'primary', size: 'sm', icon: ui.copiedKey === pk ? 'check' : 'copy',
        onClick: () => copyWithFeedback(invPrompt, pk)
      }));
      acts.appendChild(buildBtn(ui.copiedKey === tk ? '已复制' : '口令', {
        size: 'sm', icon: ui.copiedKey === tk ? 'check' : 'copy',
        onClick: () => copyWithFeedback(inv.inviteToken, tk)
      }));
      acts.appendChild(buildBtn(ui.copiedKey === lk ? '已复制' : '链接', {
        size: 'sm', icon: ui.copiedKey === lk ? 'check' : 'link',
        onClick: () => copyWithFeedback(inv.inviteLink, lk)
      }));
      acts.appendChild(buildBtn(ui.busyAction === rk ? '作废中…' : '作废', {
        variant: 'danger', size: 'sm', loading: ui.busyAction === rk,
        onClick: async () => {
          try {
            ui.busyAction = rk; render();
            await transport.call('revoke_invite', { inviteId: inv.id });
            if (ui.lastInvite?.id === inv.id) ui.lastInvite = null;
            await refreshAll(); showToast(`已作废 ${inv.code}`);
          } catch (err) { showError(err.message); }
          finally { ui.busyAction = ''; render(); }
        }
      }));
      r.appendChild(acts); invCard.appendChild(r);
    }
    container.appendChild(invCard);

    const teamSettings = ui.board?.team?.settings || { membersCanSeeAll: true, webShareEnabled: true };
    const shareToken = ui.board?.team?.shareToken || state.shareToken;
    const shareUrl = (state.serverUrl && state.teamId && shareToken)
      ? `${state.serverUrl.replace(/\/+$/, '')}/s/${state.teamId}/${shareToken}`
      : '';

    const pCard = el('section', 'nc-card');
    const pHead = el('div', 'nc-card-head'); pHead.appendChild(el('h2', 'nc-card-title', '可见性与手机只读看板'));
    pCard.appendChild(pHead);

    const rVis = el('div', 'nc-row');
    const iVis = el('div', 'nc-row-info');
    iVis.appendChild(el('div', 'nc-row-title', '组员可互看全队消耗归因'));
    iVis.appendChild(el('div', 'nc-row-desc', '开启后全队成员均可查看每个人的消耗占比与热力图；关闭后仅队长可见全员。'));
    rVis.appendChild(iVis);
    rVis.appendChild(buildSwitch(teamSettings.membersCanSeeAll !== false, async val => {
      try {
        ui.syncing = true; render();
        await transport.call('update_team_settings', { membersCanSeeAll: val });
        await refreshAll(); showToast('已更新队伍可见性');
      } catch (err) { showError(err.message); }
    }, '组员可互看全队消耗归因'));
    pCard.appendChild(rVis);

    const rWeb = el('div', 'nc-row');
    const iWeb = el('div', 'nc-row-info');
    iWeb.appendChild(el('div', 'nc-row-title', '手机只读网页看板'));
    iWeb.appendChild(el('div', 'nc-row-desc', '生成一个无需装插件即可在手机浏览器随时查看的只读链接。'));
    rWeb.appendChild(iWeb);
    rWeb.appendChild(buildSwitch(teamSettings.webShareEnabled !== false, async val => {
      try {
        ui.syncing = true; render();
        await transport.call('update_team_settings', { webShareEnabled: val });
        await refreshAll(); showToast(val ? '已开启手机网页看板' : '已关闭手机网页看板');
      } catch (err) { showError(err.message); }
    }, '手机只读网页看板'));
    pCard.appendChild(rWeb);

    if (shareUrl && teamSettings.webShareEnabled !== false) {
      const sb = el('div', 'nc-card-body');
      const bar = el('div', 'nc-code-bar');
      bar.appendChild(el('span', 'nc-code-text', shareUrl));
      const a = el('div', 'nc-actions');
      a.appendChild(buildBtn(ui.copiedKey === 'share' ? '已复制' : '复制', {
        variant: 'primary', size: 'sm', icon: ui.copiedKey === 'share' ? 'check' : 'copy',
        onClick: () => copyWithFeedback(shareUrl, 'share')
      }));
      a.appendChild(buildBtn('打开', { size: 'sm', icon: 'external', onClick: () => transport.openExternal(shareUrl) }));
      a.appendChild(buildBtn(ui.busyAction === 'rotate' ? '重置中…' : '重置', {
        size: 'sm', loading: ui.busyAction === 'rotate',
        onClick: async () => {
          try {
            ui.busyAction = 'rotate'; render();
            await transport.call('update_team_settings', { rotateShareToken: true });
            await refreshAll(); showToast('分享链接已重置');
          } catch (err) { showError(err.message); }
          finally { ui.busyAction = ''; render(); }
        }
      }));
      bar.appendChild(a); sb.appendChild(bar); pCard.appendChild(sb);
    }
    container.appendChild(pCard);

    const members = ui.board?.members || [];
    const mCard = el('section', 'nc-card');
    const mHead = el('div', 'nc-card-head'); mHead.appendChild(el('h2', 'nc-card-title', `成员管理 (${members.length})`));
    mCard.appendChild(mHead);

    for (const m of members) {
      const r = el('div', 'nc-row');
      const left = el('div', 'nc-member-ident');
      left.appendChild(buildAvatar(m.nickname));
      const info = el('div', 'nc-row-info');
      info.appendChild(el('div', 'nc-row-title', `${m.nickname || '未命名'}${m.role === 'captain' ? '（队长）' : ''}`));
      info.appendChild(el('div', 'nc-row-desc', `最后同步：${fmtAgo(m.usage?.updatedAtMs)}${m.deviceLabel ? ` · ${m.deviceLabel}` : ''}`));
      left.appendChild(info); r.appendChild(left);

      if (m.role !== 'captain') {
        const key = `kick:${m.id}`;
        if (ui.confirmKey === key) {
          const g = el('div', 'nc-actions');
          g.appendChild(buildBtn('取消', { size: 'sm', onClick: () => { ui.confirmKey = ''; render(); } }));
          g.appendChild(buildBtn(ui.busyAction === key ? '移出中…' : '确认移出', {
            variant: 'danger', size: 'sm', loading: ui.busyAction === key,
            onClick: async () => {
              try {
                ui.busyAction = key; render();
                await transport.call('kick_member', { memberId: m.id });
                ui.confirmKey = ''; await refreshAll(); showToast(`已移出 ${m.nickname}`);
              } catch (err) { showError(err.message); }
              finally { ui.busyAction = ''; render(); }
            }
          }));
          r.appendChild(g);
        } else {
          r.appendChild(buildBtn('移出', { size: 'sm', onClick: () => { ui.confirmKey = key; render(); } }));
        }
      }
      mCard.appendChild(r);
    }

    const dRow = el('div', 'nc-row');
    const di = el('div', 'nc-row-info');
    di.appendChild(el('div', 'nc-row-title', '解散家庭组'));
    di.appendChild(el('div', 'nc-row-desc', '永久删除该家庭组及云端所有成员快照。'));
    dRow.appendChild(di);
    if (ui.confirmKey === 'dissolve') {
      const g = el('div', 'nc-actions');
      g.appendChild(buildBtn('取消', { size: 'sm', onClick: () => { ui.confirmKey = ''; render(); } }));
      g.appendChild(buildBtn(ui.busyAction === 'dissolve' ? '解散中…' : '确认解散', {
        variant: 'danger', size: 'sm', loading: ui.busyAction === 'dissolve',
        onClick: async () => {
          try {
            ui.busyAction = 'dissolve'; render();
            await transport.call('dissolve_team');
            ui.board = null; ui.invites = []; ui.lastInvite = null; ui.confirmKey = '';
            await refreshAll(); showToast('家庭组已解散');
          } catch (err) { showError(err.message); }
          finally { ui.busyAction = ''; render(); }
        }
      }));
      dRow.appendChild(g);
    } else {
      dRow.appendChild(buildBtn('解散家庭组', { variant: 'danger', size: 'sm', onClick: () => { ui.confirmKey = 'dissolve'; render(); } }));
    }
    mCard.appendChild(dRow); container.appendChild(mCard);
  }

  function renderSettingsTab(container) {
    const state = ui.boot.state;
    const draft = {
      nickname: state.nickname || '',
      deviceLabel: state.deviceLabel || '',
      privacy: { ...(state.privacy || {}) },
      sync: { ...(state.sync || {}) }
    };

    const card = el('section', 'nc-card');
    const h = el('div', 'nc-card-head'); h.appendChild(el('h2', 'nc-card-title', '个人资料、隐私与同步设置'));
    card.appendChild(h);

    const body = el('div', 'nc-card-body');
    const g2 = el('div', 'nc-grid-2');
    const f1 = el('div', 'nc-field'); f1.appendChild(el('label', 'nc-label', '显示昵称'));
    const nIn = el('input', 'nc-input'); nIn.value = draft.nickname; nIn.addEventListener('input', () => { draft.nickname = nIn.value; });
    f1.appendChild(nIn);
    const f2 = el('div', 'nc-field'); f2.appendChild(el('label', 'nc-label', '设备名称'));
    const dIn = el('input', 'nc-input'); dIn.value = draft.deviceLabel; dIn.addEventListener('input', () => { draft.deviceLabel = dIn.value; });
    f2.appendChild(dIn);
    g2.appendChild(f1); g2.appendChild(f2); body.appendChild(g2);

    const fInt = el('div', 'nc-field'); fInt.appendChild(el('label', 'nc-label', '后台检测周期（仅数据变化时写入云端）'));
    const sel = el('select', 'nc-select');
    for (const [v, l] of [['60', '每 1 分钟'], ['120', '每 2 分钟（推荐）'], ['300', '每 5 分钟'], ['900', '每 15 分钟']]) {
      const o = el('option', '', l); o.value = v; if (String(draft.sync.intervalSeconds || 120) === v) o.selected = true;
      sel.appendChild(o);
    }
    sel.addEventListener('change', () => { draft.sync.intervalSeconds = Number(sel.value); });
    fInt.appendChild(sel); body.appendChild(fInt); card.appendChild(body);

    for (const [t, d, chk, fn] of [
      ['启用后台自动同步', 'MCP 常驻进程静默检测变化并上报。', draft.sync.autoSync !== false, v => { draft.sync.autoSync = v; }],
      ['共享模型使用明细', '在成员详情与环形图中共享具体模型分布。', draft.privacy.shareModels !== false, v => { draft.privacy.shareModels = v; }],
      ['共享估算参考费用', '按标准 API 费率折算估算费用并用于共享池归因权重。', draft.privacy.shareCost !== false, v => { draft.privacy.shareCost = v; }],
      ['显示脱敏邮箱', '在成员信息中附带显示如 ab***@gmail.com。', draft.privacy.shareMaskedEmail === true, v => { draft.privacy.shareMaskedEmail = v; }],
      ['仅统计当前激活账号', '本机切换过多个账号时，只统计当前登录账号。', draft.privacy.onlyActiveAccount === true, v => { draft.privacy.onlyActiveAccount = v; }]
    ]) {
      const r = el('div', 'nc-row');
      const info = el('div', 'nc-row-info');
      info.appendChild(el('div', 'nc-row-title', t));
      info.appendChild(el('div', 'nc-row-desc', d));
      r.appendChild(info); r.appendChild(buildSwitch(chk, fn, t));
      card.appendChild(r);
    }

    const saveRow = el('div', 'nc-row');
    saveRow.appendChild(el('span', 'nc-muted mono', state.serverUrl || '未配置节点'));
    saveRow.appendChild(buildBtn(ui.busyAction === 'save' ? '保存并同步中…' : '保存更改', {
      variant: 'primary', loading: ui.busyAction === 'save',
      onClick: async () => {
        try {
          ui.busyAction = 'save'; render();
          await transport.call('save_settings', {
            nickname: draft.nickname.trim(),
            deviceLabel: draft.deviceLabel.trim(),
            privacy: draft.privacy,
            sync: draft.sync
          });
          await refreshAll({ forcePush: true });
          showToast('设置已保存并同步');
        } catch (err) { showError(err.message); }
        finally { ui.busyAction = ''; render(); }
      }
    }));
    card.appendChild(saveRow); container.appendChild(card);

    const sec = el('div', 'nc-time-meta');
    sec.appendChild(createIcon('shield', { size: 13 }));
    sec.appendChild(el('span', '', `仅只读 agy-powertools 统计缓存（已索引 ${fmtInt(ui.boot?.local?.meta?.eventCount || 0)} 条请求），绝不读取系统钥匙串、Refresh Token 或聊天正文。`));
    container.appendChild(sec);
  }

  function render() {
    root.replaceChildren();
    if (ui.syncing || ui.busyAction || ui.loadingInitial) {
      root.appendChild(el('div', 'nc-progress-bar'));
    }

    const state = ui.boot?.state || {};
    const joined = Boolean(state.hasMembership);
    const page = el('main', `nc-page ${ui.syncing && ui.board ? 'nc-refreshing' : ''}`.trim());
    page.appendChild(renderHeader(state, joined));

    if (ui.errorText) page.appendChild(el('div', 'nc-error', ui.errorText));

    if (ui.loadingInitial) {
      page.appendChild(buildSkeletonScreen());
    } else if (!joined) {
      page.appendChild(renderWelcome());
    } else if (ui.tab === 'manage') {
      renderManageTab(page);
    } else if (ui.tab === 'settings') {
      renderSettingsTab(page);
    } else {
      renderOverview(page);
    }

    root.appendChild(page);

    if (ui.toastText) {
      const toast = el('div', 'nc-toast');
      toast.appendChild(createIcon('check', { size: 13 }));
      toast.appendChild(el('span', '', ui.toastText));
      root.appendChild(toast);
    }
  }

  let receivedInitial = false;
  transport.onInitial(data => {
    receivedInitial = true;
    applyBootstrap(data);
    render();
  });

  const existing = transport.getInitial();
  if (existing) {
    receivedInitial = true;
    applyBootstrap(existing);
    render();
  } else {
    render();
    // In MCP App mode, give host ontoolresult a brief 180ms window to avoid duplicate fetch/flash
    setTimeout(() => {
      if (!receivedInitial) void refreshAll();
    }, transport.mode === 'mcp' ? 180 : 0);
  }

  setInterval(() => {
    if (!document.hidden && ui.boot?.state?.hasMembership && !ui.syncing) {
      void refreshAll();
    }
  }, 60_000);
}

void bootApp();
