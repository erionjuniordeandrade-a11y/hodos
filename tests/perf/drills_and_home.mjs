// Run the shared browser checks in a local Playwright Chromium session.
// Use --dir=dist/hodos-next and --out=output/hodos-next to override defaults.
import path from 'node:path';
import { chromium } from 'playwright';
import { verifyDrillsAndHome } from './drills_and_home_checks.js';

const arg = (name) => process.argv.find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3);
const dir = path.resolve(arg('dir') || 'dist/hodos-next');
const out = path.resolve(arg('out') || 'output/hodos-next');
const browser = await chromium.launch({
  headless: true,
  args: process.platform === 'darwin'
    ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
    : ['--enable-gpu', '--ignore-gpu-blocklist'],
});

try {
  const host = await browser.newPage();
  const report = await verifyDrillsAndHome(host, { dir, out });
  console.log(JSON.stringify(report.summary, null, 2));
  if (!report.passed) process.exitCode = 1;
} finally {
  await browser.close();
}
