import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);

function readOption(name, fallback) {
  const index = args.indexOf(name);
  return index === -1 ? fallback : args[index + 1];
}

const requestedPlatform = readOption('--platform', process.platform);
const outputDir = path.resolve(readOption('--output', 'release'));
const publishedOnly = args.includes('--published');
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const version = pkg.version;
const channel = version.includes('-') ? version.split('-')[1].split('.')[0] : 'latest';

const platforms =
  requestedPlatform === 'all'
    ? ['windows', 'macos', 'linux']
    : [
        {
          win32: 'windows',
          windows: 'windows',
          darwin: 'macos',
          macos: 'macos',
          linux: 'linux',
        }[requestedPlatform],
      ];

if (!platforms[0]) {
  console.error(`Unsupported platform "${requestedPlatform}". Use windows, macos, linux, or all.`);
  process.exit(1);
}

if (!existsSync(outputDir)) {
  console.error(`Package output directory does not exist: ${outputDir}`);
  process.exit(1);
}

const presentFiles = new Set(
  readdirSync(outputDir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
);

const failures = [];
const checks = [];

function requireFile(name) {
  if (!presentFiles.has(name)) {
    failures.push(`Missing packaged file: ${name}`);
    return false;
  }
  if (statSync(path.join(outputDir, name)).size === 0) {
    failures.push(`Packaged file is empty: ${name}`);
    return false;
  }
  return true;
}

function validateEmbeddedUpdateConfig(platform) {
  if (publishedOnly) return;

  const configCandidates = [];
  if (platform === 'windows') {
    configCandidates.push(path.join(outputDir, 'win-unpacked', 'resources', 'app-update.yml'));
  } else if (platform === 'linux') {
    configCandidates.push(path.join(outputDir, 'linux-unpacked', 'resources', 'app-update.yml'));
  } else {
    for (const entry of readdirSync(outputDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || !entry.name.startsWith('mac')) continue;
      const macDir = path.join(outputDir, entry.name);
      for (const appDir of readdirSync(macDir, { withFileTypes: true })) {
        if (!appDir.isDirectory() || !appDir.name.endsWith('.app')) continue;
        configCandidates.push(path.join(macDir, appDir.name, 'Contents', 'Resources', 'app-update.yml'));
      }
    }
  }

  const configPath = configCandidates.find((candidate) => existsSync(candidate));
  if (!configPath) {
    failures.push(`No embedded app-update.yml found for ${platform}.`);
    return;
  }

  const config = readFileSync(configPath, 'utf8').split(/\r?\n/).map((line) => line.trim());
  for (const expected of ['provider: github', 'owner: x01Jin', 'repo: lumen']) {
    if (!config.includes(expected)) {
      failures.push(`Embedded updater config ${path.relative(outputDir, configPath)} is missing "${expected}".`);
    }
  }
  checks.push(`embedded updater config: ${path.relative(outputDir, configPath)}`);
}

function validateUpdateManifest(platform) {
  const suffix = { windows: '', macos: '-mac', linux: '-linux' }[platform];
  const manifestName = `${channel}${suffix}.yml`;
  if (!requireFile(manifestName)) return;

  const manifestPath = path.join(outputDir, manifestName);
  const manifest = readFileSync(manifestPath, 'utf8');
  const getTopLevelValue = (key) => {
    const match = manifest.match(new RegExp(`^${key}:\\s*(.+)$`, 'm'));
    return match?.[1].trim().replace(/^['"]|['"]$/g, '');
  };

  const manifestVersion = getTopLevelValue('version');
  if (manifestVersion !== version) {
    failures.push(`${manifestName} reports version ${manifestVersion ?? '(missing)'}, expected ${version}.`);
  }

  const primaryPath = getTopLevelValue('path');
  const expectedSha512 = getTopLevelValue('sha512');
  if (!primaryPath || !expectedSha512) {
    failures.push(`${manifestName} is missing its primary path or sha512 value.`);
    return;
  }

  const primaryFile = path.join(outputDir, primaryPath);
  if (!existsSync(primaryFile)) {
    failures.push(`${manifestName} points to missing artifact ${primaryPath}.`);
    return;
  }

  const actualSha512 = createHash('sha512').update(readFileSync(primaryFile)).digest('base64');
  if (actualSha512 !== expectedSha512) {
    failures.push(`${manifestName} sha512 does not match ${primaryPath}.`);
  }

  const listedUrls = Array.from(manifest.matchAll(/^\s+-\s+url:\s*(.+)$/gm), (match) =>
    match[1].trim().replace(/^['"]|['"]$/g, '')
  );
  if (listedUrls.length === 0) {
    failures.push(`${manifestName} lists no downloadable files.`);
  }
  for (const url of listedUrls) {
    if (url.includes('/') || url.includes('\\')) {
      failures.push(`${manifestName} contains a non-file asset URL: ${url}`);
    } else if (!requireFile(url)) {
      failures.push(`${manifestName} references an artifact that was not produced for ${platform}.`);
    }
  }
  checks.push(`${manifestName} (${listedUrls.length} file${listedUrls.length === 1 ? '' : 's'}, primary hash verified)`);
}

for (const platform of platforms) {
  if (platform === 'windows') {
    const setup = `Lumen-Windows-${version}-Setup-x64.exe`;
    const portable = `Lumen-Windows-${version}-Portable-x64.exe`;
    for (const name of [setup, portable, `${setup}.blockmap`]) requireFile(name);
  } else if (platform === 'macos') {
    const dmgFiles = Array.from(presentFiles).filter(
      (name) => name.startsWith(`Lumen-macOS-${version}-`) && name.endsWith('.dmg')
    );
    const zipFiles = Array.from(presentFiles).filter(
      (name) => name.startsWith(`Lumen-macOS-${version}-`) && name.endsWith('.zip')
    );
    if (dmgFiles.length !== 2) failures.push(`Expected two macOS DMGs (arm64 and x64), found ${dmgFiles.length}.`);
    if (zipFiles.length !== 2) failures.push(`Expected two macOS update ZIPs (arm64 and x64), found ${zipFiles.length}.`);
  } else {
    const appImages = Array.from(presentFiles).filter(
      (name) => name.startsWith(`Lumen-Linux-${version}-`) && name.endsWith('.AppImage')
    );
    const debs = Array.from(presentFiles).filter(
      (name) => name.startsWith(`Lumen-Linux-${version}-`) && name.endsWith('.deb')
    );
    if (appImages.length !== 1) failures.push(`Expected one Linux AppImage, found ${appImages.length}.`);
    if (debs.length !== 1) failures.push(`Expected one Linux deb package, found ${debs.length}.`);
    for (const name of [...appImages, ...debs]) requireFile(name);
  }

  validateEmbeddedUpdateConfig(platform);
  validateUpdateManifest(platform);
}

if (failures.length > 0) {
  console.error(`Package verification failed for ${outputDir}:`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(`Verified Lumen ${version} (${platforms.join(', ')}) in ${outputDir}:`);
for (const check of checks) console.log(`- ${check}`);
