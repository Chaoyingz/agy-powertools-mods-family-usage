function escapeJsonForScript(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

const THEME_CSS = `
:root {
  --bg-canvas: #ffffff;
  --bg-card: #ffffff;
  --bg-subtle: #f3f4f6;
  --bg-hover: #f8fafc;
  --border: #e8eaee;
  --border-strong: #d5dae2;
  --ink-primary: #111827;
  --ink-secondary: #5f6672;
  --ink-tertiary: #9aa1ae;
  --primary: #3b71e8;
  --primary-soft: #eef3ff;
  --success: #22c55e;
  --success-text: #15803d;
  --warning: #f59e0b;
  --warning-text: #b45309;
  --danger: #ef4444;
  --danger-text: #dc2626;
  --hm-0: #eef0f3;
  --hm-1: #cde0fe;
  --hm-2: #8fb8fb;
  --hm-3: #5b93f5;
  --hm-4: #3b71e8;
  --chart-1: #4176e8;
  --chart-2: #d97757;
  --chart-3: #10b981;
  --chart-4: #8b5cf6;
  --chart-5: #f59e0b;
  --chart-6: #64748b;
  --shadow-card: 0 1px 2px rgba(16, 24, 40, 0.025);
  --font-ui: -apple-system, BlinkMacSystemFont, "Inter", "SF Pro Display", "SF Pro Text", "PingFang SC", "Microsoft YaHei", sans-serif;
  --font-mono: "JetBrains Mono", "SF Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg-canvas: #111214;
    --bg-card: #17191d;
    --bg-subtle: #22252c;
    --bg-hover: rgba(255, 255, 255, 0.035);
    --border: rgba(255, 255, 255, 0.085);
    --border-strong: rgba(255, 255, 255, 0.16);
    --ink-primary: #f3f4f6;
    --ink-secondary: #9ca3af;
    --ink-tertiary: #6b7280;
    --primary: #5b8def;
    --primary-soft: rgba(91, 141, 239, 0.14);
    --success: #34d399;
    --success-text: #34d399;
    --warning: #fbbf24;
    --warning-text: #fbbf24;
    --danger: #f87171;
    --danger-text: #f87171;
    --hm-0: #22252c;
    --hm-1: rgba(91, 141, 239, 0.24);
    --hm-2: rgba(91, 141, 239, 0.46);
    --hm-3: rgba(91, 141, 239, 0.72);
    --hm-4: #5b8def;
    --chart-1: #5b8def;
    --chart-2: #e08666;
    --chart-3: #34d399;
    --chart-4: #a78bfa;
    --chart-5: #fbbf24;
    --chart-6: #94a3b8;
    --shadow-card: none;
  }
}
*, *::before, *::after { box-sizing: border-box; }
html, body {
  margin: 0; min-height: 100%;
  background: var(--bg-canvas); color: var(--ink-primary);
  font-family: var(--font-ui); font-size: 13.5px; line-height: 1.45;
  -webkit-font-smoothing: antialiased;
}
.num { font-variant-numeric: tabular-nums; }
.mono { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
`;

export function renderLandingHtml({ origin = '', requiresAdminSecret = false } = {}) {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Agy Family Usage · 同步节点</title>
  <style>
    ${THEME_CSS}
    body { display: flex; align-items: center; justify-content: center; padding: 24px; min-height: 100vh; }
    .card {
      width: 100%; max-width: 500px; background: var(--bg-card);
      border: 1px solid var(--border); border-radius: 14px; padding: 26px;
      box-shadow: var(--shadow-card); display: flex; flex-direction: column; gap: 16px;
    }
    .badge { display: inline-flex; align-items: center; gap: 7px; font-size: 12px; color: var(--ink-secondary); }
    .dot { width: 6px; height: 6px; border-radius: 999px; background: var(--success); }
    h1 { margin: 0; font-size: 20px; font-weight: 600; letter-spacing: -0.02em; }
    p { margin: 0; color: var(--ink-secondary); font-size: 13px; }
    .bar {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 9px 12px; border-radius: 8px; border: 1px solid var(--border);
      background: var(--bg-subtle); font-family: var(--font-mono); font-size: 12px;
    }
    .bar span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .btn {
      border: none; border-radius: 7px; padding: 6px 12px; font-size: 12px; font-weight: 500;
      background: var(--primary); color: #fff; cursor: pointer; flex-shrink: 0;
    }
    ol { margin: 0; padding-left: 18px; color: var(--ink-secondary); font-size: 12.5px; display: flex; flex-direction: column; gap: 6px; }
    strong { color: var(--ink-primary); font-weight: 500; }
  </style>
</head>
<body>
  <main class="card">
    <span class="badge"><span class="dot"></span>节点在线 · v1.4.0</span>
    <h1>Agy Family Usage 同步节点</h1>
    <p>自托管家庭组共享配额与消耗归因服务。仅同步脱敏汇总数据，不接收任何账号凭据或对话正文。</p>
    <div class="bar"><span id="origin-text"></span><button type="button" class="btn" id="copy-btn">复制地址</button></div>
    <ol>
      <li>在 Antigravity 左侧导航栏点击 <strong>家庭组用量</strong> 打开全屏页面。</li>
      <li>由队长填入上方节点地址创建家庭组${requiresAdminSecret ? '（已启用 ADMIN_SECRET 建队口令）' : ''}。</li>
      <li>生成一键邀请口令发给组员，粘贴即可加入互看共享池消耗归因。</li>
    </ol>
  </main>
  <script>
    (() => {
      const text = ${escapeJsonForScript({ origin })}.origin || location.origin;
      document.getElementById('origin-text').textContent = text;
      const btn = document.getElementById('copy-btn');
      btn.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(text); btn.textContent = '已复制'; setTimeout(() => { btn.textContent = '复制地址'; }, 1800); } catch {}
      });
    })();
  </script>
