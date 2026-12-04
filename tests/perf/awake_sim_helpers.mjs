// Static Cloudflare-Pages-like server and Playwright/canvas helpers for tests/perf/awake_sim.mjs.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { PNG } from 'pngjs';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.bin': 'application/octet-stream',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon',
};

function parseHeaderRules(text) {
  const rules = [];
  let current = null;
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    if (!/^\s/.test(line)) {
      current = { pattern: line.trim(), ops: [] };
      rules.push(current);
      continue;
    }
    const entry = line.trim();
    if (entry.startsWith('! ')) {
      current.ops.push({ remove: entry.slice(2).trim().toLowerCase() });
    } else {
      const i = entry.indexOf(':');
      current.ops.push({ name: entry.slice(0, i).trim(), value: entry.slice(i + 1).trim() });
    }
  }
  return rules
    .filter((r) => r.pattern.startsWith('/'))
    .map((r) => ({
      ...r,
      re: new RegExp(`^${r.pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*')}$`),
    }));
}

export async function serveSite(root) {
  const rules = parseHeaderRules(await readFile(path.join(root, '_headers'), 'utf8'));
  const headersFor = (pathname) => {
    const map = new Map();
    for (const rule of rules) {
      if (!rule.re.test(pathname)) continue;
      for (const op of rule.ops) {
        if (op.remove) {
          for (const key of [...map.keys()]) {
            if (key.toLowerCase() === op.remove) map.delete(key);
          }
          continue;
        }
        const existing = [...map.keys()].find((k) => k.toLowerCase() === op.name.toLowerCase());
        if (existing) map.set(existing, `${map.get(existing)}, ${op.value}`);
        else map.set(op.name, op.value);
      }
    }
    return Object.fromEntries(map);
  };

  const findFile = async (pathname) => {
    const candidates = pathname.endsWith('/')
      ? [`${pathname}index.html`]
      : [pathname, `${pathname}.html`, `${pathname}/index.html`];
    for (const candidate of candidates) {
      const file = path.join(root, candidate);
      const info = await stat(file).catch(() => null);
      if (info?.isFile()) return { file, info };
    }
    return null;
  };

  const server = createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (pathname.split('/').includes('..')) {
        res.writeHead(400);
        res.end();
        return;
      }
      let found = await findFile(pathname);
      let status = 200;
      if (!found) {
        found = await findFile('/404.html');
        status = 404;
      }
      if (!found) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const { file, info } = found;
      const headers = {
        ...headersFor(pathname),
        'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
        'Accept-Ranges': 'bytes',
      };
      let start = 0;
      let end = info.size - 1;
      const range = status === 200 && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
      if (range && (range[1] || range[2])) {
        if (range[1] === '') start = Math.max(0, info.size - Number(range[2]));
        else {
          start = Number(range[1]);
          end = range[2] ? Math.min(Number(range[2]), info.size - 1) : info.size - 1;
        }
        if (start > end || start >= info.size) {
          res.writeHead(416, { 'Content-Range': `bytes */${info.size}` });
          res.end();
          return;
        }
        status = 206;
        headers['Content-Range'] = `bytes ${start}-${end}/${info.size}`;
      }
      headers['Content-Length'] = String(end - start + 1);
      res.writeHead(status, headers);
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      createReadStream(file, { start, end }).pipe(res);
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
  const buf = await page.screenshot({ clip: box });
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
