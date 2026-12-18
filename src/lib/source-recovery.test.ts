import assert from 'node:assert/strict';
import test from 'node:test';
import type { ProxyResponse, VerifySourceResult } from '../platform/types';
import {
  CHALLENGE_RETRY_COOLDOWN_MS,
  fetchWithChallengeRecovery,
  OriginVerificationCooldown,
} from './source-recovery';

function response(overrides: Partial<ProxyResponse> = {}): ProxyResponse {
  return {
    status: 200,
    ok: true,
    url: 'https://example.test/catalog',
    headers: { 'content-type': 'text/html' },
    body: '<html><title>Catalog</title></html>',
    ...overrides,
  };
}

function challenge(): ProxyResponse {
  return response({
    status: 403,
    ok: false,
    url: 'https://example.test/catalog',
    headers: { server: 'cloudflare', 'cf-mitigated': 'challenge' },
    body: '<html><title>Just a moment...</title></html>',
  });
}

function verified(cleared = true): VerifySourceResult {
  return { cleared, url: 'https://example.test/catalog' };
}

test('a plain 522 outage never opens automatic verification', async () => {
  let requests = 0;
  let verifies = 0;
  const outage = response({
    status: 522,
    ok: false,
    headers: { server: 'cloudflare', 'content-type': 'text/plain' },
    body: 'error code: 522',
  });
  const result = await fetchWithChallengeRecovery({
    request: async () => {
      requests++;
      return outage;
    },
    verify: async () => {
      verifies++;
      return verified();
    },
    cooldown: new OriginVerificationCooldown(),
    canAutoVerify: true,
  });
  assert.equal(result, outage);
  assert.equal(requests, 1);
  assert.equal(verifies, 0);
});

test('a confirmed challenge is verified once and the original request is retried once', async () => {
  const calls: string[] = [];
  const result = await fetchWithChallengeRecovery({
    request: async () => {
      calls.push('request');
      return calls.length === 1 ? challenge() : response({ body: '<title>Loaded</title>' });
    },
    verify: async (url) => {
      calls.push(`verify:${url}`);
      return verified();
    },
    cooldown: new OriginVerificationCooldown(),
    canAutoVerify: true,
  });
  assert.deepEqual(calls, [
    'request',
    'verify:https://example.test/catalog',
    'request',
  ]);
  assert.equal(result.ok, true);
  assert.match(result.body, /Loaded/);
});

test('a declined verification keeps the original challenge and applies an origin cooldown', async () => {
  let requests = 0;
  let verifies = 0;
  let now = 1000;
  const cooldown = new OriginVerificationCooldown(() => now);
  const first = challenge();
  const result = await fetchWithChallengeRecovery({
    request: async () => {
      requests++;
      return first;
    },
    verify: async () => {
      verifies++;
      return verified(false);
    },
    cooldown,
    canAutoVerify: true,
  });
  assert.equal(result, first);
  assert.equal(requests, 1);
  assert.equal(verifies, 1);
  assert.equal(cooldown.canAttempt(first.url), false);
  assert.equal(cooldown.canAttempt('https://example.test/other-path'), false);
  assert.equal(cooldown.canAttempt('https://other.test/'), true);

  await fetchWithChallengeRecovery({
    request: async () => {
      requests++;
      return first;
    },
    verify: async () => {
      verifies++;
      return verified();
    },
    cooldown,
    canAutoVerify: true,
  });
  assert.equal(requests, 2);
  assert.equal(verifies, 1);

  now += CHALLENGE_RETRY_COOLDOWN_MS;
  assert.equal(cooldown.canAttempt(first.url), true);
});

test('a retry that is still challenged is returned without a second verification loop', async () => {
  let requests = 0;
  let verifies = 0;
  const cooldown = new OriginVerificationCooldown();
  const result = await fetchWithChallengeRecovery({
    request: async () => {
      requests++;
      return challenge();
    },
    verify: async () => {
      verifies++;
      return verified();
    },
    cooldown,
    canAutoVerify: true,
  });
  assert.equal(result.status, 403);
  assert.equal(requests, 2);
  assert.equal(verifies, 1);
  assert.equal(cooldown.canAttempt(result.url), false);
});

test('a verification exception falls back to the original challenge and cools down', async () => {
  let requests = 0;
  let reported: unknown;
  const cooldown = new OriginVerificationCooldown();
  const first = challenge();
  const result = await fetchWithChallengeRecovery({
    request: async () => {
      requests++;
      return first;
    },
    verify: async () => {
      throw new Error('verification window failed');
    },
    cooldown,
    canAutoVerify: true,
    onVerificationError: (error) => {
      reported = error;
    },
  });
  assert.equal(result, first);
  assert.equal(requests, 1);
  assert.match((reported as Error).message, /verification window failed/);
  assert.equal(cooldown.canAttempt(first.url), false);
});

test('non-Electron callers retain the manual blocked flow', async () => {
  let verifies = 0;
  const first = challenge();
  const result = await fetchWithChallengeRecovery({
    request: async () => first,
    verify: async () => {
      verifies++;
      return verified();
    },
    cooldown: new OriginVerificationCooldown(),
    canAutoVerify: false,
  });
  assert.equal(result, first);
  assert.equal(verifies, 0);
});
