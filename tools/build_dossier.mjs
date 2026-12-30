// Builds out/dossier.json twice via main.ts to verify byte-for-byte determinism, screenshot caps, and source totals.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const out1 = join(root, 'out');
const out2 = join(root, 'out_verify_tmp');

mkdirSync(out1, { recursive: true });
mkdirSync(out2, { recursive: true });

execFileSync('node', [join(root, 'main.ts')], {
  cwd: root,
  env: { ...process.env, MAKEFUN_OUTPUT_DIR: out1 },
  stdio: 'inherit',
});

execFileSync('node', [join(root, 'main.ts')], {
  cwd: root,
  env: { ...process.env, MAKEFUN_OUTPUT_DIR: out2 },
  stdio: 'inherit',
});

const d1 = readFileSync(join(out1, 'dossier.json'));
const d2 = readFileSync(join(out2, 'dossier.json'));
rmSync(out2, { recursive: true, force: true });

if (!d1.equals(d2)) {
  throw new Error('Determinism check FAILED: dossier.json differs between runs!');
}

const dossier = JSON.parse(d1.toString('utf8'));
const sha = createHash('sha256').update(d1).digest('hex');

console.log(`dossier.json OK: ${d1.length} bytes (${(d1.length / 1024).toFixed(1)} KiB), sha256=${sha}`);
console.log(`Deterministic two-run match: PASS`);
console.log(`Dossier images: ${dossier.images?.length ?? 0}`);
console.log(`Dossier text bytes: ${Buffer.byteLength(dossier.text ?? '', 'utf8')} / 163840`);

// Check PNG dimensions and sizes under screenshots/
const shotsDir = join(root, 'screenshots');
for (const name of readdirSync(shotsDir).sort()) {
  if (name.startsWith('.')) continue;
  const buf = readFileSync(join(shotsDir, name));
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  console.log(`Screenshot ${name}: ${width}x${height}, ${buf.length} bytes (${(buf.length / 1024).toFixed(1)} KiB)`);
  if (buf.length > 262144) throw new Error(`${name} exceeds 256 KiB!`);
  if (Math.max(width, height) > 1280 || Math.min(width, height) < 480) {
    throw new Error(`${name} dimensions out of bounds: ${width}x${height}`);
  }
}

// Print game source file line & byte counts.
const gameFiles = ['index.html', ...readdirSync(join(root, 'game/src')).sort().map((f) => `src/${f}`)];
let totalLines = 0;
let totalBytes = 0;
console.log('\nGame source breakdown:');
for (const rel of gameFiles) {
  const full = join(root, 'game', rel);
  const txt = readFileSync(full, 'utf8');
  const lines = txt.split('\n').length;
  const bytes = statSync(full).size;
  totalLines += lines;
  totalBytes += bytes;
  console.log(`  game/${rel}: ${lines} lines, ${bytes} bytes`);
}
console.log(`Total game source: ${totalLines} lines, ${totalBytes} bytes (${(totalBytes / 1024).toFixed(1)} KiB)`);
