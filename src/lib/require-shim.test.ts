import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequireShim } from '../plugins/require-shim';

test('plugin require shim exposes working Cheerio selectors with patched dependencies', () => {
  const requirePlugin = createRequireShim({
    pluginId: 'selector-test',
    proxyBaseUrl: '',
    timeoutMs: 1000,
    defaultUserAgent: 'LumenTest',
    storageMap: new Map(),
    onStorageSet: () => {},
    onStorageDelete: () => {},
  });
  const cheerio = requirePlugin('cheerio') as typeof import('cheerio');
  const $ = cheerio.load(
    '<ul><li class="item"><a data-id="1">One</a></li>' +
      '<li class="item skip"><a data-id="2">Two</a></li>' +
      '<li class="item"><a data-id="3">Three</a></li></ul>'
  );

  assert.equal($('li.item:not(.skip) > a[data-id="3"]').text(), 'Three');
  assert.deepEqual(
    $('li.item:not(.skip) a')
      .map((_index, element) => $(element).text())
      .get(),
    ['One', 'Three']
  );
  assert.equal($('ul').find('a').length, 3);
  assert.equal($('li.item').first().next().hasClass('skip'), true);
  assert.equal($('li.skip').prev().find('a').attr('data-id'), '1');
  assert.equal($('li.item').eq(2).siblings().length, 2);
  assert.equal($('li.item:contains("Two")').hasClass('skip'), true);
  $('li.skip').remove();
  assert.equal($('li.item').length, 2);
  assert.doesNotMatch($.html(), /data-id="2"/);
});

test('Cheerio handles deeply nested documents without stack overflow under patched domutils', () => {
  const requirePlugin = createRequireShim({
    pluginId: 'deep-dom-test',
    proxyBaseUrl: '',
    timeoutMs: 1000,
    defaultUserAgent: 'LumenTest',
    storageMap: new Map(),
    onStorageSet: () => {},
    onStorageDelete: () => {},
  });
  const cheerio = requirePlugin('cheerio') as typeof import('cheerio');
  const depth = 400;
  const html = '<div>'.repeat(depth) + '<p id="leaf">Deep text</p>' + '</div>'.repeat(depth);
  const $ = cheerio.load(html);

  assert.equal($('#leaf').text(), 'Deep text');
  assert.equal($.root().text(), 'Deep text');
});
