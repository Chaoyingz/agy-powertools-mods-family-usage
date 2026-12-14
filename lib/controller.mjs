import { execFileSync } from 'node:child_process';
import { collectLocalUsage } from './collector.mjs';
import { resolvePaths } from './paths.mjs';
import { createStateStore } from './state.mjs';
import { createSyncClient } from './sync-client.mjs';

function writeOsClipboard(text) {
  const str = String(text ?? '');
  if (!str || str.length > 16384) throw new Error('复制内容无效或过长');
  const plat = process.platform;
  if (plat === 'darwin') {
    execFileSync('pbcopy', [], { input: str, encoding: 'utf8', timeout: 3000 });
    return;
  }
  if (plat === 'win32') {
    execFileSync('clip', [], { input: str, encoding: 'utf8', timeout: 3000 });
    return;
  }
  const candidates = [
    ['wl-copy', []],
    ['xclip', ['-selection', 'clipboard']],
    ['xsel', ['--clipboard', '--input']]
  ];
  for (const [cmd, args] of candidates) {
    try {
      execFileSync(cmd, args, { input: str, encoding: 'utf8', timeout: 3000 });
      return;
    } catch {}
  }
  throw new Error('当前系统不支持自动写入剪贴板');
}

export function safePublicState(state) {
  return {
    serverUrl: state.serverUrl,
    teamId: state.teamId,
    teamName: state.teamName,
    memberId: state.memberId,
    role: state.role,
    nickname: state.nickname,
    deviceLabel: state.deviceLabel,
    hasMembership: Boolean(state.teamId && state.memberToken),
    shareToken: state.role === 'captain' ? state.shareToken : '',
    privacy: state.privacy,
    sync: state.sync,
    lastSyncAtMs: state.lastSyncAtMs,
    lastError: state.lastError
  };
}

