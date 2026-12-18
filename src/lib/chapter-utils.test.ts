import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareVersions,
  extractChapterNumber,
  findChapterGaps,
  matchPluginByUrl,
  normalizeStatus,
  plainTextToHtml,
} from './chapter-utils';
import type { InstalledPlugin } from '../types';

test('normalizes known and unknown novel status strings', () => {
  assert.equal(normalizeStatus('Ongoing'), 'Ongoing');
  assert.equal(normalizeStatus('finished'), 'Completed');
  assert.equal(normalizeStatus('on hiatus'), 'Hiatus');
  assert.equal(normalizeStatus('weird-custom-status'), 'Unknown');
  assert.equal(normalizeStatus(undefined), 'Unknown');
});

test('extracts chapter numbers from explicit values and titles', () => {
  assert.equal(extractChapterNumber('Prologue', 0), 0);
  assert.equal(extractChapterNumber('Chapter 42: The Clock'), 42);
  assert.equal(extractChapterNumber('Ch. 12.5 - Side Story'), 12.5);
  assert.equal(extractChapterNumber('7 - Morning Tea'), 7);
  assert.equal(extractChapterNumber('Epilogue'), null);
});

test('detects missing chapter gaps in both ascending and descending orders', () => {
  const ascGaps = findChapterGaps([{ number: 1 }, { number: 2 }, { number: 5 }]);
  assert.equal(ascGaps.size, 1);
  assert.deepEqual(ascGaps.get(1), {
    afterIndex: 1,
    missingStart: 3,
    missingEnd: 4,
    missingCount: 2,
  });

  const descGaps = findChapterGaps([{ number: 5 }, { number: 3 }, { number: 2 }]);
  assert.equal(descGaps.size, 1);
  assert.equal(descGaps.get(0)?.missingStart, 4);
  assert.equal(descGaps.get(0)?.missingCount, 1);
});

test('converts plain text to paragraphs while preserving existing HTML', () => {
  assert.equal(plainTextToHtml('Line one\n\nLine two'), '<p>Line one</p>\n<p>Line two</p>');
  assert.equal(plainTextToHtml('<p>Already <em>HTML</em></p>'), '<p>Already <em>HTML</em></p>');
});

test('compares semver strings accurately', () => {
  assert.equal(compareVersions('v3.0.10', 'v3.0.2'), 1);
  assert.equal(compareVersions('1.2.0', '1.2.0'), 0);
  assert.equal(compareVersions('1.1.9', '1.2.0'), -1);
});

test('matches novel URLs against installed plugins by site host', () => {
  const plugins: InstalledPlugin[] = [
    {
      id: 'demo',
      meta: {
        id: 'demo',
        name: 'Demo',
        site: 'https://demo.lumen.local/',
        lang: 'English',
        version: '1.0.0',
        url: 'builtin://demo',
      },
      code: '',
      enabled: true,
      settings: {},
      installedAt: 0,
      updatedAt: 0,
    },
  ];
  const res = matchPluginByUrl('https://demo.lumen.local/clockwork-observatory', plugins);
  assert.ok(res);
  assert.equal(res.plugin.id, 'demo');
  assert.equal(res.path, 'clockwork-observatory');
  assert.equal(matchPluginByUrl('https://unknown.example.org/book', plugins), null);
});
