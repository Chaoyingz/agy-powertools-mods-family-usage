import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInviteLink, encodeInviteToken, normalizeServerUrl, parseInviteInput } from '../lib/invite.mjs';

test('normalizeServerUrl accepts https and localhost http, rejects non-local http and credentials', () => {
  assert.equal(normalizeServerUrl('https://family.example.workers.dev/'), 'https://family.example.workers.dev');
  assert.equal(normalizeServerUrl('http://127.0.0.1:8787/'), 'http://127.0.0.1:8787');
  assert.throws(() => normalizeServerUrl('http://example.com'), /https/);
  assert.throws(() => normalizeServerUrl('https://user:pass@example.com'), /凭据/);
});

test('encodeInviteToken and parseInviteInput round-trip tokens and invite URLs', () => {
  const token = encodeInviteToken({
    serverUrl: 'https://agy-family.test.workers.dev/',
    teamId: 'fam_0123456789abcd',
    inviteCode: 'ab12-cd34'
  });
  assert.ok(token.startsWith('AGYFAM1:'));

  const parsedToken = parseInviteInput(token);
  assert.deepEqual(parsedToken, {
    serverUrl: 'https://agy-family.test.workers.dev',
    teamId: 'fam_0123456789abcd',
    inviteCode: 'AB12-CD34',
    token
  });

  const link = buildInviteLink({
    serverUrl: 'https://agy-family.test.workers.dev',
    teamId: 'fam_0123456789abcd',
    inviteCode: 'AB12-CD34'
  });
  const parsedLink = parseInviteInput(link);
  assert.equal(parsedLink.serverUrl, 'https://agy-family.test.workers.dev');
  assert.equal(parsedLink.teamId, 'fam_0123456789abcd');
  assert.equal(parsedLink.inviteCode, 'AB12-CD34');
});

test('parseInviteInput rejects invalid formats', () => {
  assert.throws(() => parseInviteInput(''), /粘贴/);
  assert.throws(() => parseInviteInput('NOT_A_TOKEN'), /AGYFAM1/);
  assert.throws(() => parseInviteInput('https://example.com/join'), /invite/);
});
