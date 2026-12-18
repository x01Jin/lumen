import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_TIMEOUT_MS,
  isBinaryContentType,
  isBlockedNetworkErrorMessage,
  MAX_TIMEOUT_MS,
  readBodyCapped,
  safeFetchWithRedirects,
  sanitizeHeaders,
} from './http-safety';
import { NetworkRequestError } from './network-errors';
import {
  createInitialUpdateState,
  isChallengeDocumentTitle,
  normalizeReleaseNotes,
} from './updater-state';

test('sanitizeHeaders strips hop-by-hop and CRLF-injected values', () => {
  const cleaned = sanitizeHeaders({
    Host: 'evil.example',
    Connection: 'keep-alive',
    'Content-Length': '999',
    'User-Agent': 'LumenTest/1.0\r\nX-Injected: bad',
    Referer: 'https://example.com/',
  });

  assert.equal('Host' in cleaned, false);
  assert.equal('Connection' in cleaned, false);
  assert.equal('Content-Length' in cleaned, false);
  assert.equal(cleaned['User-Agent'], 'LumenTest/1.0X-Injected: bad');
  assert.equal(cleaned.Referer, 'https://example.com/');
});

test('isBinaryContentType classifies images and streams vs text/html/json', () => {
  assert.equal(isBinaryContentType('image/webp'), true);
  assert.equal(isBinaryContentType('application/octet-stream'), true);
  assert.equal(isBinaryContentType('text/html; charset=utf-8'), false);
  assert.equal(isBinaryContentType('application/json'), false);
});

test('readBodyCapped enforces maximum response size limit', async () => {
  const okRes = new Response('hello world');
  const buf = await readBodyCapped(okRes, 64);
  assert.equal(buf.toString('utf8'), 'hello world');

  const tooBigRes = new Response('0123456789abcdef');
  await assert.rejects(() => readBodyCapped(tooBigRes, 8), /exceeds maximum/i);
});

test('default request budget allows a slow Cloudflare 522 to arrive', () => {
  assert.equal(DEFAULT_TIMEOUT_MS, 30_000);
  assert.equal(MAX_TIMEOUT_MS, 60_000);
});

test('a fetch that exceeds its deadline rejects with a typed timeout', async () => {
  let sawSignal: AbortSignal | undefined;
  await assert.rejects(
    () =>
      safeFetchWithRedirects('https://1.1.1.1/', {
        method: 'GET',
        headers: {},
        timeoutMs: 35,
        fetchImpl: (_url, init) => {
          sawSignal = init?.signal || undefined;
          return new Promise((_resolve, reject) => {
            sawSignal?.addEventListener('abort', () => reject(sawSignal?.reason), { once: true });
          });
        },
      }),
    (err: unknown) =>
      err instanceof NetworkRequestError &&
      err.kind === 'timeout' &&
      err.timeoutMs === 35 &&
      /took too long/.test(err.message)
  );
  assert.equal(sawSignal?.aborted, true);
});

test('the deadline also aborts a response whose body stops arriving', async () => {
  let cancelled = false;
  const stalledBody = new ReadableStream<Uint8Array>({
    cancel() {
      cancelled = true;
    },
  });
  const fetched = await safeFetchWithRedirects('https://1.1.1.1/', {
    method: 'GET',
    headers: {},
    timeoutMs: 40,
    fetchImpl: async () => new Response(stalledBody),
  });
  try {
    await assert.rejects(
      () => readBodyCapped(fetched.response, 1024, fetched.signal),
      (err: unknown) =>
        err instanceof NetworkRequestError &&
        err.kind === 'timeout' &&
        err.timeoutMs === 40
    );
    assert.equal(fetched.signal.aborted, true);
    assert.equal(cancelled, true);
  } finally {
    fetched.dispose();
  }
});

test('reading within the deadline succeeds and dispose prevents a late abort', async () => {
  const fetched = await safeFetchWithRedirects('https://1.1.1.1/', {
    method: 'GET',
    headers: {},
    timeoutMs: 1000,
    fetchImpl: async () => new Response('complete body'),
  });
  try {
    const body = await readBodyCapped(fetched.response, 1024, fetched.signal);
    assert.equal(body.toString('utf8'), 'complete body');
    fetched.dispose();
    await new Promise((resolve) => setTimeout(resolve, 15));
    assert.equal(fetched.signal.aborted, false);
  } finally {
    fetched.dispose();
  }
});

test('isBlockedNetworkErrorMessage identifies SSRF and redirect safety errors', () => {
  assert.equal(isBlockedNetworkErrorMessage('Blocked host resolution'), true);
  assert.equal(isBlockedNetworkErrorMessage('Blocked redirect to non-public address'), true);
  assert.equal(isBlockedNetworkErrorMessage('Too many redirects'), true);
  assert.equal(isBlockedNetworkErrorMessage('ECONNRESET'), false);
});

test('updater-state helpers create initial state and normalize release notes', () => {
  const webState = createInitialUpdateState('1.0.0-web', false);
  assert.equal(webState.stage, 'unsupported');
  assert.equal(webState.channel, 'stable');

  const desktopState = createInitialUpdateState('1.0.0', true, 'beta');
  assert.equal(desktopState.stage, 'idle');
  assert.equal(desktopState.channel, 'beta');

  assert.equal(normalizeReleaseNotes('  Bug fixes  '), 'Bug fixes');
  assert.equal(
    normalizeReleaseNotes([{ version: '1.0.1', note: 'First fix' }, { version: '1.0.2', note: 'Second fix' }]),
    'First fix\n\nSecond fix'
  );
  assert.equal(normalizeReleaseNotes(null), undefined);
});

test('isChallengeDocumentTitle detects Cloudflare and bot interstitials', () => {
  assert.equal(isChallengeDocumentTitle('Just a moment...'), true);
  assert.equal(isChallengeDocumentTitle('Attention Required! | Cloudflare'), true);
  assert.equal(isChallengeDocumentTitle('Bot Verification'), true);
  assert.equal(isChallengeDocumentTitle('Chapter 42 — Shadow Slave'), false);
});
