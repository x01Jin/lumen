import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'dist-electron');

fs.mkdirSync(outDir, { recursive: true });

const sharedConfig = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  sourcemap: true,
  external: ['electron', 'electron-updater'],
  logLevel: 'info',
};

await Promise.all([
  build({
    ...sharedConfig,
    entryPoints: [path.join(__dirname, 'main.ts')],
    outfile: path.join(outDir, 'main.cjs'),
  }),
  build({
    ...sharedConfig,
    entryPoints: [path.join(__dirname, 'preload.ts')],
    outfile: path.join(outDir, 'preload.cjs'),
  }),
]);
