import test from 'node:test';
import assert from 'node:assert/strict';
import { isBlockedIp, validateProxyUrl } from './ssrf';

test('blocks loopback, private, link-local, and metadata IPv4 addresses', () => {
  assert.equal(isBlockedIp('127.0.0.1'), true);
  assert.equal(isBlockedIp('10.0.0.5'), true);
  assert.equal(isBlockedIp('172.16.4.1'), true);
  assert.equal(isBlockedIp('172.31.255.254'), true);
  assert.equal(isBlockedIp('192.168.1.10'), true);
  assert.equal(isBlockedIp('169.254.169.254'), true);
  assert.equal(isBlockedIp('100.64.0.1'), true);
  assert.equal(isBlockedIp('0.0.0.0'), true);
  assert.equal(isBlockedIp('224.0.0.1'), true);
});

test('allows public IPv4 addresses', () => {
  assert.equal(isBlockedIp('1.1.1.1'), false);
  assert.equal(isBlockedIp('8.8.8.8'), false);
  assert.equal(isBlockedIp('172.32.0.1'), false);
  assert.equal(isBlockedIp('100.128.0.1'), false);
});

test('blocks IPv6 loopback, ULA, link-local, and IPv4-mapped private ranges', () => {
  assert.equal(isBlockedIp('::1'), true);
  assert.equal(isBlockedIp('::'), true);
  assert.equal(isBlockedIp('fc00::1'), true);
  assert.equal(isBlockedIp('fd12:3456::1'), true);
  assert.equal(isBlockedIp('fe80::1'), true);
  assert.equal(isBlockedIp('::ffff:127.0.0.1'), true);
  assert.equal(isBlockedIp('::ffff:169.254.169.254'), true);
  assert.equal(isBlockedIp('2606:4700:4700::1111'), false);
});

test('validateProxyUrl blocks non-http schemes, localhost, and obfuscated IPs', () => {
  assert.equal(validateProxyUrl('file:///etc/passwd').valid, false);
  assert.equal(validateProxyUrl('ftp://example.com/a').valid, false);
  assert.equal(validateProxyUrl('http://localhost:3000/api').valid, false);
  assert.equal(validateProxyUrl('http://sub.localhost/test').valid, false);
  assert.equal(validateProxyUrl('http://metadata.google.internal/').valid, false);
  assert.equal(validateProxyUrl('http://2130706433/').valid, false);
  assert.equal(validateProxyUrl('https://raw.githubusercontent.com/LNReader/lnreader-plugins').valid, true);
});
