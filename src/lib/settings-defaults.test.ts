import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SETTINGS,
  LEGACY_DEFAULT_REQUEST_TIMEOUT_MS,
  READER_THEMES,
  mergeWithDefaultSettings,
} from '../db/defaults';

function contrastRatio(a: string, b: string): number {
  const luminance = (hex: string) => {
    const channels = [1, 3, 5].map((idx) => parseInt(hex.slice(idx, idx + 2), 16) / 255);
    const linear = channels.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test('new installs receive the longer default request timeout', () => {
  assert.equal(DEFAULT_SETTINGS.advanced.requestTimeoutMs, 30_000);
  assert.equal(LEGACY_DEFAULT_REQUEST_TIMEOUT_MS, 15_000);
});

test('the previous persisted default migrates without overwriting explicit choices', () => {
  const migrated = mergeWithDefaultSettings({
    advanced: {
      proxyBaseUrl: '',
      requestTimeoutMs: 15_000,
      defaultUserAgent: DEFAULT_SETTINGS.advanced.defaultUserAgent,
    },
  });
  assert.equal(migrated.advanced.requestTimeoutMs, 30_000);

  const chosen = mergeWithDefaultSettings({
    advanced: {
      proxyBaseUrl: '',
      requestTimeoutMs: 45_000,
      defaultUserAgent: DEFAULT_SETTINGS.advanced.defaultUserAgent,
    },
  });
  assert.equal(chosen.advanced.requestTimeoutMs, 45_000);
});

test('the Code Editor reader theme is a separate palette with AA contrast', () => {
  const theme = READER_THEMES['code-editor'];
  assert.equal(theme.id, 'code-editor');
  assert.equal(theme.label, 'Code Editor');
  assert.equal(theme.isDark, true);
  for (const surface of [theme.bg, theme.surface]) {
    assert.ok(contrastRatio(theme.fg, surface) >= 4.5);
    assert.ok(contrastRatio(theme.muted, surface) >= 4.5);
  }
  // Existing reader themes remain available as their own options.
  assert.equal(DEFAULT_SETTINGS.reader.theme, 'light');
  assert.equal(DEFAULT_SETTINGS.reader.followSystemTheme, true);
});

test('Code Editor mode hides chapter illustrations by default and respects opt-in setting', () => {
  assert.equal(DEFAULT_SETTINGS.reader.codeModeAutoShowImages, false);

  const migrated = mergeWithDefaultSettings({
    reader: { ...DEFAULT_SETTINGS.reader, codeModeAutoShowImages: undefined as unknown as boolean },
  });
  assert.equal(migrated.reader.codeModeAutoShowImages, false);

  const optedIn = mergeWithDefaultSettings({
    reader: { ...DEFAULT_SETTINGS.reader, codeModeAutoShowImages: true },
  });
  assert.equal(optedIn.reader.codeModeAutoShowImages, true);
});
