import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createUpstreamResponseError,
  isNetworkErrorDetails,
  NetworkRequestError,
  networkErrorFromDetails,
  serializeNetworkFailure,
} from './network-errors';

test('a Cloudflare 522 is a typed upstream response, not a generic abort', () => {
  const error = createUpstreamResponseError(522, { url: 'https://novelfire.net/search-adv' });
  assert.equal(error.kind, 'upstream-http');
  assert.equal(error.status, 522);
  assert.equal(error.url, 'https://novelfire.net/search-adv');
  assert.match(error.message, /HTTP 522/);
  assert.match(error.message, /Try again later/);
  assert.equal(isNetworkErrorDetails(error.toDetails()), true);
});

test('timeout details survive the Electron IPC serialization boundary', () => {
  const original = new NetworkRequestError({
    kind: 'timeout',
    url: 'https://example.com/chapter',
    elapsedMs: 30012,
    timeoutMs: 30000,
  });
  const wire = JSON.parse(JSON.stringify(original.toDetails()));
  assert.equal(isNetworkErrorDetails(wire), true);

  const restored = networkErrorFromDetails(wire);
  assert.ok(restored instanceof NetworkRequestError);
  assert.equal(restored.kind, 'timeout');
  assert.equal(restored.url, 'https://example.com/chapter');
  assert.equal(restored.elapsedMs, 30012);
  assert.equal(restored.timeoutMs, 30000);
  assert.match(restored.message, /limit 30 seconds/);
});

test('unknown failures serialize without losing the current URL and elapsed time', () => {
  const details = serializeNetworkFailure(new TypeError('net::ERR_NAME_NOT_RESOLVED'), {
    url: 'https://missing.invalid/',
    elapsedMs: 17,
  });
  assert.equal(details.kind, 'network');
  assert.equal(details.url, 'https://missing.invalid/');
  assert.equal(details.elapsedMs, 17);
  assert.match(details.message, /ERR_NAME_NOT_RESOLVED/);
});

test('rate limit and origin outage messages describe the upstream problem', () => {
  const limited = createUpstreamResponseError(429);
  assert.equal(limited.kind, 'upstream-http');
  assert.equal(limited.status, 429);
  assert.match(limited.message, /rate limiting/i);
  assert.doesNotMatch(limited.message, /verify|webview/i);

  const outage = createUpstreamResponseError(503);
  assert.equal(outage.kind, 'upstream-http');
  assert.match(outage.message, /unavailable/);
  assert.doesNotMatch(outage.message, /captcha|verify|Cloudflare is blocking/i);
});
