import test from 'node:test';
import assert from 'node:assert/strict';
import { formatUpdateError } from './updater-state';

test('missing packaged updater metadata is explained without exposing a local path', () => {
  const message = formatUpdateError(
    new Error("ENOENT: no such file or directory, open 'C:\\\\Users\\\\someone\\\\Lumen\\\\resources\\\\app-update.yml'"),
    'Update check failed'
  );
  assert.equal(
    message,
    'This installation is missing its update metadata. Install the latest Lumen release once to enable updates here.'
  );
});

test('actionable updater errors are preserved', () => {
  assert.equal(
    formatUpdateError(new Error('HttpError: 503 Service Unavailable'), 'Update check failed'),
    'HttpError: 503 Service Unavailable'
  );
  assert.equal(formatUpdateError(null, 'Update check failed'), 'Update check failed');
});
