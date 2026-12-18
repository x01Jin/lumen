import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const directory = path.resolve(process.argv[2] || 'dist-release');
const checksumName = 'SHA256SUMS.txt';

if (!existsSync(directory)) {
  console.error(`Artifact directory does not exist: ${directory}`);
  process.exit(1);
}

const entries = readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
const unexpectedDirectories = entries.filter((entry) => entry.isDirectory());
if (unexpectedDirectories.length > 0) {
  console.error(`Unexpected directories in the release asset set: ${unexpectedDirectories.map((entry) => entry.name).join(', ')}`);
  process.exit(1);
}

const files = entries.filter((entry) => entry.isFile() && entry.name !== checksumName);
if (files.length === 0) {
  console.error('No release assets were found.');
  process.exit(1);
}

const lines = files.map((entry) => {
  const fullPath = path.join(directory, entry.name);
  if (statSync(fullPath).size === 0) {
    throw new Error(`Release asset is empty: ${entry.name}`);
  }
  const digest = createHash('sha256').update(readFileSync(fullPath)).digest('hex');
  return `${digest}  ${entry.name}`;
});

writeFileSync(path.join(directory, checksumName), `${lines.join('\n')}\n`, 'utf8');
console.log(`Wrote ${checksumName} for ${lines.length} release assets.`);
