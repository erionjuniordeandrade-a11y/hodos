// Static Cloudflare-Pages-like server and Playwright/canvas helpers for tests/perf/awake_sim.mjs.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { openBuiltSite } from './built_site.mjs';
import path from 'node:path';
import { PNG } from 'pngjs';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function serveSite(root) {
  const resolveAsset = await openBuiltSite(root);
  const server = createServer(async (req, res) => {
    try {
      const { status, headers, file, start, end } = await resolveAsset(req.url, req.headers.range);
      res.writeHead(status, headers);
      if (req.method === 'HEAD' || !file || end < start) res.end();
      else createReadStream(file, { start, end }).pipe(res);
    } catch (err) {
      res.writeHead(500);
      res.end(String(err));
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server;
}

export const nextFrames = (page, count = 3) =>
  page.evaluate(
    (n) =>
      new Promise((resolve) => {
        let i = 0;
        const step = () => {
          i += 1;
          if (i >= n) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    count,
  );

export async function measureCanvasStats(page, selector, { minWidth = 40, minHeight = 40 } = {}) {
  const box = await page.locator(selector).boundingBox();
  assert(
    box && box.width >= minWidth && box.height >= minHeight,
    `Expected non-empty box (>=${minWidth}x${minHeight}) for ${selector}: ${JSON.stringify(box)}`,
  );
  const buf = await page.locator(selector).screenshot();
  const png = PNG.sync.read(buf);
  const buckets = new Set();
  let nonDarkPixels = 0;
  let chromaticPixels = 0;
  for (let i = 0; i < png.data.length; i += 16) {
    const r = png.data[i];
    const g = png.data[i + 1];
    const b = png.data[i + 2];
    buckets.add(`${r >> 4},${g >> 4},${b >> 4}`);
    if (r + g + b > 75) nonDarkPixels++;
    if (Math.max(r, g, b) - Math.min(r, g, b) > 24) chromaticPixels++;
  }
  return {
    width: Math.round(box.width),
    height: Math.round(box.height),
    colorBuckets: buckets.size,
    nonDarkPixels,
    chromaticPixels,
  };
}

export async function setRangeValue(page, selector, value) {
  await page.locator(selector).evaluate((el, val) => {
    el.value = String(val);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

export function createScreenshotter(screenshotsDir, report) {
  return async function captureWindowScreenshot(page, filename, description) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await nextFrames(page, 6);
    const fullPath = path.join(screenshotsDir, filename);
    await page.screenshot({ path: fullPath, fullPage: false });
    report.screenshots.push({ path: fullPath, description });
    return fullPath;
  };
}

export async function triggerAfterdischarge(page, point) {
  await page.locator('.sim-tool-btn[data-tool="bipolar"]').click();
  await page.locator('#stimModePenfield').click();
  await setRangeValue(page, '#stimAmplitude', 6.0);
  await page.locator('#stimDurationSelect').selectOption('5.5');
  for (let attempt = 0; attempt < 6; attempt++) {
    await page.evaluate(
      (pt) => window.__awakeSimTest.simulateClickAtWorldPoint(pt, { durationSec: 5.5, surface: 'cortical' }),
      point,
    );
    const s = await page.evaluate(() => window.__awakeSimTest.simState);
    if (s === 'AFTERDISCHARGE') return true;
    if (s === 'RESPONSE_WINDOW') {
      await page.evaluate(() => window.__awakeSimTest.dispatch({ type: 'FINISH_RESPONSE_WINDOW' }));
    }
  }
  return false;
}