export function createFamilyController({
  paths = resolvePaths(),
  syncClient = createSyncClient(),
  version = '1.1.0'
} = {}) {
  const store = createStateStore(paths.ownDataDir);
  let syncInFlight = false;
  let syncTimer = null;

  function collectSnapshot() {
    const state = store.get();
    return collectLocalUsage({
      powertoolsDataDir: paths.powertoolsDataDir,
      privacy: state.privacy
    });
  }

  async function syncNow({ force = false } = {}) {
    if (syncInFlight) return { skipped: true, reason: 'in-flight' };
    const state = store.get();
    if (!state.serverUrl || !state.teamId || !state.memberToken) {
      return { skipped: true, reason: 'not-joined' };
    }
    syncInFlight = true;
    try {
      const local = collectSnapshot();
      const should = syncClient.shouldPush({
        lastPushHash: state.lastPushHash,
        nextHash: local.fingerprint,
        lastSyncAtMs: state.lastSyncAtMs,
        force
      });
      if (!should) {
        return { skipped: true, reason: 'unchanged' };
      }
      const res = await syncClient.pushUsage({
        serverUrl: state.serverUrl,
        teamId: state.teamId,
        memberToken: state.memberToken,
        nickname: state.nickname,
        deviceLabel: state.deviceLabel,
        usagePayload: local.payload
      });
      store.patch({
        lastSyncAtMs: res.updatedAtMs || Date.now(),
        lastPushHash: local.fingerprint,
        lastError: ''
      });
      return { ok: true, updatedAtMs: res.updatedAtMs || Date.now() };
    } catch (err) {
      store.patch({ lastError: err.message || '同步失败' });
      if (err?.status === 401 || err?.status === 404) {
        store.clearMembership();
        store.patch({ lastError: '已被移出家庭组或家庭组已解散，请重新加入' });
      }
      throw err;
    } finally {
      syncInFlight = false;
    }
  }

  async function loadBootstrap({ includeBoard = true } = {}) {
    let state = store.get();
    const local = collectSnapshot();
    let board = null;
    let invites = [];

    if (includeBoard && state.serverUrl && state.teamId && state.memberToken) {
      try {
        const tokenToUse = state.role === 'captain' && state.captainToken ? state.captainToken : state.memberToken;
        board = await syncClient.fetchBoard({
          serverUrl: state.serverUrl,
          teamId: state.teamId,
          token: tokenToUse
        });
        const patchObj = {};
        if (board?.team?.name && board.team.name !== state.teamName) patchObj.teamName = board.team.name;
        if (board?.team?.shareToken && board.team.shareToken !== state.shareToken) patchObj.shareToken = board.team.shareToken;
        if (Object.keys(patchObj).length) state = store.patch(patchObj);
      } catch (err) {
        if (err?.status === 401 || err?.status === 404) {
          state = store.clearMembership();
          state = store.patch({ lastError: '已被移出家庭组或家庭组已解散' });
        } else {
          state = store.patch({ lastError: err.message || '拉取家庭组看板失败' });
        }
      }

      if (state.role === 'captain' && state.captainToken && state.teamId) {
        try {
          const invRes = await syncClient.listInvites({
            serverUrl: state.serverUrl,
            teamId: state.teamId,
            captainToken: state.captainToken
          });
          invites = invRes.invites || [];
        } catch {}
      }
    }

    return {
      version,
      state: safePublicState(state),
      local,
      board,
      invites
    };
  }

  async function dispatch(action, payload = {}) {
    const p = payload && typeof payload === 'object' ? payload : {};
    switch (action) {
      case 'bootstrap':
        return loadBootstrap({ includeBoard: p.includeBoard !== false });

      case 'health_check':
        return syncClient.checkHealth(p.serverUrl);

      case 'sync':
        return syncNow({ force: p.force === true });

      case 'create_team': {
        const cur = store.get();
        const created = await syncClient.createTeam({
          serverUrl: p.serverUrl,
          teamName: p.teamName,
          nickname: p.nickname || cur.nickname || '队长',
          deviceLabel: cur.deviceLabel,
          adminSecret: p.adminSecret || ''
        });
        store.patch({
          serverUrl: created.serverUrl,
          teamId: created.teamId,
          teamName: created.teamName,
          memberId: created.memberId,
          role: 'captain',
          nickname: p.nickname || cur.nickname || '队长',
          memberToken: created.memberToken,
          captainToken: created.captainToken,
          shareToken: created.shareToken,
          lastPushHash: '',
          lastError: ''
        });
        await syncNow({ force: true }).catch(() => {});
        return { ok: true, state: safePublicState(store.get()) };
      }

      case 'join_team': {
        const cur = store.get();
        const joined = await syncClient.joinTeam({
          inviteInput: p.inviteInput,
          nickname: p.nickname || cur.nickname || '成员',
          deviceLabel: cur.deviceLabel
        });
        store.patch({
          serverUrl: joined.serverUrl,
          teamId: joined.teamId,
          teamName: joined.teamName,
          memberId: joined.memberId,
          role: 'member',
          nickname: p.nickname || cur.nickname || '成员',
          memberToken: joined.memberToken,
          captainToken: '',
          shareToken: '',
          lastPushHash: '',
          lastError: ''
        });
        await syncNow({ force: true }).catch(() => {});
        return { ok: true, state: safePublicState(store.get()) };
      }

      case 'create_invite': {
        const state = store.get();
        if (state.role !== 'captain' || !state.captainToken) throw new Error('仅队长可生成邀请码');
        return syncClient.createInvite({
          serverUrl: state.serverUrl,
          teamId: state.teamId,
          captainToken: state.captainToken,
          maxUses: p.maxUses ?? 4,
          expiresInHours: p.expiresInHours,
          note: p.note
        });
      }

      case 'revoke_invite': {
        const state = store.get();
        if (state.role !== 'captain' || !state.captainToken) throw new Error('仅队长可作废邀请码');
        return syncClient.revokeInvite({
          serverUrl: state.serverUrl,
          teamId: state.teamId,
          captainToken: state.captainToken,
          inviteId: p.inviteId
        });
      }

      case 'update_team_settings': {
        const state = store.get();
        if (state.role !== 'captain' || !state.captainToken) throw new Error('仅队长可修改队伍设置');
        const data = await syncClient.updateTeamSettings({
          serverUrl: state.serverUrl,
          teamId: state.teamId,
          captainToken: state.captainToken,
          teamName: p.teamName,
          membersCanSeeAll: p.membersCanSeeAll,
          webShareEnabled: p.webShareEnabled,
          rotateShareToken: p.rotateShareToken === true
        });
        if (data?.team?.shareToken) {
          store.patch({ shareToken: data.team.shareToken, teamName: data.team.name || state.teamName });
        }
        return data;
      }

      case 'kick_member': {
        const state = store.get();
        if (state.role !== 'captain' || !state.captainToken) throw new Error('仅队长可移除成员');
        return syncClient.kickMember({
          serverUrl: state.serverUrl,
          teamId: state.teamId,
          captainToken: state.captainToken,
          memberId: p.memberId
        });
      }

      case 'leave_team': {
        const state = store.get();
        if (state.serverUrl && state.teamId && state.memberToken) {
          await syncClient.leaveTeam({
            serverUrl: state.serverUrl,
            teamId: state.teamId,
            memberToken: state.memberToken
          }).catch(() => {});
        }
        store.clearMembership();
        return { ok: true };
      }

      case 'dissolve_team': {
        const state = store.get();
        if (state.role !== 'captain' || !state.captainToken) throw new Error('仅队长可解散家庭组');
        await syncClient.dissolveTeam({
          serverUrl: state.serverUrl,
          teamId: state.teamId,
          captainToken: state.captainToken
        });
        store.clearMembership();
        return { ok: true };
      }

      case 'save_settings': {
        const next = store.patch({
          ...(typeof p.nickname === 'string' ? { nickname: p.nickname.trim().slice(0, 32) } : {}),
          ...(typeof p.deviceLabel === 'string' ? { deviceLabel: p.deviceLabel.trim().slice(0, 32) } : {}),
          ...(p.privacy && typeof p.privacy === 'object' ? { privacy: p.privacy } : {}),
          ...(p.sync && typeof p.sync === 'object' ? { sync: p.sync } : {}),
          lastPushHash: ''
        });
        return { ok: true, state: safePublicState(next) };
      }

      case 'copy_text': {
        writeOsClipboard(p.text);
        return { ok: true };
      }

      default:
        throw new Error(`未知操作: ${action}`);
    }
  }

  function startAutoSyncLoop() {
    if (syncTimer) clearInterval(syncTimer);
    let lastTickMs = 0;
    syncTimer = setInterval(() => {
      const st = store.get();
      if (!st.sync?.autoSync || !st.teamId || !st.memberToken) return;
      const intervalMs = (st.sync.intervalSeconds || 120) * 1000;
      if (Date.now() - lastTickMs < intervalMs) return;
      lastTickMs = Date.now();
      void syncNow({ force: false }).catch(() => {});
    }, 15_000);
    syncTimer.unref?.();
  }

  function stopAutoSyncLoop() {
    if (syncTimer) {
      clearInterval(syncTimer);
      syncTimer = null;
    }
  }

  return { store, collectSnapshot, syncNow, loadBootstrap, dispatch, startAutoSyncLoop, stopAutoSyncLoop };
}
