import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectLocalUsage, maskEmail } from '../lib/collector.mjs';

test('maskEmail hides local part safely', () => {
  assert.equal(maskEmail('alice@gmail.com'), 'al***@gmail.com');
  assert.equal(maskEmail('a@example.com'), 'a***@example.com');
  assert.equal(maskEmail('invalid'), '');
});

test('collectLocalUsage aggregates quotas, tokens, costs, models and respects privacy switches', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-fam-collector-'));
  try {
    const now = Date.parse('2026-12-14T08:00:00.000Z');
    writeFileSync(join(dir, 'accounts.json'), JSON.stringify({
      activeId: 'acct-1',
      accounts: [
        {
          id: 'acct-1',
          email: 'alice@gmail.com',
          tier: { name: 'Google AI Ultra' },
          quotaObservedAtMs: now - 5000,
          groups: [
            {
              displayName: 'Gemini Models',
              buckets: [
                { bucketId: 'gemini-5h', window: '5h', remainingFraction: 0.82, resetTimeMs: now + 3600_000 },
                { bucketId: 'gemini-weekly', window: 'weekly', remainingFraction: 0.91, resetTimeMs: now + 86400_000 }
              ]
            }
          ]
        }
      ]
    }));

    writeFileSync(join(dir, 'quota-snapshots.json'), JSON.stringify({
      'alice@gmail.com': {
        email: 'alice@gmail.com',
        observedAt: now - 1000,
        groups: [
          {
            displayName: 'Gemini Models',
            buckets: [
              { bucketId: 'gemini-5h', window: '5h', remainingFraction: 0.785, resetTimeMs: now + 3600_000 }
            ]
          },
          {
            displayName: 'Claude and GPT models',
            buckets: [
              { bucketId: '3p-weekly', window: 'weekly', remainingFraction: 0.6, resetTimeMs: now + 86400_000 }
            ]
          }
        ]
      }
    }));

    writeFileSync(join(dir, 'usage-history-cache.json'), JSON.stringify([
      {
        timestampMs: now - 10 * 60_000,
        model: 'Gemini 4 Neon (High)',
        inputTokens: 100_000,
        cacheReadTokens: 400_000,
        outputTokens: 20_000,
        thinkingTokens: 5_000,
        accountEmail: 'alice@gmail.com'
      },
      {
        timestampMs: now - 2 * 86_400_000,
        model: 'Claude Opus 5.5 (High)',
        inputTokens: 50_000,
        cacheReadTokens: 0,
        outputTokens: 10_000,
        accountEmail: 'alice@gmail.com'
      },
      {
        timestampMs: now - 20 * 86_400_000,
        model: 'Gemini 4 Hydrogen (Medium)',
        inputTokens: 200_000,
        cacheReadTokens: 0,
        outputTokens: 10_000,
        accountEmail: 'bob@gmail.com'
      }
    ]));

    const res = collectLocalUsage({
      powertoolsDataDir: dir,
      privacy: { shareModels: true, shareCost: true, shareMaskedEmail: true, onlyActiveAccount: false },
      now
    });

    assert.equal(res.meta.powertoolsDetected, true);
    assert.equal(res.payload.tier, 'Google AI Ultra');
    assert.equal(res.payload.maskedEmail, 'al***@gmail.com');
    // Snapshot was fresher than accounts.json
    assert.equal(res.payload.quotas.length, 2);
    assert.equal(res.payload.quotas[0].groupKey, 'gemini');
    assert.equal(res.payload.quotas[0].remainingPercent, 78.5);
    assert.equal(res.payload.quotas[1].groupKey, 'claude');
    assert.equal(res.payload.quotas[1].remainingPercent, 60);

    // Today window has only the Neon event
    assert.equal(res.payload.windows.today.requests, 1);
    assert.equal(res.payload.windows.today.totalTokens, 520_000);
    assert.equal(res.payload.windows.today.cacheHitPercent, 80);
    assert.equal(res.payload.windows.today.models.length, 1);
    assert.equal(res.payload.windows.today.models[0].model, 'gemini-4-neon');
    assert.ok(res.payload.windows.today.estimatedCostUsd > 0);

    // Week window has Neon + Claude
    assert.equal(res.payload.windows.week.requests, 2);
    assert.equal(res.payload.windows.week.models.length, 2);

    // Month window has all 3
    assert.equal(res.payload.windows.month.requests, 3);

    // Privacy off: hides models, cost, email, and filters to active account
    const privateRes = collectLocalUsage({
      powertoolsDataDir: dir,
      privacy: { shareModels: false, shareCost: false, shareMaskedEmail: false, onlyActiveAccount: true },
      now
    });
    assert.equal(privateRes.payload.maskedEmail, '');
    assert.deepEqual(privateRes.payload.windows.month.models, []);
    assert.equal(privateRes.payload.windows.month.estimatedCostUsd, null);
    assert.equal(privateRes.payload.windows.month.requests, 2);

    // Stable fingerprint across different collectedAtMs timestamps when data unchanged
    const resLater = collectLocalUsage({
      powertoolsDataDir: dir,
      privacy: { shareModels: true, shareCost: true, shareMaskedEmail: true, onlyActiveAccount: false },
      now: now + 1000
    });
    assert.equal(resLater.fingerprint, res.fingerprint);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