</body>
</html>`;
}

export function renderJoinInviteHtml({ inviteToken = '' } = {}) {
  const repoUrl = 'https://github.com/Chaoyingz/agy-powertools-mods-family-usage';
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>加入家庭组 · Agy Family Usage</title>
  <style>
    ${THEME_CSS}
    body { display: flex; align-items: center; justify-content: center; padding: 24px; min-height: 100vh; }
    .card {
      width: 100%; max-width: 520px; background: var(--bg-card);
      border: 1px solid var(--border); border-radius: 14px; padding: 26px;
      box-shadow: var(--shadow-card); display: flex; flex-direction: column; gap: 14px;
    }
    h1 { margin: 0; font-size: 19px; font-weight: 600; letter-spacing: -0.02em; }
    p { margin: 0; color: var(--ink-secondary); font-size: 13px; }
    .prompt-box {
      margin: 0; padding: 12px; border-radius: 8px; border: 1px solid var(--border);
      background: var(--bg-subtle); font-family: var(--font-mono); font-size: 11.5px;
      line-height: 1.55; white-space: pre-wrap; word-break: break-all;
      max-height: 210px; overflow: auto; color: var(--ink-secondary);
    }
    .btns { display: flex; gap: 8px; }
    .btn {
      flex: 1; height: 38px; border: none; border-radius: 8px;
      background: var(--primary); color: #fff; font-size: 13px; font-weight: 500; cursor: pointer;
    }
    .btn.secondary {
      flex: 0 0 auto; padding: 0 14px;
      background: var(--bg-card); color: var(--ink-primary); border: 1px solid var(--border);
    }
    .btn:disabled { opacity: 0.45; cursor: not-allowed; }
    ol { margin: 0; padding-left: 18px; color: var(--ink-secondary); font-size: 12.5px; display: flex; flex-direction: column; gap: 5px; }
    strong { color: var(--ink-primary); font-weight: 500; }
  </style>
</head>
<body>
  <main class="card">
    <h1>加入家庭组用量看板</h1>
    <p>复制下方 AI 安装指令，直接粘贴到 Antigravity 对话框发送，AI 会自动安装插件并帮你加入家庭组。</p>
    <pre class="prompt-box" id="prompt-box"></pre>
    <div class="btns">
      <button type="button" class="btn" id="copy-prompt-btn">复制 AGY 一键安装入队指令</button>
      <button type="button" class="btn secondary" id="copy-token-btn">仅复制口令</button>
    </div>
    <ol>
      <li>首次使用直接点击上方主按钮，把文本粘贴进 <strong>Antigravity 输入框</strong> 发送即可。</li>
      <li>已装好插件的成员也可点「仅复制口令」，到左侧栏 <strong>家庭组用量</strong> 粘贴入队。</li>
    </ol>
  </main>
  <script>
    (() => {
      const cfg = ${escapeJsonForScript({ inviteToken, repoUrl })};
      const raw = cfg.inviteToken || new URLSearchParams(location.search).get('invite') || '';
      const box = document.getElementById('prompt-box');
      const promptBtn = document.getElementById('copy-prompt-btn');
      const tokenBtn = document.getElementById('copy-token-btn');
      if (!raw) {
        box.textContent = '链接中未包含有效邀请口令';
        promptBtn.disabled = true;
        tokenBtn.disabled = true;
        return;
      }
      const prompt = [
        '帮我安装 Antigravity「家庭组用量」插件并加入家庭组：',
        '',
        '1. 拉取或更新仓库（仓库已内置打包产物，无需 npm install）：',
        '   - macOS / Linux：~/.gemini/antigravity/scratch/agy-powertools-mods-family-usage',
        '   - Windows：%USERPROFILE%\\\\.gemini\\\\antigravity\\\\scratch\\\\agy-powertools-mods-family-usage',
        '   - 目录不存在则运行：git clone ' + cfg.repoUrl + '.git <上述目录>',
        '   - 目录已存在则运行：git -C <上述目录> pull --ff-only',
        '2. 执行安装脚本：node <上述目录>/scripts/install.mjs',
        '3. 执行入队脚本并同步一次本地用量（可加 --nickname 昵称）：',
        '   node <上述目录>/scripts/join.mjs --token "' + raw + '"',
        '4. 完成后刷新 MCP 服务 agy-powertools-mods-family-usage_ui，并告诉我打开 Antigravity 左侧栏「家庭组用量」。'
      ].join('\\n');
      box.textContent = prompt;
      promptBtn.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(prompt); promptBtn.textContent = '已复制！直接粘贴到 Antigravity 发送'; setTimeout(() => { promptBtn.textContent = '复制 AGY 一键安装入队指令'; }, 2400); } catch {}
      });
      tokenBtn.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(raw); tokenBtn.textContent = '已复制口令'; setTimeout(() => { tokenBtn.textContent = '仅复制口令'; }, 2000); } catch {}
      });
    })();
  </script>
</body>
</html>`;
}

