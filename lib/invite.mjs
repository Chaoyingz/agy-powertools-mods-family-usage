import { Buffer } from 'node:buffer';

export const INVITE_PREFIX = 'AGYFAM1:';

export function normalizeServerUrl(raw) {
  const input = String(raw || '').trim();
  if (!input) throw new Error('请输入同步服务地址（Cloudflare Worker URL）');
  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    throw new Error('同步服务地址格式无效，请输入完整的 https:// 网址');
  }
  const isLocal = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
  if (parsed.protocol !== 'https:' && !(isLocal && parsed.protocol === 'http:')) {
    throw new Error('同步服务地址必须使用 https://（仅本机调试允许 http://localhost）');
  }
  if (parsed.username || parsed.password) {
    throw new Error('同步服务地址不能包含内嵌凭据');
  }
  return parsed.origin + parsed.pathname.replace(/\/+$/, '');
}

export function encodeInviteToken({ serverUrl, teamId, inviteCode }) {
  const normalizedUrl = normalizeServerUrl(serverUrl);
  const tid = String(teamId || '').trim();
  const code = String(inviteCode || '').trim().toUpperCase();
  if (!tid || !code) throw new Error('邀请信息不完整');
  const payload = JSON.stringify({ u: normalizedUrl, t: tid, c: code });
  const encoded = Buffer.from(payload, 'utf8').toString('base64url');
  return `${INVITE_PREFIX}${encoded}`;
}

export function buildInviteLink({ serverUrl, teamId, inviteCode }) {
  const normalizedUrl = normalizeServerUrl(serverUrl);
  const token = encodeInviteToken({ serverUrl: normalizedUrl, teamId, inviteCode });
  return `${normalizedUrl}/join?invite=${encodeURIComponent(token)}`;
}

export function parseInviteInput(rawInput) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) throw new Error('请粘贴邀请口令或邀请链接');

  let tokenStr = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    let url;
    try {
      url = new URL(trimmed);
    } catch {
      throw new Error('邀请链接格式无效');
    }
    const fromQuery = url.searchParams.get('invite');
    if (!fromQuery) throw new Error('邀请链接中缺少 invite 参数');
    tokenStr = fromQuery.trim();
  }

  if (!tokenStr.startsWith(INVITE_PREFIX)) {
    throw new Error('邀请口令格式无效（应以 AGYFAM1: 开头，或直接粘贴邀请链接）');
  }

  const b64 = tokenStr.slice(INVITE_PREFIX.length);
  let parsed;
  try {
    const json = Buffer.from(b64, 'base64url').toString('utf8');
    parsed = JSON.parse(json);
  } catch {
    throw new Error('无法解析邀请口令，请确认复制完整');
  }

  const serverUrl = normalizeServerUrl(parsed?.u);
  const teamId = String(parsed?.t || '').trim();
  const inviteCode = String(parsed?.c || '').trim().toUpperCase();
  if (!/^fam_[a-z0-9]{10,24}$/.test(teamId)) {
    throw new Error('邀请口令中的队伍 ID 无效');
  }
  if (!/^[A-Z0-9-]{4,32}$/.test(inviteCode)) {
    throw new Error('邀请口令中的邀请码格式无效');
  }

  return { serverUrl, teamId, inviteCode, token: tokenStr };
}
