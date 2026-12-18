import { readFileSync } from 'node:fs';

const tag = process.argv[2] || process.env.GITHUB_REF_NAME;
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const expectedTag = `v${pkg.version}`;
const supportedVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-beta\.(?:0|[1-9]\d*))?$/;

if (!tag) {
  console.error('No tag was supplied and GITHUB_REF_NAME is not set.');
  process.exit(1);
}

if (!supportedVersion.test(pkg.version)) {
  console.error(
    `Unsupported package version "${pkg.version}". Use X.Y.Z or X.Y.Z-beta.N so the Stable/Beta updater channels stay aligned.`
  );
  process.exit(1);
}

if (tag !== expectedTag) {
  console.error(`Release tag ${tag} does not match package.json version ${pkg.version} (expected ${expectedTag}).`);
  process.exit(1);
}

const channel = pkg.version.includes('-beta.') ? 'beta' : 'latest';
console.log(`Release tag ${tag} matches package.json. Update channel: ${channel}.`);