export function renderSharedDashboardHtml({ teamId = '', shareToken = '' } = {}) {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>家庭组用量 · Agy Family Usage</title>
  <style>
    ${THEME_CSS}
    .progress { position: fixed; top: 0; left: 0; right: 0; height: 2px; z-index: 50; overflow: hidden; pointer-events: none; }
    .progress::after { content: ""; display: block; width: 36%; height: 100%; background: var(--primary); animation: slide 1.1s infinite ease-in-out; }
    .page { max-width: 904px; margin: 0 auto; padding: 18px 20px 44px; display: flex; flex-direction: column; gap: 14px; }
    .header { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    .brand { display: flex; align-items: center; gap: 10px; }
    .brand-icon { width: 28px; height: 28px; border-radius: 8px; background: var(--primary-soft); color: var(--primary); display: grid; place-items: center; font-weight: 700; font-size: 13px; }
    .title { margin: 0; font-size: 18px; font-weight: 600; letter-spacing: -0.02em; }
    .filter-bar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
    .f-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .pill-sel {
      appearance: none; -webkit-appearance: none; height: 31px; padding: 0 28px 0 12px;
      border-radius: 999px; border: 1px solid var(--border);
      background: var(--bg-card) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%236b7280' stroke-width='2'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E") no-repeat right 10px center;
      color: var(--ink-primary); font-family: inherit; font-size: 12.5px; font-weight: 500; cursor: pointer;
    }
    .btn { height: 31px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--border); background: var(--bg-card); color: var(--ink-primary); font-family: inherit; font-size: 12.5px; cursor: pointer; }
    .meta { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--ink-secondary); }
    .dot { width: 6px; height: 6px; border-radius: 999px; background: var(--success); }
    .dot.idle { background: var(--ink-tertiary); }
    .card { border: 1px solid var(--border); border-radius: 14px; background: var(--bg-card); box-shadow: var(--shadow-card); overflow: hidden; }
    .card-head { padding: 13px 16px 9px; display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
    .card-title { margin: 0; font-size: 13.5px; font-weight: 600; }
    .pool-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border-top: 1px solid var(--border); }
    .pool-cell { padding: 14px 16px; display: flex; flex-direction: column; gap: 8px; }
    .pool-cell:nth-child(even) { border-left: 1px solid var(--border); }
    .pool-cell:nth-child(n+3) { border-top: 1px solid var(--border); }
    .pool-top { display: flex; justify-content: space-between; gap: 8px; font-size: 12.5px; }
    .attr-track { height: 7px; border-radius: 999px; background: var(--bg-subtle); display: flex; gap: 2px; overflow: hidden; }
    .attr-seg { height: 100%; border-radius: 999px; min-width: 3px; }
    .pool-leg { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 11.5px; color: var(--ink-secondary); }
    .kpi-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
    .kpi { border: 1px solid var(--border); border-radius: 14px; background: var(--bg-card); box-shadow: var(--shadow-card); padding: 14px 16px 10px; display: flex; flex-direction: column; gap: 5px; }
    .kpi-l { font-size: 12.5px; color: var(--ink-secondary); font-weight: 500; }
    .kpi-v { font-size: 25px; font-weight: 700; letter-spacing: -0.03em; line-height: 1.15; }
    .kpi-s { font-size: 11.5px; color: var(--ink-secondary); min-height: 30px; display: flex; flex-direction: column; gap: 2px; }
    .spark { width: 100%; height: 34px; display: block; margin-top: 2px; }
    .sw { display: inline-flex; gap: 2px; padding: 2px; border-radius: 999px; border: 1px solid var(--border); background: var(--bg-subtle); }
    .sw button { border: none; background: transparent; color: var(--ink-secondary); height: 23px; padding: 0 10px; border-radius: 999px; font-size: 11.5px; font-weight: 500; cursor: pointer; }
    .sw button.active { background: var(--bg-card); color: var(--ink-primary); font-weight: 600; }
    .m-row { border-top: 1px solid var(--border); padding: 12px 16px; display: grid; grid-template-columns: minmax(150px, 1.2fr) minmax(180px, 1.5fr) auto; align-items: center; gap: 14px; }
    .ident { display: flex; align-items: center; gap: 9px; min-width: 0; }
    .avatar { width: 28px; height: 28px; border-radius: 999px; font-size: 11.5px; font-weight: 600; display: grid; place-items: center; flex-shrink: 0; }
    .nw { min-width: 0; }
    .m-name { font-size: 13.5px; font-weight: 600; }
    .m-meta { font-size: 11.5px; color: var(--ink-tertiary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .track { height: 5px; border-radius: 999px; background: var(--bg-subtle); overflow: hidden; }
    .fill { height: 100%; border-radius: 999px; }
    .hm-wrap { padding: 2px 16px 14px; display: flex; flex-direction: column; gap: 6px; }
    .hm-grid { display: grid; grid-template-columns: repeat(48, minmax(0, 1fr)); gap: 3px; }
    .hm-cell { aspect-ratio: 1; border-radius: 3px; background: var(--hm-0); }
    .hm-cell.lv-1 { background: var(--hm-1); } .hm-cell.lv-2 { background: var(--hm-2); }
    .hm-cell.lv-3 { background: var(--hm-3); } .hm-cell.lv-4 { background: var(--hm-4); }
    .grid2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .donut-body { padding: 6px 16px 18px; display: grid; grid-template-columns: 136px minmax(0, 1fr); align-items: center; gap: 16px; }
    .donut-wrap { position: relative; width: 136px; height: 136px; display: grid; place-items: center; }
    .donut-center { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
    .d-leg { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
    .d-row { display: grid; grid-template-columns: minmax(0, 1fr) auto 40px; align-items: center; gap: 8px; font-size: 12px; }
    .d-name { display: flex; align-items: center; gap: 6px; min-width: 0; font-weight: 500; }
    .d-name span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .dot-sm { width: 6px; height: 6px; border-radius: 999px; flex-shrink: 0; }
    .skel { display: block; border-radius: 6px; background: linear-gradient(90deg, var(--bg-subtle) 25%, rgba(128,128,128,0.14) 50%, var(--bg-subtle) 75%); background-size: 200% 100%; animation: shimmer 1.5s infinite; }
    @keyframes slide { 0% { transform: translateX(-110%); } 100% { transform: translateX(360%); } }
    @keyframes shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
    @media (max-width: 760px) {
      .page { padding: 14px 12px 36px; }
      .pool-grid, .kpi-grid, .grid2 { grid-template-columns: minmax(0, 1fr); }
      .pool-cell:nth-child(even) { border-left: none; border-top: 1px solid var(--border); }
      .m-row { grid-template-columns: minmax(0, 1fr); gap: 8px; }
      .donut-body { grid-template-columns: minmax(0, 1fr); justify-items: center; }
      .d-leg { width: 100%; }
      .hm-grid { gap: 1.5px; }
    }
  </style>
</head>
<body>
  <div id="prog" class="progress"></div>
  <main class="page">
    <header class="header">
      <div class="brand">
        <span class="brand-icon">F</span>
        <h1 class="title" id="team-title">家庭组用量</h1>
      </div>
      <button type="button" class="btn" id="refresh-btn">刷新</button>
    </header>
    <div id="content" style="display:flex;flex-direction:column;gap:14px;"></div>
  </main>
  <script>
    (() => {
      const cfg = ${escapeJsonForScript({ teamId, shareToken })};
      const SVG_NS = 'http://www.w3.org/2000/svg';
      const COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-6)'];
      const TINTS = [{ bg:'rgba(65,118,232,0.13)', fg:'#3b71e8' }, { bg:'rgba(217,119,87,0.14)', fg:'#d97757' }, { bg:'rgba(16,185,129,0.13)', fg:'#10b981' }, { bg:'rgba(139,92,246,0.14)', fg:'#8b5cf6' }];
      let win = 'weeklyQuota', memFilter = 'all', hmMetric = 'tokens', donutMode = 'model', board = null, seq = 0;

      function el(t, c, txt) { const n = document.createElement(t); if (c) n.className = c; if (txt != null) n.textContent = String(txt); return n; }
      function svgEl(t, a) { const n = document.createElementNS(SVG_NS, t); for (const [k,v] of Object.entries(a)) n.setAttribute(k, String(v)); return n; }
      function fmtTok(n) { const v = Number(n)||0; if (v>=1e9) return (v/1e9).toFixed(2)+'B'; if (v>=1e6) return (v/1e6).toFixed(2)+'M'; if (v>=1e3) return (v/1e3).toFixed(2)+'K'; return String(Math.round(v)); }
      function fmtUsd(v) { if (v==null || !Number.isFinite(Number(v))) return '—'; const n = Number(v); return (n>0 && n<0.01) ? '<$0.01' : ('$'+n.toFixed(2)); }
      function fmtAgo(ts) { if (!ts) return '尚未上报'; const d = Math.max(0, Date.now()-ts); if (d<60000) return '刚刚'; if (d<3600000) return Math.floor(d/60000)+'分钟前'; if (d<86400000) return Math.floor(d/3600000)+'小时前'; return Math.floor(d/86400000)+'天前'; }
      function slug(raw) { return String(raw||'').toLowerCase().replace(/\\([^)]*\\)/g,'').trim().replace(/\\s+/g,'-') || 'unknown'; }
      function avTint(s) { let h=0; for (let i=0;i<s.length;i++) h=((h<<5)-h+s.charCodeAt(i))|0; return TINTS[Math.abs(h)%TINTS.length]; }
      function getWin(m, k) { const w = m?.usage?.windows; if (!w) return null; return w[k] || (k==='weeklyQuota' ? (w.week||w.today) : w.today) || null; }

      function spark(vals) {
        const pts = (vals && vals.length >= 2) ? vals : [0,0,0,0];
        const w = 240, h = 34, max = Math.max(...pts, 1), zero = pts.every(v => v === 0);
        const gid = 'g' + (++seq);
        const svg = svgEl('svg', { viewBox: '0 0 240 34', class: 'spark', preserveAspectRatio: 'none' });
        const defs = svgEl('defs');
        const gr = svgEl('linearGradient', { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 });
        gr.appendChild(svgEl('stop', { offset: '0%', 'stop-color': 'var(--primary)', 'stop-opacity': zero ? '0' : '0.14' }));
        gr.appendChild(svgEl('stop', { offset: '100%', 'stop-color': 'var(--primary)', 'stop-opacity': '0' }));
        defs.appendChild(gr); svg.appendChild(defs);
        const coords = pts.map((v, i) => [(i/(pts.length-1))*w, zero ? h-2 : (h-4-(v/max)*(h-8))]);
        const d = coords.map(([x,y], i) => (i===0?'M':'L')+x.toFixed(1)+' '+y.toFixed(1)).join(' ');
        svg.appendChild(svgEl('path', { d: d+' L240 34 L0 34 Z', fill: 'url(#'+gid+')' }));
        svg.appendChild(svgEl('path', { d, fill: 'none', stroke: zero ? 'var(--border)' : 'var(--primary)', 'stroke-width': '1.45', 'stroke-linecap': 'round' }));
        return svg;
      }

      function donut(title, centerVal, centerLbl, items) {
        const c = el('section', 'card');
        const h = el('div', 'card-head'); h.appendChild(el('h2', 'card-title', title));
        if (memFilter === 'all') {
          const sw = el('div', 'sw');
          for (const [k, l] of [['member','按成员'],['model','按模型']]) {
            const b = el('button', donutMode===k ? 'active' : '', l); b.type = 'button';
            b.addEventListener('click', () => { donutMode = k; render(); }); sw.appendChild(b);
          }
          h.appendChild(sw);
        }
        c.appendChild(h);
        const b = el('div', 'donut-body');
        const clean = items.filter(x => x.val > 0);
        const tot = clean.reduce((s, x) => s + x.val, 0);
        const r = 53, circ = 2 * Math.PI * r;
        const svg = svgEl('svg', { viewBox: '0 0 136 136', width: 136, height: 136 });
        svg.appendChild(svgEl('circle', { cx: 68, cy: 68, r, fill: 'none', stroke: 'var(--bg-subtle)', 'stroke-width': 10 }));
        let off = 0;
        for (const it of clean.slice(0, 6)) {
          const frac = it.val / tot; const len = Math.max(2, frac * circ - (clean.length > 1 ? 2 : 0));
          svg.appendChild(svgEl('circle', { cx: 68, cy: 68, r, fill: 'none', stroke: it.color, 'stroke-width': 10, 'stroke-dasharray': len.toFixed(2)+' '+(circ-len).toFixed(2), 'stroke-dashoffset': (-off).toFixed(2), transform: 'rotate(-90 68 68)' }));
          off += frac * circ;
        }
        const dw = el('div', 'donut-wrap'); dw.appendChild(svg);
        const dc = el('div', 'donut-center');
        dc.appendChild(el('div', 'num', centerVal)).style.cssText = 'font-size:15.5px;font-weight:700';
        dc.appendChild(el('div', '', centerLbl)).style.cssText = 'font-size:11px;color:var(--ink-tertiary)';
        dw.appendChild(dc); b.appendChild(dw);
        const leg = el('div', 'd-leg');
        for (const it of clean.slice(0, 5)) {
          const rEl = el('div', 'd-row');
          const nm = el('div', 'd-name'); const d = el('span', 'dot-sm'); d.style.background = it.color;
          nm.appendChild(d); nm.appendChild(el('span', '', it.name));
          rEl.appendChild(nm); rEl.appendChild(el('span', 'num', it.disp));
          rEl.appendChild(el('span', 'num', ((it.val/tot)*100).toFixed(1)+'%')).style.color = 'var(--ink-tertiary)';
          leg.appendChild(rEl);
        }
        if (!clean.length) leg.appendChild(el('div', '', '暂无分布数据')).style.color = 'var(--ink-secondary)';
        b.appendChild(leg); c.appendChild(b); return c;
      }

      function renderSkeleton() {
        const box = document.getElementById('content'); box.replaceChildren();
        const g = el('div', 'kpi-grid');
        for (let i=0;i<3;i++) {
          const c = el('div', 'kpi');
          c.appendChild(el('span', 'skel')).style.cssText = 'width:70px;height:13px';
          c.appendChild(el('span', 'skel')).style.cssText = 'width:110px;height:28px;margin-top:4px';
          c.appendChild(el('span', 'skel')).style.cssText = 'width:100%;height:28px;margin-top:12px';
          g.appendChild(c);
        }
        box.appendChild(g);
      }

      function render() {
        const box = document.getElementById('content'); box.replaceChildren();
        if (!board || !board.team) {
          const c = el('div', 'card'); c.style.padding = '36px'; c.style.textAlign = 'center';
          c.textContent = '无法加载家庭组数据或分享链接已失效'; box.appendChild(c); return;
        }
        const all = board.members || [];
        document.getElementById('team-title').textContent = board.team.name;
        const online = all.filter(m => m.usage?.updatedAtMs && (Date.now()-m.usage.updatedAtMs) < 1800000).length;
        const colorMap = new Map();
        [...all].sort((a,b)=>(getWin(b,win)?.totalTokens||0)-(getWin(a,win)?.totalTokens||0)).forEach((m,i)=>colorMap.set(m.id, COLORS[i%COLORS.length]));

        // Filter bar
        const fBar = el('div', 'filter-bar');
        const fl = el('div', 'f-left');
        const ws = el('select', 'pill-sel');
        for (const [v,l] of [['weeklyQuota','本轮周限额内用量'],['quota5h','本轮 5h 窗口内用量'],['today','今日用量'],['week','近 7 天用量'],['month','近 30 天用量']]) {
          const o = el('option', '', l); o.value = v; if (win===v) o.selected = true; ws.appendChild(o);
        }
        ws.addEventListener('change', () => { win = ws.value; render(); });
        const ms = el('select', 'pill-sel');
        const ao = el('option', '', '全部成员 ('+all.length+'人)'); ao.value = 'all'; if (memFilter==='all') ao.selected = true; ms.appendChild(ao);
        for (const m of all) { const o = el('option', '', m.nickname || '未命名'); o.value = m.id; if (memFilter===m.id) o.selected = true; ms.appendChild(o); }
        ms.addEventListener('change', () => { memFilter = ms.value; render(); });
        fl.appendChild(ws); fl.appendChild(ms); fBar.appendChild(fl);
        const mt = el('span', 'meta'); mt.appendChild(el('span', 'dot'+(online>0?'':' idle'))); mt.appendChild(el('span', '', online+'/'+all.length+' 在线 · 只读看板'));
        fBar.appendChild(mt); box.appendChild(fBar);

        // Shared Pool Hero Card
        const freshest = [...all].filter(m => m.usage?.quotas?.length).sort((a,b)=>(b.usage.quotaObservedAtMs||b.usage.updatedAtMs||0)-(a.usage.quotaObservedAtMs||a.usage.updatedAtMs||0))[0];
        const sharedPools = freshest?.usage?.quotas || [];
        if (sharedPools.length) {
          const pc = el('section', 'card');
          const ph = el('div', 'card-head');
          ph.appendChild(el('h2', 'card-title', '家庭组共享配额池'));
          ph.appendChild(el('span', 'meta', '全队共用额度 · 按成员消耗归因'));
          pc.appendChild(ph);
          const pg = el('div', 'pool-grid');
          for (const pool of sharedPools.slice(0,4)) {
            const rem = Math.max(0, Math.min(100, Number(pool.remainingPercent??100)));
            const used = Math.max(0, Number((100 - rem).toFixed(1)));
            const cell = el('div', 'pool-cell');
            const pt = el('div', 'pool-top');
            pt.appendChild(el('span', '', pool.groupName+' · '+(pool.window==='weekly'?'周限额':'5h 窗口'))).style.fontWeight = '600';
            pt.appendChild(el('span', 'num', '剩余 '+rem.toFixed(1)+'%')).style.fontWeight = '700';
            cell.appendChild(pt);
            const wk = pool.window === '5h' ? 'quota5h' : 'weeklyQuota';
            const wsArr = all.map(m => {
              const w = getWin(m, wk);
              const pb = w?.pools?.[pool.groupKey];
              const wt = pb ? (pb.costUsd > 0 ? pb.costUsd : pb.tokens*1e-6) : (pool.groupKey==='gemini' ? (w?.estimatedCostUsd || (w?.totalTokens||0)*1e-6) : 0);
              return { m, wt, col: colorMap.get(m.id)||COLORS[0] };
            }).filter(x => x.wt > 0).sort((a,b)=>b.wt-a.wt);
            const totW = wsArr.reduce((s,x)=>s+x.wt, 0);
            const tr = el('div', 'attr-track');
            if (used > 0) {
              if (totW > 0) for (const x of wsArr) { const seg = el('div', 'attr-seg'); seg.style.width = Math.max(1.2, used*(x.wt/totW)).toFixed(2)+'%'; seg.style.background = x.col; tr.appendChild(seg); }
              else { const seg = el('div', 'attr-seg'); seg.style.width = used+'%'; seg.style.background = 'var(--primary)'; tr.appendChild(seg); }
            }
            cell.appendChild(tr);
            const lg = el('div', 'pool-leg');
            lg.appendChild(el('span', '', used > 0 && totW > 0 ? wsArr.slice(0,2).map(x=>(x.m.nickname||'未命名')+' '+Math.round((x.wt/totW)*100)+'%').join(' · ') : (used > 0 ? '已用 '+used+'%' : '满额未消耗')));
            if (used > 0) lg.appendChild(el('span', 'num', '已用 '+used.toFixed(1)+'%'));
            cell.appendChild(lg); pg.appendChild(cell);
          }
          pc.appendChild(pg); box.appendChild(pc);
        }

        const list = memFilter === 'all' ? all : all.filter(m => m.id === memFilter);
        const slots = win === 'quota5h' ? 20 : win === 'today' ? 24 : win === 'month' ? 30 : 28;
        let req=0, ok=0, err=0, inT=0, outT=0, caT=0, totT=0, cost=0, hasC=false;
        const sTok=new Array(slots).fill(0), sReq=new Array(slots).fill(0), sCost=new Array(slots).fill(0);
        const hm = Array.from({ length: 336 }, () => [0,0,0]);
        const mMap = new Map();
        for (const m of list) {
          const w = getWin(m, win);
          if (w) {
            const rq = Number(w.requests)||0, er = Number(w.errorRequests)||0;
            req += rq; err += er; ok += w.successRequests !== undefined ? Number(w.successRequests)||0 : Math.max(0, rq-er);
            inT += Number(w.inputTokens)||0; outT += Number(w.outputTokens)||0; caT += Number(w.cacheReadTokens)||0; totT += Number(w.totalTokens)||0;
            if (w.estimatedCostUsd != null) { cost += Number(w.estimatedCostUsd)||0; hasC = true; }
            if (Array.isArray(w.series)) for (let i=0;i<Math.min(slots,w.series.length);i++) { sTok[i]+=w.series[i][0]||0; sReq[i]+=w.series[i][1]||0; sCost[i]+=w.series[i][2]||0; }
            for (const it of w.models || []) {
              const s = slug(it.model); const cur = mMap.get(s) || { name: s, tok: 0, cost: 0 };
              cur.tok += Number(it.totalTokens)||0; cur.cost += Number(it.estimatedCostUsd)||0; mMap.set(s, cur);
            }
          }
          const hObj = m.usage?.heatmap;
          if (Array.isArray(hObj?.entries)) {
            for (const [idx, t, r, c] of hObj.entries) if (idx>=0 && idx<336) { hm[idx][0]+=t||0; hm[idx][1]+=r||0; hm[idx][2]+=c||0; }
          }
        }
        const hit = (inT+caT)>0 ? ((caT/(inT+caT))*100).toFixed(1)+'%' : '—';

        const kg = el('section', 'kpi-grid');
        for (const [l, v, s1, s2, arr] of [
          ['请求次数', req.toLocaleString('en-US'), ok.toLocaleString('en-US')+' 成功'+(err?' · '+err+' 错误':''), list.length+' 位成员统计', sReq],
          ['累计 Token', fmtTok(totT), fmtTok(inT+caT)+' 输入 / '+fmtTok(outT)+' 输出', '缓存命中 '+hit, sTok],
          ['费用', hasC ? fmtUsd(cost) : '未共享', '单次均价 '+(hasC && req>0 ? fmtUsd(cost/req) : '—'), '标准 API 费率折算', sCost]
        ]) {
          const c = el('article', 'kpi');
          c.appendChild(el('div', 'kpi-l', l));
          c.appendChild(el('div', 'kpi-v num', v));
          const sub = el('div', 'kpi-s num'); sub.appendChild(el('div', '', s1)); sub.appendChild(el('div', '', s2));
          c.appendChild(sub); c.appendChild(spark(arr)); kg.appendChild(c);
        }
        box.appendChild(kg);

        // Member Attribution Leaderboard
        const mc = el('section', 'card');
        const mh = el('div', 'card-head'); mh.appendChild(el('h2', 'card-title', '成员消耗贡献榜 ('+list.length+')'));
        mc.appendChild(mh);
        const totTeamW = all.reduce((s,m)=>{ const w=getWin(m,win); return s+(w?.estimatedCostUsd!=null?Number(w.estimatedCostUsd):(Number(w?.totalTokens)||0)*1e-6); }, 0);
        const scored = list.map(m => {
          const w = getWin(m,win);
          const wt = w?.estimatedCostUsd!=null ? Number(w.estimatedCostUsd) : (Number(w?.totalTokens)||0)*1e-6;
          return { m, w, pct: totTeamW>0 ? (wt/totTeamW)*100 : 0 };
        }).sort((a,b)=>b.pct-a.pct);

        for (const { m, w, pct } of scored) {
          const r = el('div', 'm-row');
          const id = el('div', 'ident');
          const pal = avTint(m.nickname||'?');
          const av = el('span', 'avatar', Array.from(String(m.nickname||'?').trim())[0]||'?');
          av.style.background = pal.bg; av.style.color = pal.fg; id.appendChild(av);
          const nw = el('div', 'nw'); nw.appendChild(el('div', 'm-name', m.nickname||'未命名'));
          nw.appendChild(el('div', 'm-meta', [m.deviceLabel, fmtAgo(m.usage?.updatedAtMs)].filter(Boolean).join(' · ')));
          id.appendChild(nw); r.appendChild(id);
          const mid = el('div', '');
          mid.appendChild(el('div', 'num', '占全队消耗 '+pct.toFixed(1)+'%')).style.cssText = 'font-size:11.5px;font-weight:600;margin-bottom:5px';
          const tr = el('div', 'track'); const fl = el('div', 'fill'); fl.style.width = Math.max(pct>0?2:0, pct).toFixed(1)+'%'; fl.style.background = colorMap.get(m.id)||'var(--primary)';
          tr.appendChild(fl); mid.appendChild(tr); r.appendChild(mid);
          const rt = el('div', 'num'); rt.style.textAlign = 'right';
          rt.appendChild(el('div', '', fmtTok(w?.totalTokens||0))).style.fontWeight = '600';
          rt.appendChild(el('div', '', [(w?.requests||0)+'次', w?.estimatedCostUsd!=null?fmtUsd(w.estimatedCostUsd):''].filter(Boolean).join(' · '))).style.cssText = 'font-size:11.5px;color:var(--ink-secondary)';
          r.appendChild(rt); mc.appendChild(r);
        }
        box.appendChild(mc);

        // 7x48 Compact Heatmap
        const hc = el('section', 'card');
        const hh = el('div', 'card-head'); hh.appendChild(el('h2', 'card-title', '用量热力图'));
        const hsw = el('div', 'sw');
        for (const [k,l] of [['tokens','Token'],['requests','请求'],['cost','费用']]) {
          const b = el('button', hmMetric===k?'active':'', l); b.type = 'button';
          b.addEventListener('click', () => { hmMetric = k; render(); }); hsw.appendChild(b);
        }
        hh.appendChild(hsw); hc.appendChild(hh);
        const hw = el('div', 'hm-wrap'); const hg = el('div', 'hm-grid');
        const mi = hmMetric==='requests'?1:hmMetric==='cost'?2:0;
        const mx = Math.max(...hm.map(c=>c[mi]), 0);
        for (const c of hm) {
          const v = c[mi]; const lv = !v||mx<=0 ? 0 : (v/mx<=0.18?1:v/mx<=0.42?2:v/mx<=0.7?3:4);
          hg.appendChild(el('div', 'hm-cell lv-'+lv));
        }
        hw.appendChild(hg); hc.appendChild(hw); box.appendChild(hc);

        // Dual Donuts
        const mode = memFilter !== 'all' ? 'model' : donutMode;
        const modelsArr = Array.from(mMap.values()).sort((a,b)=>b.tok-a.tok);
        const tokItems = mode==='member'
          ? [...list].sort((a,b)=>(getWin(b,win)?.totalTokens||0)-(getWin(a,win)?.totalTokens||0)).map(m=>({ name: m.nickname||'未命名', val: getWin(m,win)?.totalTokens||0, disp: fmtTok(getWin(m,win)?.totalTokens||0), color: colorMap.get(m.id)||COLORS[0] }))
          : modelsArr.map((x,i)=>({ name: x.name, val: x.tok, disp: fmtTok(x.tok), color: COLORS[i%COLORS.length] }));
        const costItems = mode==='member'
          ? [...list].sort((a,b)=>(getWin(b,win)?.estimatedCostUsd||0)-(getWin(a,win)?.estimatedCostUsd||0)).map(m=>({ name: m.nickname||'未命名', val: getWin(m,win)?.estimatedCostUsd||0, disp: fmtUsd(getWin(m,win)?.estimatedCostUsd||0), color: colorMap.get(m.id)||COLORS[0] }))
          : [...modelsArr].sort((a,b)=>b.cost-a.cost).map((x,i)=>({ name: x.name, val: x.cost, disp: fmtUsd(x.cost), color: COLORS[i%COLORS.length] }));
        const dg = el('section', 'grid2');
        dg.appendChild(donut('Token 分布', fmtTok(totT), 'Token', tokItems));
        dg.appendChild(donut('费用分布', hasC ? fmtUsd(cost) : '—', '费用 (USD)', costItems));
        box.appendChild(dg);
      }

      async function load() {
        const prog = document.getElementById('prog');
        prog.hidden = false;
        if (!board) renderSkeleton();
        try {
          const res = await fetch('/api/share/' + encodeURIComponent(cfg.teamId) + '/' + encodeURIComponent(cfg.shareToken));
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || '加载失败');
          board = data;
          if ((board.members || []).length >= 2) donutMode = 'member';
          render();
        } catch { if (!board) render(); }
        finally { prog.hidden = true; }
      }

      document.getElementById('refresh-btn').addEventListener('click', () => void load());
      void load();
      setInterval(() => { if (!document.hidden) void load(); }, 60000);
    })();
  </script>
</body>
</html>`;
}
