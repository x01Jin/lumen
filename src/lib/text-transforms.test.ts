import test from 'node:test';
import assert from 'node:assert/strict';
import { applyBionicHtml } from './bionic';
import { applyReplaceRules, validateReplaceRule } from './replace-rules';
import { ALLOWED_URI_REGEXP, sanitizeChapterHtml } from './sanitize';
import type { ReplaceRule } from '../types';

test('bionic reading bolds leading word prefixes without corrupting HTML tags or entities', () => {
  const input = '<p class="lead">Hello &amp; welcome to Veridia.</p>';
  const out = applyBionicHtml(input, 0.5);
  assert.ok(out.includes('<p class="lead">'));
  assert.ok(out.includes('&amp;'));
  assert.ok(out.includes('<b class="lumen-bionic">Hel</b>lo'));
  assert.ok(out.includes('<b class="lumen-bionic">Veri</b>dia'));
});

test('replace rules apply global and novel-scoped plain/regex rules only outside tags', () => {
  const rules: ReplaceRule[] = [
    {
      id: '1',
      pattern: 'teh',
      replacement: 'the',
      isRegex: false,
      caseSensitive: false,
      enabled: true,
    },
    {
      id: '2',
      pattern: '\\[TL:[^\\]]+\\]',
      replacement: '',
      isRegex: true,
      caseSensitive: false,
      enabled: true,
      novelId: 42,
    },
  ];

  const html = '<p data-teh="keep">Look at teh watch [TL: note].</p>';
  const forNovel42 = applyReplaceRules(html, rules, 42);
  assert.equal(forNovel42, '<p data-teh="keep">Look at the watch .</p>');

  const forOtherNovel = applyReplaceRules(html, rules, 7);
  assert.equal(forOtherNovel, '<p data-teh="keep">Look at the watch [TL: note].</p>');
});

test('validateReplaceRule catches invalid regular expressions', () => {
  assert.equal(validateReplaceRule({ pattern: '[unclosed', isRegex: true, caseSensitive: false }) !== null, true);
  assert.equal(validateReplaceRule({ pattern: 'valid\\s+pattern', isRegex: true, caseSensitive: false }), null);
});

test('sanitizeChapterHtml removes script tags and inline event handlers', () => {
  const dirty = '<p onclick="alert(1)">Safe text</p><script>evil()</script><a href="javascript:alert(2)">bad</a>';
  const clean = sanitizeChapterHtml(dirty);
  assert.equal(clean.includes('<script>'), false);
  assert.equal(clean.includes('onclick'), false);
  assert.equal(clean.includes('javascript:'), false);
  assert.ok(clean.includes('Safe text'));
});

test('sanitizeChapterHtml URI allowlist permits offline lumen-img and safe images while blocking unsafe schemes', () => {
  assert.equal(ALLOWED_URI_REGEXP.test('lumen-img://ch:1:img:0'), true);
  assert.equal(ALLOWED_URI_REGEXP.test('blob:http://localhost:3000/abc-123'), true);
  assert.equal(ALLOWED_URI_REGEXP.test('data:image/svg+xml;utf8,%3Csvg%3E%3C/svg%3E'), true);
  assert.equal(ALLOWED_URI_REGEXP.test('https://example.com/cover.png'), true);
  assert.equal(ALLOWED_URI_REGEXP.test('javascript:alert(1)'), false);
  assert.equal(ALLOWED_URI_REGEXP.test('data:text/html,<script>alert(1)</script>'), false);

  const rewritten = sanitizeChapterHtml('<figure><img src="lumen-img://ch:1:img:0" alt="Plate I" /></figure>', {
    offlineImageMap: { 'lumen-img://ch:1:img:0': 'blob:http://localhost:3000/plate-1' },
  });
  assert.ok(rewritten.includes('blob:http://localhost:3000/plate-1'));
});

test('sanitizeChapterHtml rejects malformed tags, event attributes, and encoded script schemes', () => {
  const malformed = sanitizeChapterHtml(
    '<p>Safe</p><scr<script>ipt>alert(1)</scr</script>ipt><p>swallowed</p>'
  );
  assert.equal(malformed, '<p>Safe</p>');

  const dirty =
    '<p>Safe</p>' +
    '<picture><img src="javascript:alert(1)" onerror="alert(1)" /></picture>' +
    '<a href="jav&#x09;ascript:alert(1)" onclick="evil()">encoded</a>' +
    '<img src="data:text/html,not-an-image" />' +
    '<script >alert(1)</script ><svg onload="alert(1)"></svg>';
  const clean = sanitizeChapterHtml(dirty);

  assert.equal(clean, '<p>Safe</p><a>encoded</a>');
  assert.equal(/<script|<svg|<img|<picture|\son[a-z]+\s*=|javascript:|data:text/i.test(clean), false);
});

test('sanitizeChapterHtml leaves escaped markup as text and strips unknown link schemes', () => {
  const clean = sanitizeChapterHtml(
    '<p>Literal &lt;script&gt;alert(1)&lt;/script&gt; &amp; safe</p>' +
      '<a href="vbscript:msgbox(1)">bad link</a><a href="https://example.com/chapter">good link</a>'
  );

  assert.ok(clean.includes('Literal &lt;script&gt;alert(1)&lt;/script&gt; &amp; safe'));
  assert.ok(clean.includes('<a>bad link</a>'));
  assert.ok(
    clean.includes(
      '<a href="https://example.com/chapter" target="_blank" rel="noopener noreferrer">good link</a>'
    )
  );
});
