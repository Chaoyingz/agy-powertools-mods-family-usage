#!/usr/bin/env node
import { hostname, userInfo } from 'node:os';
import { createFamilyController } from '../lib/controller.mjs';
import { parseInviteInput } from '../lib/invite.mjs';

function parseArgs(argv) {
  const out = { token: '', nickname: '', force: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { out.help = true; continue; }
    if (a === '--force' || a === '-f') { out.force = true; continue; }
    if (a === '--token' || a === '-t') { out.token = argv[++i] || ''; continue; }
    if (a.startsWith('--token=')) { out.token = a.slice('--token='.length); continue; }
    if (a === '--nickname' || a === '-n') { out.nickname = argv[++i] || ''; continue; }
    if (a.startsWith('--nickname=')) { out.nickname = a.slice('--nickname='.length); continue; }
    if (!a.startsWith('-') && !out.token) out.token = a;
  }
  return out;
}

function defaultNickname() {
  try {
    const u = userInfo()?.username;
    if (u && u.trim()) return u.trim().slice(0, 24);
  } catch {}
  try {
    const h = hostname().replace(/\.local$/i, '').trim();
    if (h) return h.slice(0, 24);
  } catch {}
  return '成员';
}

async function tryRefreshMcp() {
  const csrf = process.env.ANTIGRAVITY_CSRF_TOKEN;
  if (!csrf) return false;
  const addr = process.env.ANTIGRAVITY_LS_ADDRESS || 'localhost:5387';
  try {
    const res = await fetch(`http://${addr}/exa.language_server_pb.LanguageServerService/RefreshMcpServers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-codeium-csrf-token': csrf
      },
      body: JSON.stringify({ serverName: 'agy-powertools-mods-family-usage_ui' })
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.token) {
    console.log([
      'Usage: node scripts/join.mjs --token "<AGYFAM1:... or invite URL>" [--nickname "<name>"] [--force]',
      '',
      'Options:',
      '  -t, --token     Invite token (AGYFAM1:...) or invite URL from the captain',
      '  -n, --nickname  Display nickname in the family board (defaults to OS username)',
      '  -f, --force     Replace existing team membership if already in another team'
    ].join('\n'));
    process.exit(args.help ? 0 : 1);
  }

  const parsed = parseInviteInput(args.token);
  const ctrl = createFamilyController();
  const cur = ctrl.store.get();

  if (cur.teamId && cur.memberToken && !args.force) {
    if (cur.teamId === parsed.teamId) {
      const sync = await ctrl.syncNow({ force: true }).catch(err => ({ error: err.message }));
      const refreshed = await tryRefreshMcp();
      console.log(`已在家庭组「${cur.teamName || cur.teamId}」中（昵称：${cur.nickname || '成员'}），已重新同步本地用量。`);
      if (sync?.error) console.warn(`同步提示：${sync.error}`);
      if (refreshed) console.log('已自动刷新 Antigravity MCP 服务。');
      console.log('打开 Antigravity 左侧栏「家庭组用量」即可查看全队共享配额与用量归因。');
      return;
    }
    console.error(`当前已加入其他家庭组「${cur.teamName || cur.teamId}」。如需切换队伍，请加上 --force 参数重试。`);
    process.exit(1);
  }

  const nickname = (args.nickname || cur.nickname || defaultNickname()).trim().slice(0, 32) || '成员';
  const res = await ctrl.dispatch('join_team', {
    inviteInput: args.token,
    nickname
  });

  const snap = ctrl.collectSnapshot();
  const refreshed = await tryRefreshMcp();

  console.log(`成功加入家庭组「${res.state.teamName || res.state.teamId}」！`);
  console.log(`  显示昵称：${res.state.nickname}`);
  console.log(`  节点地址：${res.state.serverUrl}`);
  if (snap.meta?.powertoolsDetected) {
    console.log(`  已检测 agy-powertools（${snap.meta.eventCount} 条记录）并完成首次用量上报。`);
  } else {
    console.log('  提示：暂未检测到 agy-powertools 本地统计缓存，安装并运行 agy-powertools 后将自动上报。');
  }
  if (refreshed) console.log('  已自动刷新 Antigravity MCP 服务。');
  console.log('现在可以在 Antigravity 左侧栏点击「家庭组用量」查看全队共享配额与消耗归因。');
}

main().catch(err => {
  console.error(`加入失败：${err?.message || err}`);
  process.exit(1);
});
