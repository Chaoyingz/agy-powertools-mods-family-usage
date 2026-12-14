import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleRequest } from '../worker/src/index.mjs';
import { createSyncClient } from '../lib/sync-client.mjs';
import { createFamilyController } from '../lib/controller.mjs';

function createMemoryKv() {
  const map = new Map();
  return {
    _map: map,
    async get(key) { return map.has(key) ? map.get(key) : null; },
    async put(key, val) { map.set(key, String(val)); },
    async delete(key) { map.delete(key); }
  };
}

function createMockFetch(env) {
  return async (url, init = {}) => {
    const req = new Request(url, init);
    return handleRequest(req, env);
  };
}

test('Full family team lifecycle: create -> invite -> join -> sync -> board -> share -> kick -> dissolve', async () => {
  const kv = createMemoryKv();
  const env = { FAMILY_KV: kv, ADMIN_SECRET: 'top-secret' };
  const client = createSyncClient({ fetchImpl: createMockFetch(env) });
  const serverUrl = 'https://family.example.workers.dev';

  // 1. Health check reports admin secret requirement
  const health = await client.checkHealth(serverUrl);
  assert.equal(health.ok, true);
  assert.equal(health.requiresAdminSecret, true);

  // 2. Creating team without valid adminSecret is rejected
  await assert.rejects(
    () => client.createTeam({ serverUrl, teamName: '测试队', nickname: '队长', adminSecret: 'wrong' }),
    /ADMIN_SECRET/
  );

  // 3. Captain creates team
  const team = await client.createTeam({
    serverUrl,
    teamName: '快乐家庭组',
    nickname: '队长老王',
    deviceLabel: 'MacBook',
    adminSecret: 'top-secret'
  });
  assert.ok(team.teamId.startsWith('fam_'));
  assert.equal(team.role, 'captain');
  assert.ok(team.captainToken && team.memberToken && team.shareToken);

  // 4. Captain generates a 1-use invite
  const { invite } = await client.createInvite({
    serverUrl,
    teamId: team.teamId,
    captainToken: team.captainToken,
    maxUses: 1,
    expiresInHours: 24,
    note: '给小明'
  });
  assert.ok(invite.inviteToken.startsWith('AGYFAM1:'));
  assert.ok(invite.inviteLink.includes('/join?invite='));

  // 5. Member joins using the packaged invite link
  const member = await client.joinTeam({
    inviteInput: invite.inviteLink,
    nickname: '小明',
    deviceLabel: 'WinPC'
  });
  assert.equal(member.teamId, team.teamId);
  assert.equal(member.role, 'member');
  assert.ok(member.memberToken);

  // 6. Second person trying the same 1-use invite gets rejected
  await assert.rejects(
    () => client.joinTeam({ inviteInput: invite.inviteToken, nickname: '小红' }),
    /最大使用次数/
  );

  // 7. Captain and member both push usage snapshots with models
  await client.pushUsage({
    serverUrl,
    teamId: team.teamId,
    memberToken: team.memberToken,
    nickname: '队长老王',
    deviceLabel: 'MacBook',
    usagePayload: {
      tier: 'Google AI Ultra',
      quotas: [{ groupKey: 'gemini', groupName: 'Gemini', window: '5h', remainingPercent: 85.5, resetTimeMs: Date.now() + 3600_000 }],
      windows: {
        today: {
          requests: 12,
          inputTokens: 50_000,
          outputTokens: 10_000,
          cacheReadTokens: 200_000,
          totalTokens: 260_000,
          estimatedCostUsd: 0.35,
          models: [{ model: 'Gemini 4 Neon (High)', requests: 12, totalTokens: 260_000, estimatedCostUsd: 0.35 }]
        }
      }
    }
  });

  await client.pushUsage({
    serverUrl,
    teamId: team.teamId,
    memberToken: member.memberToken,
    nickname: '小明',
    deviceLabel: 'WinPC',
    usagePayload: {
      tier: 'Google AI Ultra',
      quotas: [{ groupKey: 'claude', groupName: 'Claude / GPT', window: 'weekly', remainingPercent: 42.0, resetTimeMs: Date.now() + 86400_000 }],
      windows: {
        today: {
          requests: 5,
          inputTokens: 20_000,
          outputTokens: 8_000,
          cacheReadTokens: 0,
          totalTokens: 28_000,
          estimatedCostUsd: 0.24,
          models: [{ model: 'Claude Opus 5.5 (High)', requests: 5, totalTokens: 28_000, estimatedCostUsd: 0.24 }]
        }
      }
    }
  });

  // 8. Member fetches board and sees BOTH members and their models
  const memberBoard = await client.fetchBoard({
    serverUrl,
    teamId: team.teamId,
    token: member.memberToken
  });
  assert.equal(memberBoard.restrictedView, false);
  assert.equal(memberBoard.members.length, 2);
  assert.equal(memberBoard.team.shareToken, undefined); // regular member never sees shareToken
  const xiaoming = memberBoard.members.find(m => m.nickname === '小明');
  assert.equal(xiaoming.usage.windows.today.models[0].model, 'Claude Opus 5.5 (High)');

  // 9. Captain disables membersCanSeeAll -> member only sees self, captain still sees all
  await client.updateTeamSettings({
    serverUrl,
    teamId: team.teamId,
    captainToken: team.captainToken,
    membersCanSeeAll: false
  });
  const restrictedBoard = await client.fetchBoard({
    serverUrl,
    teamId: team.teamId,
    token: member.memberToken
  });
  assert.equal(restrictedBoard.restrictedView, true);
  assert.equal(restrictedBoard.members.length, 1);
  assert.equal(restrictedBoard.members[0].nickname, '小明');

  const captainBoard = await client.fetchBoard({
    serverUrl,
    teamId: team.teamId,
    token: team.captainToken
  });
  assert.equal(captainBoard.members.length, 2);

  // 10. Mobile web share API works, and rotating shareToken invalidates old link
  const shareRes = await handleRequest(
    new Request(`${serverUrl}/api/share/${team.teamId}/${team.shareToken}`),
    env
  );
  assert.equal(shareRes.status, 200);
  const shareJson = await shareRes.json();
  assert.equal(shareJson.members.length, 2);

  const rotated = await client.updateTeamSettings({
    serverUrl,
    teamId: team.teamId,
    captainToken: team.captainToken,
    rotateShareToken: true
  });
  assert.notEqual(rotated.team.shareToken, team.shareToken);
  const oldShareRes = await handleRequest(
    new Request(`${serverUrl}/api/share/${team.teamId}/${team.shareToken}`),
    env
  );
  assert.equal(oldShareRes.status, 404);

  // 11. Captain kicks member -> member token stops working and usage is purged
  await client.kickMember({
    serverUrl,
    teamId: team.teamId,
    captainToken: team.captainToken,
    memberId: member.memberId
  });
  await assert.rejects(
    () => client.fetchBoard({ serverUrl, teamId: team.teamId, token: member.memberToken }),
    /未授权|移出/
  );
  assert.equal(await kv.get(`usage:${team.teamId}:${member.memberId}`), null);

  // 12. Captain dissolves team -> KV cleaned up
  await client.dissolveTeam({
    serverUrl,
    teamId: team.teamId,
    captainToken: team.captainToken
  });
  assert.equal(kv._map.size, 0);
});

