import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getResponseHeader,
  isChallengeDocument,
  isChallengeDocumentSnapshot,
  isCloudflareOriginErrorDocument,
  isConfirmedChallengeResponse,
} from './source-response';

const cloudflareChallengePage =
  '<html><head><title>Just a moment...</title></head><body>Checking your browser</body></html>';

test('cf-mitigated challenge is confirmed regardless of header casing or response body', () => {
  assert.equal(
    isConfirmedChallengeResponse({
      status: 200,
      headers: { 'CF-Mitigated': 'challenge' },
      body: '',
    }),
    true
  );
  assert.equal(
    isConfirmedChallengeResponse({
      status: 403,
      headers: { 'cf-mitigated': 'challenge' },
    }),
    true
  );
});

test('legacy Cloudflare challenge pages require restricted status, Cloudflare server and title', () => {
  assert.equal(
    isConfirmedChallengeResponse({
      status: 403,
      headers: { Server: 'cloudflare' },
      body: cloudflareChallengePage,
    }),
    true
  );
  assert.equal(
    isConfirmedChallengeResponse({
      status: 429,
      headers: { server: 'cloudflare' },
      body: cloudflareChallengePage,
    }),
    true
  );
  assert.equal(
    isConfirmedChallengeResponse({
      status: 503,
      headers: { server: 'cloudflare' },
      body: '<html><head><title>Just a moment...</title></head></html>',
    }),
    true
  );
});

test('plain 403, rate limits, non-Cloudflare blocks and origin errors are not challenges', () => {
  assert.equal(
    isConfirmedChallengeResponse({
      status: 403,
      headers: { server: 'nginx' },
      body: cloudflareChallengePage,
    }),
    false
  );
  assert.equal(
    isConfirmedChallengeResponse({
      status: 429,
      headers: { server: 'cloudflare' },
      body: '{"error":"rate limit"}',
    }),
    false
  );
  assert.equal(
    isConfirmedChallengeResponse({
      status: 503,
      headers: { server: 'cloudflare' },
      body: '{"error":"maintenance"}',
    }),
    false
  );
  assert.equal(
    isConfirmedChallengeResponse({
      status: 522,
      headers: { server: 'cloudflare' },
      body: 'error code: 522',
    }),
    false
  );
  assert.equal(
    isConfirmedChallengeResponse({
      status: 524,
      headers: { server: 'cloudflare' },
      body: '<html><title>example.com | 524: A timeout occurred</title></html>',
    }),
    false
  );
  assert.equal(
    isConfirmedChallengeResponse({
      status: 403,
      headers: { server: 'cloudflare', 'cf-mitigated': 'challenge' },
      body: 'not raw html',
      isBase64: true,
    }),
    true
  );
});

test('rendered page classification finds challenges without misclassifying origin errors', () => {
  assert.equal(isChallengeDocumentSnapshot('Just a moment...', ''), true);
  assert.equal(isChallengeDocumentSnapshot('', '', true), true);
  assert.equal(isChallengeDocumentSnapshot('Novel Fire', 'Enable JavaScript and cookies to continue'), true);
  assert.equal(isChallengeDocumentSnapshot('Novel Fire', 'Chapter list'), false);

  const outageTitle = 'novelfire.net | 522: Connection timed out';
  const outageText =
    'Error code 522. The initial connection between Cloudflare and the origin web server timed out.';
  assert.equal(isCloudflareOriginErrorDocument(outageTitle, outageText), true);
  assert.equal(isChallengeDocumentSnapshot(outageTitle, outageText), false);
  assert.equal(isCloudflareOriginErrorDocument('Novel Fire', 'Chapter 522: A normal story'), false);
  assert.equal(
    isChallengeDocument('<html><head><title>Attention Required! | Cloudflare</title></head></html>'),
    true
  );
  assert.equal(
    isChallengeDocument('<html><head><title>Example | 522: Connection timed out</title></head></html>'),
    false
  );
});

test('response header lookup is case-insensitive', () => {
  assert.equal(getResponseHeader({ 'CF-Ray': 'abc', 'Content-Type': 'text/plain' }, 'cf-ray'), 'abc');
  assert.equal(getResponseHeader(undefined, 'server'), undefined);
});
