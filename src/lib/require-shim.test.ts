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
  assert.match($.html(), /data-id="2"/);
});
