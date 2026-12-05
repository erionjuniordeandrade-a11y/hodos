// Zero-dependency deterministic QR Code generator (byte mode, versions 1-6, EC level L or M).
// Works offline in browsers and Node. Structure follows ISO/IEC 18004: finder, timing, alignment,
// format info (BCH 15,5), Reed-Solomon over GF(256)/0x11D, block interleave, 8 masks scored by penalty.

// Per version, per EC level: [dataCodewords, ecCodewordsPerBlock, blockCount]
const SPEC = {
  1: { L: [19, 7, 1], M: [16, 10, 1] },
  2: { L: [34, 10, 1], M: [28, 16, 1] },
  3: { L: [55, 15, 1], M: [44, 26, 1] },
  4: { L: [80, 20, 1], M: [64, 18, 2] },
  5: { L: [108, 26, 1], M: [86, 24, 2] },
  6: { L: [136, 18, 2], M: [108, 16, 4] },
};
const ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34] };
const FORMAT_BITS = { L: 1, M: 0 };
export const MIN_VERSION = 2;
export const MAX_VERSION = 6;

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11D; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();
const gmul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function rsGenerator(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) { next[j] ^= poly[j]; next[j + 1] ^= gmul(poly[j], EXP[i]); }
    poly = next;
  }
  return poly;
}

export function reedSolomonRemainder(data, degree) {
  const gen = rsGenerator(degree);
  const rem = new Array(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ rem.shift();
    rem.push(0);
    if (factor) for (let i = 0; i < degree; i++) rem[i] ^= gmul(gen[i + 1], factor);
  }
  return rem;
}

function utf8(text) { return Array.from(new TextEncoder().encode(String(text))); }

function buildDataCodewords(bytes, version, ecl) {
  const [dataCw] = SPEC[version][ecl];
  const bits = [];
  const push = (value, len) => { for (let i = len - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  push(0b0100, 4); push(bytes.length, 8);
  for (const b of bytes) push(b, 8);
  const capacity = dataCw * 8;
  push(0, Math.min(4, capacity - bits.length));
  while (bits.length % 8) bits.push(0);
  const out = [];
  for (let i = 0; i < bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xEC; out.length < dataCw; pad ^= 0xEC ^ 0x11) out.push(pad);
  return out;
}

function interleave(data, version, ecl) {
  const [dataCw, ecPer, blocks] = SPEC[version][ecl];
  const per = dataCw / blocks;
  const dBlocks = [], eBlocks = [];
  for (let b = 0; b < blocks; b++) {
    const d = data.slice(b * per, (b + 1) * per);
    dBlocks.push(d); eBlocks.push(reedSolomonRemainder(d, ecPer));
  }
  const out = [];
  for (let i = 0; i < per; i++) for (const d of dBlocks) out.push(d[i]);
  for (let i = 0; i < ecPer; i++) for (const e of eBlocks) out.push(e[i]);
  return out;
}

function makeGrid(version) {
  const size = 17 + 4 * version;
  const modules = Array.from({ length: size }, () => new Array(size).fill(0));
  const fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, dark) => { modules[y][x] = dark ? 1 : 0; fn[y][x] = true; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const finder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      set(x, y, d !== 2 && d !== 4);
    }
  };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  const pos = ALIGN[version];
  for (const cy of pos) for (const cx of pos) {
    if ((cx === 6 && cy === 6) || (cx === 6 && cy === size - 7) || (cx === size - 7 && cy === 6)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  return { size, modules, fn, set };
}

function formatBits(ecl, mask) {
  const data = (FORMAT_BITS[ecl] << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}

function drawFormat(g, ecl, mask) {
  const bits = formatBits(ecl, mask), bit = (i) => ((bits >>> i) & 1) !== 0, { size } = g;
  const set = (x, y, dark) => { g.modules[y][x] = dark ? 1 : 0; g.fn[y][x] = true; };
  for (let i = 0; i <= 5; i++) set(8, i, bit(i));
  set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
  set(8, size - 8, true);
}

function placeCodewords(g, codewords) {
  const { size, modules, fn } = g;
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, upward = ((right + 1) & 2) === 0, y = upward ? size - 1 - vert : vert;
      if (!fn[y][x] && i < codewords.length * 8) { modules[y][x] = (codewords[i >>> 3] >>> (7 - (i & 7))) & 1; i++; }
    }
  }
}

const MASKS = [
  (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];
function applyMask(g, mask) {
  for (let y = 0; y < g.size; y++) for (let x = 0; x < g.size; x++) if (!g.fn[y][x] && MASKS[mask](x, y)) g.modules[y][x] ^= 1;
}

function penalty(m) {
  const n = m.length; let score = 0, dark = 0;
  const lines = [];
  for (let y = 0; y < n; y++) { lines.push(m[y]); lines.push(m.map((row) => row[y])); }
  const A = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0], B = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= n; i++) {
      if (i < n && line[i] === line[i - 1]) run++; else { if (run >= 5) score += 3 + run - 5; run = 1; }
    }
    for (let i = 0; i + 11 <= n; i++) {
      let a = true, b = true;
      for (let k = 0; k < 11; k++) { if (line[i + k] !== A[k]) a = false; if (line[i + k] !== B[k]) b = false; }
      if (a || b) score += 40;
    }
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    dark += m[y][x];
    if (x + 1 < n && y + 1 < n && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) score += 3;
  }
  const total = n * n;
  score += Math.max(0, Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
  return score;
}

/** Build the module matrix. Chooses the smallest version in 2..6, trying EC M first, then L. */
export function generateQrMatrix(text, { ecl } = {}) {
  const bytes = utf8(text);
  const levels = ecl ? [ecl] : ['M', 'L'];
  for (const level of levels) {
    for (let version = MIN_VERSION; version <= MAX_VERSION; version++) {
      const [dataCw] = SPEC[version][level];
      if (bytes.length + 2 > dataCw) continue;
      const codewords = interleave(buildDataCodewords(bytes, version, level), version, level);
      const base = makeGrid(version);
      drawFormat(base, level, 0);
      placeCodewords(base, codewords);
      let best = null;
      for (let mask = 0; mask < 8; mask++) {
        const g = { ...base, modules: base.modules.map((r) => r.slice()) };
        applyMask(g, mask); drawFormat(g, level, mask);
        const p = penalty(g.modules);
        if (!best || p < best.p) best = { p, mask, g };
      }
      const size = best.g.size, flat = new Uint8Array(size * size);
      best.g.modules.forEach((row, y) => row.forEach((v, x) => { flat[y * size + x] = v; }));
      return { size, modules: flat, version, ecl: level, mask: best.mask, byteLength: bytes.length };
    }
  }
  throw new RangeError(`Text of ${bytes.length} bytes does not fit a version ${MIN_VERSION}-${MAX_VERSION} QR code`);
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Crisp, style-free SVG markup. One path of unit squares plus a white backing rect. */
export function renderQrSvgMarkup(text, { quiet = 4, label = 'QR code' } = {}) {
  const { size, modules } = generateQrMatrix(text);
  const dim = size + quiet * 2;
  let d = '';
  for (let y = 0; y < size; y++) {
    let x = 0;
    while (x < size) {
      if (!modules[y * size + x]) { x++; continue; }
      let run = 0;
      while (x + run < size && modules[y * size + x + run]) run++;
      d += `M${x + quiet} ${y + quiet}h${run}v1h-${run}z`;
      x += run;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" role="img" aria-label="${esc(label)}" shape-rendering="crispEdges">`
    + `<rect width="${dim}" height="${dim}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
