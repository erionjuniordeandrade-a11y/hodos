// Serve the same local release and Pages headers to HTTP and in-memory browser tests.
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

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

export async function openBuiltSite(root) {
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

  return async function resolveAsset(requestUrl, rangeHeader) {
    const pathname = decodeURIComponent(new URL(requestUrl, 'http://localhost').pathname);
    if (pathname.includes('\\') || pathname.split('/').includes('..')) throw Error('Invalid asset path');
    const found = await findFile(pathname);
    const { file, info } = found || await findFile('/404.html');
    const headers = {
      ...headersFor(pathname),
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Accept-Ranges': 'bytes',
    };
    let status = found ? 200 : 404;
    let start = 0;
    let end = info.size - 1;
    const range = found && /^bytes=(\d*)-(\d*)$/.exec(rangeHeader || '');
    if (range && (range[1] || range[2])) {
      start = range[1] ? Number(range[1]) : Math.max(0, info.size - Number(range[2]));
      if (range[1] && range[2]) end = Math.min(Number(range[2]), end);
      if (start > end || start >= info.size) {
        return { status: 416, headers: { 'Content-Range': `bytes */${info.size}` } };
      }
      status = 206;
      headers['Content-Range'] = `bytes ${start}-${end}/${info.size}`;
    }
    headers['Content-Length'] = String(end - start + 1);
    return { status, headers, file, start, end };
  };
}

export async function localAssetResponse(resolveAsset, url, range) {
  const { status, headers, file, start, end } = await resolveAsset(url, range);
  const body = file ? (await readFile(file)).subarray(start, end + 1) : Buffer.alloc(0);
  return { status, headers, body };
}

export async function routeBuiltSite(context, origin, resolveAsset) {
  await context.route(origin + '/**', async route => {
    const request = route.request();
    const response = await localAssetResponse(resolveAsset, request.url(), request.headers().range);
    await route.fulfill(response);
  });
}
