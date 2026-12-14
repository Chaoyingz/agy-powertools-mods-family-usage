import { buildInviteLink, encodeInviteToken, normalizeServerUrl, parseInviteInput } from './invite.mjs';

const HEARTBEAT_MS = 15 * 60 * 1000;

export function createSyncClient({ fetchImpl = globalThis.fetch } = {}) {
  async function request(serverUrl, path, { method = 'GET', token = '', body } = {}) {
    const base = normalizeServerUrl(serverUrl);
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const res = await fetchImpl(`${base}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data?.error || `请求失败 (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  return {
    async checkHealth(serverUrl) {
      return request(serverUrl, '/health');
    },

    async createTeam({ serverUrl, teamName, nickname, deviceLabel = '', adminSecret = '' }) {
      const normalized = normalizeServerUrl(serverUrl);
      const data = await request(normalized, '/api/teams', {
        method: 'POST',
        body: { teamName, nickname, deviceLabel, adminSecret }
      });
      return { serverUrl: normalized, ...data };
    },

    async joinTeam({ inviteInput, nickname, deviceLabel = '' }) {
      const parsed = parseInviteInput(inviteInput);
      const data = await request(parsed.serverUrl, `/api/teams/${encodeURIComponent(parsed.teamId)}/join`, {
        method: 'POST',
        body: { inviteCode: parsed.inviteCode, nickname, deviceLabel }
      });
      return { serverUrl: parsed.serverUrl, ...data };
    },

    async pushUsage({ serverUrl, teamId, memberToken, nickname, deviceLabel, usagePayload }) {
      return request(serverUrl, `/api/teams/${encodeURIComponent(teamId)}/usage`, {
        method: 'PUT',
        token: memberToken,
        body: {
          nickname,
          deviceLabel,
          ...usagePayload
        }
      });
    },

    async fetchBoard({ serverUrl, teamId, token }) {
      return request(serverUrl, `/api/teams/${encodeURIComponent(teamId)}/board`, {
        method: 'GET',
        token
      });
    },

    async listInvites({ serverUrl, teamId, captainToken }) {
      const data = await request(serverUrl, `/api/teams/${encodeURIComponent(teamId)}/invites`, {
        method: 'GET',
        token: captainToken
      });
      const invites = (data.invites || []).map(inv => ({
        ...inv,
        inviteToken: encodeInviteToken({ serverUrl, teamId, inviteCode: inv.code }),
        inviteLink: buildInviteLink({ serverUrl, teamId, inviteCode: inv.code })
      }));
      return { invites };
    },

    async createInvite({ serverUrl, teamId, captainToken, maxUses = 5, expiresInHours = 168, note = '' }) {
      const data = await request(serverUrl, `/api/teams/${encodeURIComponent(teamId)}/invites`, {
        method: 'POST',
        token: captainToken,
        body: { maxUses, expiresInHours, note }
      });
      const inv = data.invite;
      return {
        invite: {
          ...inv,
          inviteToken: encodeInviteToken({ serverUrl, teamId, inviteCode: inv.code }),
          inviteLink: buildInviteLink({ serverUrl, teamId, inviteCode: inv.code })
        }
      };
    },

    async revokeInvite({ serverUrl, teamId, captainToken, inviteId }) {
      return request(serverUrl, `/api/teams/${encodeURIComponent(teamId)}/invites/${encodeURIComponent(inviteId)}`, {
        method: 'DELETE',
        token: captainToken
      });
    },

    async updateTeamSettings({ serverUrl, teamId, captainToken, teamName, membersCanSeeAll, webShareEnabled, rotateShareToken }) {
      return request(serverUrl, `/api/teams/${encodeURIComponent(teamId)}/settings`, {
        method: 'PATCH',
        token: captainToken,
        body: {
          ...(teamName !== undefined ? { teamName } : {}),
          ...(membersCanSeeAll !== undefined ? { membersCanSeeAll } : {}),
          ...(webShareEnabled !== undefined ? { webShareEnabled } : {}),
          ...(rotateShareToken === true ? { rotateShareToken: true } : {})
        }
      });
    },

    async kickMember({ serverUrl, teamId, captainToken, memberId }) {
      return request(serverUrl, `/api/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(memberId)}`, {
        method: 'DELETE',
        token: captainToken
      });
    },

    async leaveTeam({ serverUrl, teamId, memberToken }) {
      return request(serverUrl, `/api/teams/${encodeURIComponent(teamId)}/leave`, {
        method: 'POST',
        token: memberToken,
        body: {}
      });
    },

    async dissolveTeam({ serverUrl, teamId, captainToken }) {
      return request(serverUrl, `/api/teams/${encodeURIComponent(teamId)}`, {
        method: 'DELETE',
        token: captainToken
      });
    },

    shouldPush({ lastPushHash, nextHash, lastSyncAtMs, force = false, now = Date.now() }) {
      if (force) return true;
      if (!lastPushHash || lastPushHash !== nextHash) return true;
      return (now - (lastSyncAtMs || 0)) >= HEARTBEAT_MS;
    }
  };
}
