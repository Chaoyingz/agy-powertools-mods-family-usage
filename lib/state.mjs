import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { hostname } from 'node:os';

export const DEFAULT_STATE = Object.freeze({
  version: 1,
  serverUrl: '',
  teamId: '',
  teamName: '',
  memberId: '',
  role: '',
  nickname: '',
  deviceLabel: '',
  memberToken: '',
  captainToken: '',
  shareToken: '',
  privacy: {
    shareModels: true,
    shareCost: true,
    shareMaskedEmail: false,
    onlyActiveAccount: false
  },
  sync: {
    autoSync: true,
    intervalSeconds: 120
  },
  lastSyncAtMs: 0,
  lastPushHash: '',
  lastError: ''
});

function mergeState(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const fallbackDevice = (() => {
    try { return hostname().replace(/\.local$/i, '').slice(0, 32); } catch { return ''; }
  })();
  return {
    version: 1,
    serverUrl: typeof src.serverUrl === 'string' ? src.serverUrl : '',
    teamId: typeof src.teamId === 'string' ? src.teamId : '',
    teamName: typeof src.teamName === 'string' ? src.teamName : '',
    memberId: typeof src.memberId === 'string' ? src.memberId : '',
    role: src.role === 'captain' || src.role === 'member' ? src.role : '',
    nickname: typeof src.nickname === 'string' ? src.nickname : '',
    deviceLabel: typeof src.deviceLabel === 'string' && src.deviceLabel ? src.deviceLabel : fallbackDevice,
    memberToken: typeof src.memberToken === 'string' ? src.memberToken : '',
    captainToken: typeof src.captainToken === 'string' ? src.captainToken : '',
    shareToken: typeof src.shareToken === 'string' ? src.shareToken : '',
    privacy: {
      shareModels: src.privacy?.shareModels !== false,
      shareCost: src.privacy?.shareCost !== false,
      shareMaskedEmail: src.privacy?.shareMaskedEmail === true,
      onlyActiveAccount: src.privacy?.onlyActiveAccount === true
    },
    sync: {
      autoSync: src.sync?.autoSync !== false,
      intervalSeconds: Number.isFinite(Number(src.sync?.intervalSeconds))
        ? Math.max(60, Math.min(3600, Math.floor(Number(src.sync.intervalSeconds))))
        : 120
    },
    lastSyncAtMs: Number.isFinite(Number(src.lastSyncAtMs)) ? Math.floor(Number(src.lastSyncAtMs)) : 0,
    lastPushHash: typeof src.lastPushHash === 'string' ? src.lastPushHash : '',
    lastError: typeof src.lastError === 'string' ? src.lastError : ''
  };
}

function atomicWriteJson(filePath, value) {
  mkdirSync(dirname(filePath), { recursive: true, mode: 0o700 });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, JSON.stringify(value, null, 2), { encoding: 'utf8', mode: 0o600 });
  renameSync(tmp, filePath);
}

export function createStateStore(dataDir) {
  const filePath = join(dataDir, 'state.json');
  let cached = null;

  function load() {
    try {
      const raw = JSON.parse(readFileSync(filePath, 'utf8'));
      cached = mergeState(raw);
    } catch {
      cached = mergeState(null);
    }
    return structuredClone(cached);
  }

  function get() {
    if (!cached) return load();
    return structuredClone(cached);
  }

  function patch(partial) {
    const prev = get();
    const next = mergeState({
      ...prev,
      ...partial,
      privacy: {
        ...prev.privacy,
        ...(partial?.privacy || {})
      },
      sync: {
        ...prev.sync,
        ...(partial?.sync || {})
      }
    });
    cached = next;
    atomicWriteJson(filePath, next);
    return structuredClone(next);
  }

  function clearMembership() {
    const prev = get();
    return patch({
      teamId: '',
      teamName: '',
      memberId: '',
      role: '',
      memberToken: '',
      captainToken: '',
      shareToken: '',
      lastSyncAtMs: 0,
      lastPushHash: '',
      lastError: '',
      // Preserve serverUrl, nickname, deviceLabel, privacy, and sync prefs
      serverUrl: prev.serverUrl,
      nickname: prev.nickname,
      deviceLabel: prev.deviceLabel
    });
  }

  return { filePath, load, get, patch, clearMembership };
}
