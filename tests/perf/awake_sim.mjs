// End-to-end Playwright verification runner for the Hodos Awake Craniotomy Mapping Simulator.
//
// Usage:
//   node tests/perf/awake_sim.mjs [--dir=dist/hodos-sim] [--url=http://127.0.0.1:PORT]
//                                 [--out=output/awake-sim] [--screenshots-dir=/abs/path] [--ci]
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { openBuiltSite, routeBuiltSite } from './built_site.mjs';
import { chromium } from 'playwright';
import { buildHodos } from '../../scripts/build-hodos.mjs';
import { createScreenshotter, serveSite } from './awake_sim_helpers.mjs';
import { verifyCorticalMapping, verifyNavigationAndPreop } from './awake_sim_stages.mjs';
import { verifyTutorialWalkthrough } from './awake_sim_tutorial.mjs';
import { verifySubcorticalAndDebrief } from './awake_sim_debrief_stages.mjs';

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const offline = process.argv.includes('--offline');
const ciMode = process.argv.includes('--ci');
const out = path.resolve(arg('out') || 'output/awake-sim');
const screenshotsDir = path.resolve(arg('screenshots-dir') || out);
const targetDir = path.resolve(arg('dir') || 'dist/hodos-sim');

await mkdir(out, { recursive: true });
await mkdir(screenshotsDir, { recursive: true });

const report = {
  started: new Date().toISOString(),
  url: null,
  transport: offline ? 'local files' : 'http',
  renderer: null,
  checks: [],
  screenshots: [],
  errors: [],
  consoleErrors: [],
  failedRequests: [],
  passed: false,
};

let server = null;
let tempBuildDir = null;
let base = arg('url');
let localSite = null;
assert(!(offline && base), '--offline requires local build files');

const browser = await chromium.launch({
  headless: true,
  args: ciMode
    ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    : process.platform === 'darwin'
      ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
      : ['--enable-gpu', '--ignore-gpu-blocklist'],
});

try {
  if (!base) {
    const releaseExists = await stat(path.join(targetDir, 'release.json')).catch(() => null);
    let serveRoot = targetDir;
    if (!releaseExists?.isFile()) {
      tempBuildDir = await mkdtemp(path.join(os.tmpdir(), 'hodos-awake-sim-'));
      serveRoot = path.join(tempBuildDir, 'site');
      await buildHodos({ out: serveRoot });
    }
    if (offline) {
      localSite = await openBuiltSite(serveRoot);
      base = 'http://127.0.0.1';
    } else {
      server = await serveSite(serveRoot);
      base = `http://127.0.0.1:${server.address().port}`;
    }
  }
  report.url = `${base}/labs/awake-sim`;

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  if (localSite) await routeBuiltSite(context, base, localSite);
  const page = await context.newPage();
  page.setDefaultTimeout(30000);

  page.on('pageerror', (err) => report.errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') report.consoleErrors.push(msg.text());
  });
  page.on('response', (response) => {
    if (response.status() >= 400) report.failedRequests.push(`${response.url()} (HTTP ${response.status()})`);
  });
  page.on('requestfailed', (req) => {
    report.failedRequests.push(`${req.url()} (${req.failure()?.errorText || 'failed'})`);
  });

  const captureWindowScreenshot = createScreenshotter(screenshotsDir, report);

  await verifyNavigationAndPreop(page, { base, report, captureWindowScreenshot });
  const sites = await verifyCorticalMapping(page, { report, captureWindowScreenshot });
  await verifySubcorticalAndDebrief(page, { ...sites, base, out, report, captureWindowScreenshot });

  await verifyTutorialWalkthrough(page, { base, report });

  assert.deepEqual(report.errors, [], `Uncaught page errors: ${report.errors.join('; ')}`);
  assert.deepEqual(report.consoleErrors, [], `Console errors: ${report.consoleErrors.join('; ')}`);
  assert.deepEqual(report.failedRequests, [], `Failed requests: ${report.failedRequests.join('; ')}`);
  report.passed = true;
} catch (err) {
  report.passed = false;
  report.failure = err.stack || String(err);
  process.exitCode = 1;
} finally {
  await browser.close();
  server?.close();
  if (tempBuildDir) await rm(tempBuildDir, { recursive: true, force: true });
  report.finished = new Date().toISOString();
  await writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(
    JSON.stringify(
      {
        passed: report.passed,
        renderer: report.renderer,
        checks: report.checks.length,
        screenshots: report.screenshots.length,
        errors: report.errors.length,
        consoleErrors: report.consoleErrors.length,
        failedRequests: report.failedRequests.length,
        failure: report.failure,
      },
      null,
      2,
    ),
  );
}
