import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatUpdateError,
  normalizeReleaseNotes,
  shouldCleanupPendingUpdate,
} from './updater-state';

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

test('normalizeReleaseNotes strips GitHub HTML and focuses on What\'s Changed', () => {
  const githubHtml = `
    <h2>Choose your download</h2>
    <p>The asset list has no platform icons.</p>
    <table><tbody><tr><td>Windows x64</td><td><code>Lumen-Windows-&lt;version&gt;-Setup-x64.exe</code></td></tr></tbody></table>
    <h2>Verify your download</h2>
    <p>Download <code>SHA256SUMS.txt</code> beside the file.</p>
    <h2>What's Changed</h2>
    <ul>
      <li>Release v1.1.1: fix macOS release runner by <a class="user-mention" href="https://github.com/x01Jin">@x01Jin</a> in <a href="https://github.com/x01Jin/lumen/pull/20">#20</a></li>
      <li>Smaller &amp; faster installers (&lt;125 MB)</li>
    </ul>
    <p><strong>Full Changelog</strong>: <a href="https://github.com/x01Jin/lumen/compare/v1.1.0...v1.1.1"><tt>v1.1.0...v1.1.1</tt></a></p>
  `;
  const formatted = normalizeReleaseNotes(githubHtml);
  assert.ok(formatted);
  assert.doesNotMatch(formatted, /<[a-z/][^>]*>/i);
  assert.doesNotMatch(formatted, /Choose your download/i);
  assert.doesNotMatch(formatted, /SHA256SUMS/i);
  assert.match(formatted, /What's Changed/);
  assert.match(formatted, /- Release v1\.1\.1: fix macOS release runner by @x01Jin in #20/);
  assert.match(formatted, /- Smaller & faster installers \(<125 MB\)/);
  assert.match(formatted, /Full Changelog: v1\.1\.0\.\.\.v1\.1\.1/);
});

test('normalizeReleaseNotes strips trailing web download footer after changelog', () => {
  const html = `
    <h2>What's Changed</h2>
    <ul><li>Seamless silent updates</li></ul>
    <h2>Choose your download</h2>
    <p>Pick your OS installer.</p>
  `;
  const formatted = normalizeReleaseNotes(html);
  assert.equal(formatted, "What's Changed\n\n- Seamless silent updates");
});

test('normalizeReleaseNotes decodes entities in a single pass and drops script/style blocks safely', () => {
  const tricky =
    '<p>Literal &amp;lt;tag&amp;gt;</p><script type="text/javascript">alert(1)</script ><style>body{}</style><p>Done</p>';
  const formatted = normalizeReleaseNotes(tricky);
  assert.equal(formatted, 'Literal &lt;tag&gt;\nDone');
});

test('shouldCleanupPendingUpdate only clears older or already-installed cached installers', () => {
  assert.equal(shouldCleanupPendingUpdate('1.1.1', '1.1.1'), true);
  assert.equal(shouldCleanupPendingUpdate('1.0.1', '1.1.1'), true);
  assert.equal(shouldCleanupPendingUpdate('v1.1.0', '1.1.1'), true);
  assert.equal(shouldCleanupPendingUpdate('1.1.2', '1.1.1'), false);
  assert.equal(shouldCleanupPendingUpdate(undefined, '1.1.1'), false);
  assert.equal(shouldCleanupPendingUpdate('not-a-version', '1.1.1'), false);
});
