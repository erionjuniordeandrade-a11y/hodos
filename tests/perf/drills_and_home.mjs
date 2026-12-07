// Run the shared browser checks in a local Playwright Chromium session.
// Requires an explicit --dir=<built-release-dir> (e.g. --dir=dist/hodos).
// For live HTTP verification against a URL, use tests/perf/hodos_publication.mjs --url=...
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { verifyDrillsAndHome } from './drills_and_home_checks.js';

const parsed = { dir: null, out: null };
for (const raw of process.argv.slice(2)) {
  if (raw.startsWith('--dir=')) {
    parsed.dir = raw.slice(6).trim();
  } else if (raw.startsWith('--out=')) {
    parsed.out = raw.slice(6).trim();
  } else if (raw.startsWith('--url')) {
    console.error('drills_and_home.mjs tests a local built directory (--dir=<path>), not a URL. Use tests/perf/hodos_publication.mjs for --url=.');
    process.exit(2);
  } else {
    console.error(`Unknown argument "${raw}". Usage: node tests/perf/drills_and_home.mjs --dir=<built-dir> [--out=<out-dir>]`);
    process.exit(2);
  }
}
if (!parsed.dir) {
  console.error('Missing required --dir=<built-dir>. Refusing to fall back to a potentially stale default folder.');
  process.exit(2);
}

const dir = path.resolve(parsed.dir);
const out = path.resolve(parsed.out || 'output/drills-and-home');
const release = JSON.parse(await readFile(path.join(dir, 'release.json'), 'utf8'));
const browser = await chromium.launch({
  headless: true,
  args: process.platform === 'darwin'
    ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
    : ['--enable-gpu', '--ignore-gpu-blocklist'],
});

try {
  const host = await browser.newPage();
  const report = await verifyDrillsAndHome(host, { dir, out });
  console.log(JSON.stringify({ ...report.summary, dir, contentVersion: release.contentVersion ?? release.version, atlasManifestSha256: release.atlasManifestSha256 }, null, 2));
  if (!report.passed) process.exitCode = 1;
} finally {
  await browser.close();
}