test('Family controller handles full create/invite/settings/dissolve workflow', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-fam-ctrl-'));
  const kv = createMemoryKv();
  const env = { FAMILY_KV: kv };
  const syncClient = createSyncClient({ fetchImpl: createMockFetch(env) });

  const ctrl = createFamilyController({
    paths: {
      appDataDir: dir,
      powertoolsDataDir: join(dir, 'pt'),
      ownDataDir: join(dir, 'own')
    },
    syncClient
  });

  try {
    const boot0 = await ctrl.dispatch('bootstrap');
    assert.equal(boot0.state.hasMembership, false);

    await ctrl.dispatch('create_team', {
      serverUrl: 'https://family.example.workers.dev',
      teamName: '测试家庭',
      nickname: '测试队长'
    });

    const boot1 = await ctrl.dispatch('bootstrap');
    assert.equal(boot1.state.hasMembership, true);
    assert.equal(boot1.board.team.name, '测试家庭');
    assert.equal(boot1.board.members.length, 1);

    const { invite } = await ctrl.dispatch('create_invite', { maxUses: 3, expiresInHours: 24, note: 'test' });
    assert.ok(invite.inviteToken.startsWith('AGYFAM1:'));

    await ctrl.dispatch('dissolve_team');
    const boot2 = await ctrl.dispatch('bootstrap');
    assert.equal(boot2.state.hasMembership, false);
  } finally {
    ctrl.stopAutoSyncLoop();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Bundled MCP App server advertises global full-page entrypoint and app.html resource', async () => {
  const serverPath = fileURLToPath(new URL('../dist/mcp-server.mjs', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'agy-fam-mcp-'));
  const child = spawn(process.execPath, [serverPath, `--data-dir=${dir}`], {
    stdio: ['pipe', 'pipe', 'pipe']
  });

  const responses = new Map();
  let buf = '';
  child.stdout.setEncoding('utf8').on('data', chunk => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.id != null && responses.has(msg.id)) {
          responses.get(msg.id)(msg);
          responses.delete(msg.id);
        }
      } catch {}
    }
  });

  const sendRpc = (id, method, params = {}) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${method}`)), 5000);
    responses.set(id, msg => { clearTimeout(timer); resolve(msg); });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });

  try {
    const init = await sendRpc(1, 'initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'test-client', version: '1.0.0' }
    });
    assert.equal(init.result.serverInfo.name, 'agy-family-usage');
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

    const toolsRes = await sendRpc(2, 'tools/list');
    const openTool = toolsRes.result.tools.find(t => t.name === 'open');
    const apiTool = toolsRes.result.tools.find(t => t.name === 'rpc');
    assert.ok(openTool);
    assert.equal(openTool._meta.ui.resourceUri, 'ui://family-usage/app.html');
    assert.deepEqual(openTool._meta['com.google.antigravity/ui'].entrypoints, [
      { type: 'global', title: '家庭组用量' }
    ]);
    assert.deepEqual(apiTool._meta.ui.visibility, ['app']);

    const resRead = await sendRpc(3, 'resources/read', { uri: 'ui://family-usage/app.html' });
    assert.equal(resRead.result.contents[0].mimeType, 'text/html;profile=mcp-app');
    assert.ok(resRead.result.contents[0].text.includes('<!DOCTYPE html>'));
  } finally {
    child.kill('SIGTERM');
    rmSync(dir, { recursive: true, force: true });
  }
});
