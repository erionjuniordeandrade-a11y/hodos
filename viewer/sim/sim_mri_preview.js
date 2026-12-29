// Pre-Op T1 MRI tri-planar slice decoder and canvas renderer grounded in Hodos's shipped
// MNI152NLin2009aAsym T1 volume (viewer/atlas/template-t1.json + template-t1.bin).
// Radiological convention matches viewer/atlas_slice.js:
//   - Axial:    normal=z (2), u=x (0, uSign=-1: R left, L right), v=y (1, vSign=+1: A top, P bottom)
//   - Coronal:  normal=y (1), u=x (0, uSign=-1: R left, L right), v=z (2, vSign=+1: S top, I bottom)
//   - Sagittal: normal=x (0), u=y (1, uSign=-1: A left, P right), v=z (2, vSign=+1: S top, I bottom)

export const MRI_PREVIEW_LEGEND =
  'Reference MNI152 T1w with illustrative lesion overlay · Left = Subject Right (AX/COR) · Solid = core · Dashed = margin';

const MRI_AXES = Object.freeze({
  axial: Object.freeze({
    id: 'axial',
    shortLabel: 'AX',
    label: 'Axial',
    normal: 2,
    u: 0,
    v: 1,
    uSign: -1,
    vSign: 1,
    coordinate: 'Z',
    edges: Object.freeze(['R', 'L', 'A', 'P']),
  }),
  coronal: Object.freeze({
    id: 'coronal',
    shortLabel: 'COR',
    label: 'Coronal',
    normal: 1,
    u: 0,
    v: 2,
    uSign: -1,
    vSign: 1,
    coordinate: 'Y',
    edges: Object.freeze(['R', 'L', 'S', 'I']),
  }),
  sagittal: Object.freeze({
    id: 'sagittal',
    shortLabel: 'SAG',
    label: 'Sagittal',
    normal: 0,
    u: 1,
    v: 2,
    uSign: -1,
    vSign: 1,
    coordinate: 'X',
    edges: Object.freeze(['A', 'P', 'S', 'I']),
  }),
});

/**
 * Parse and validate Hodos's template-t1.json header metadata.
 */
export function parseT1Header(t1Json) {
  if (!t1Json || typeof t1Json !== 'object') {
    throw new Error('Invalid T1 header: expected object');
  }
  const dims = t1Json.dims;
  const origin = t1Json.origin_mm ?? t1Json.origin;
  const spacing = Number(t1Json.resolution_mm ?? t1Json.spacing ?? 1);

  if (
    !Array.isArray(dims) ||
    dims.length !== 3 ||
    !dims.every((d) => Number.isInteger(d) && d > 0)
  ) {
    throw new Error('Invalid T1 header: dims must be 3 positive integers');
  }
  if (
    !Array.isArray(origin) ||
    origin.length !== 3 ||
    !origin.every((o) => typeof o === 'number' && Number.isFinite(o))
  ) {
    throw new Error('Invalid T1 header: origin_mm must be 3 finite numbers');
  }
  if (!(Number.isFinite(spacing) && spacing > 0)) {
    throw new Error('Invalid T1 header: resolution_mm must be positive');
  }

  return Object.freeze({
    template: String(t1Json.template ?? 'MNI152NLin2009aAsym'),
    dims: Object.freeze([...dims]),
    origin: Object.freeze([...origin]),
    origin_mm: Object.freeze([...origin]),
    spacing,
    resolution_mm: spacing,
    byteLength: dims[0] * dims[1] * dims[2],
    window: t1Json.window ? Object.freeze({ ...t1Json.window }) : null,
  });
}

function toUint8Volume(t1Volume) {
  if (t1Volume instanceof Uint8Array) return t1Volume;
  if (t1Volume instanceof ArrayBuffer) return new Uint8Array(t1Volume);
  if (ArrayBuffer.isView(t1Volume)) {
    return new Uint8Array(t1Volume.buffer, t1Volume.byteOffset, t1Volume.byteLength);
  }
  if (t1Volume && t1Volume.data) return toUint8Volume(t1Volume.data);
  throw new Error('extractMriSlice requires a Uint8Array or ArrayBuffer volume');
}

/**
 * Extract one radiological 2D grayscale slice from the 3D uint8 T1 volume at `worldPoint3`
 * (pure, zero-DOM, Node-testable).
 *
 * @param {Uint8Array|ArrayBuffer} t1Volume
 * @param {object} t1Json Raw template-t1.json or parsed header
 * @param {'axial'|'coronal'|'sagittal'} axis
 * @param {[number, number, number]} worldPoint3 MNI [x, y, z] mm
 * @param {number} [tumorRadiusMm=12]
 * @returns {{ axis: string, shortLabel: string, coordinate: string, coordMm: number, edges: readonly string[], width: number, height: number, pixels: Uint8Array, crosshair: { u: number, v: number }, tumorOverlay: { u: number, v: number, radiusPx: number } }}
 */
export function extractMriSlice(t1Volume, t1Json, axis, worldPoint3, tumorRadiusMm = 12) {
  const axisSpec = MRI_AXES[axis];
  if (!axisSpec) {
    throw new Error(`Unsupported MRI slice axis: ${axis}`);
  }
  const header = t1Json?.byteLength && t1Json?.origin ? t1Json : parseT1Header(t1Json);
  const data = toUint8Volume(t1Volume);
  if (data.byteLength < header.byteLength) {
    throw new Error(
      `T1 volume byteLength (${data.byteLength}) smaller than header expectation (${header.byteLength})`,
    );
  }
  if (
    !Array.isArray(worldPoint3) ||
    worldPoint3.length !== 3 ||
    !worldPoint3.every((c) => typeof c === 'number' && Number.isFinite(c))
  ) {
    throw new Error('extractMriSlice requires worldPoint3 [x, y, z]');
  }

  const { dims, origin, spacing } = header;
  const n = axisSpec.normal;
  const width = dims[axisSpec.u];
  const height = dims[axisSpec.v];
  const pixels = new Uint8Array(width * height);
  const stride = [1, dims[0], dims[0] * dims[1]];

  const sliceCoordF = (worldPoint3[n] - origin[n]) / spacing;
  if (sliceCoordF > -1 && sliceCoordF < dims[n]) {
    const k0 = Math.floor(sliceCoordF);
    const w = sliceCoordF - k0;
    const strideU = stride[axisSpec.u];
    const strideV = stride[axisSpec.v];
    const strideN = stride[n];
    const loValid = k0 >= 0 && k0 < dims[n];
    const hiValid = k0 + 1 >= 0 && k0 + 1 < dims[n];

    for (let row = 0; row < height; row++) {
      const j = axisSpec.vSign > 0 ? height - 1 - row : row;
      const rowBase = j * strideV;
      const outRow = row * width;
      for (let col = 0; col < width; col++) {
        const i = axisSpec.uSign < 0 ? width - 1 - col : col;
        const base = i * strideU + rowBase;
        const lo = loValid ? data[base + k0 * strideN] : 0;
        const hi = hiValid ? data[base + (k0 + 1) * strideN] : 0;
        pixels[outRow + col] = Math.round(lo + (hi - lo) * w);
      }
    }
  }

  // World point -> pixel (u = screen col, v = screen row)
  const uVox = (worldPoint3[axisSpec.u] - origin[axisSpec.u]) / spacing;
  const vVox = (worldPoint3[axisSpec.v] - origin[axisSpec.v]) / spacing;
  const uPx = axisSpec.uSign < 0 ? width - 1 - uVox : uVox;
  const vPx = axisSpec.vSign > 0 ? height - 1 - vVox : vVox;

  const crosshair = {
    u: +Math.max(0, Math.min(width - 1, uPx)).toFixed(2),
    v: +Math.max(0, Math.min(height - 1, vPx)).toFixed(2),
  };
  const radiusPx = +(Math.max(1, Number(tumorRadiusMm) || 12) / spacing).toFixed(2);

  return {
    axis: axisSpec.id,
    shortLabel: axisSpec.shortLabel,
    coordinate: axisSpec.coordinate,
    coordMm: Math.round(worldPoint3[n]),
    edges: axisSpec.edges,
    width,
    height,
    pixels,
    crosshair,
    tumorOverlay: {
      u: crosshair.u,
      v: crosshair.v,
      radiusPx,
    },
  };
}

/**
 * Fetch Hodos's shipped T1 template JSON + binary volume in the browser.
 * Handles URL resolution against document.baseURI and degrades gracefully if fetch fails.
 */
async function fetchDecompressedGzip(gzUrl) {
  if (typeof globalThis.DecompressionStream !== 'function') return null;
  try {
    const res = await fetch(gzUrl);
    if (!res.ok || !res.body) return null;
    const stream = res.body.pipeThrough(new globalThis.DecompressionStream('gzip'));
    const ab = await new Response(stream).arrayBuffer();
    return new Uint8Array(ab);
  } catch {
    return null;
  }
}

/**
 * Fetch Hodos's shipped MNI152 T1 template JSON + binary volume in the browser.
 * Prefers gzipped template-t1.bin.gz (1.6 MB) via native DecompressionStream, falling back
 * to uncompressed template-t1.bin if unavailable. Degrades gracefully on fetch failure.
 */
export async function loadT1Template(assetBaseUrl = './atlas/') {
  try {
    let jsonUrl;
    let gzUrl;
    let binUrl;
    if (typeof globalThis.document !== 'undefined' && globalThis.document?.baseURI) {
      const base = new URL(assetBaseUrl, globalThis.document.baseURI);
      jsonUrl = new URL('template-t1.json', base).toString();
      gzUrl = new URL('template-t1.bin.gz', base).toString();
      binUrl = new URL('template-t1.bin', base).toString();
    } else {
      const prefix = String(assetBaseUrl || './atlas/').replace(/\/?$/, '/');
      jsonUrl = `${prefix}template-t1.json`;
      gzUrl = `${prefix}template-t1.bin.gz`;
      binUrl = `${prefix}template-t1.bin`;
    }

    const [jsonRes, gzVolume] = await Promise.all([fetch(jsonUrl), fetchDecompressedGzip(gzUrl)]);
    if (!jsonRes.ok) {
      throw new Error(`T1 header fetch failed (${jsonRes.status})`);
    }
    const json = await jsonRes.json();
    const header = parseT1Header(json);

    let volume = gzVolume;
    if (!volume || volume.byteLength < header.byteLength) {
      const binRes = await fetch(binUrl);
      if (!binRes.ok) {
        throw new Error(`T1 binary fetch failed (${binRes.status})`);
      }
      volume = new Uint8Array(await binRes.arrayBuffer());
    }
    if (volume.byteLength < header.byteLength) {
      throw new Error('Incomplete template-t1.bin payload');
    }
    return { ok: true, header, json, volume };
  } catch (error) {
    return {
      ok: false,
      header: null,
      json: null,
      volume: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function drawFallbackSlice(canvas, label) {
  if (!canvas || typeof canvas.getContext !== 'function') return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.clientWidth || canvas.width || 120;
  const h = canvas.clientHeight || canvas.height || 120;
  canvas.width = w;
  canvas.height = h;
  ctx.fillStyle = '#07111a';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
  ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(label, 6, 14);
  ctx.font = '500 9px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText('T1 unavailable', 6, h - 8);
}

function paintSliceOnCanvas(canvas, slice, { highRes = false, coreRadiusRatio = 0.67, pathology = null } = {}) {
  if (!canvas || typeof canvas.getContext !== 'function') return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.max(1, Math.min(2, Number(globalThis.window?.devicePixelRatio) || 1));
  const fallbackDim = highRes ? 320 : 128;
  const cssW = Math.max(96, canvas.clientWidth || canvas.width || fallbackDim);
  const cssH = Math.max(96, canvas.clientHeight || canvas.height || fallbackDim);
  const isLarge = Boolean(highRes || Math.min(cssW, cssH) >= 220);
  const targetW = Math.round(cssW * dpr);
  const targetH = Math.round(cssH * dpr);
  if (canvas.width !== targetW) canvas.width = targetW;
  if (canvas.height !== targetH) canvas.height = targetH;
  if (typeof ctx.setTransform === 'function') {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  ctx.fillStyle = '#050b12';
  ctx.fillRect(0, 0, cssW, cssH);

  // Reserve a clean inner margin on high-res lightbox planes for 4-edge anatomical labels
  const inset = isLarge ? 16 : 2;
  const availW = Math.max(40, cssW - inset * 2);
  const availH = Math.max(40, cssH - inset * 2);
  const scale = Math.min(availW / slice.width, availH / slice.height);
  const drawW = slice.width * scale;
  const drawH = slice.height * scale;
  const ox = (cssW - drawW) * 0.5;
  const oy = (cssH - drawH) * 0.5;

  // Rasterize grayscale uint8 pixels onto an offscreen canvas with smooth high-res scaling
  const doc = globalThis.document;
  if (doc && typeof doc.createElement === 'function') {
    const off = doc.createElement('canvas');
    off.width = slice.width;
    off.height = slice.height;
    const octx = off.getContext('2d');
    if (octx && typeof octx.createImageData === 'function') {
      const img = octx.createImageData(slice.width, slice.height);
      const rgba = img.data;
      const src = slice.pixels;
      for (let i = 0, p = 0; i < src.length; i++, p += 4) {
        const v = src[i];
        const lifted = v > 8 ? Math.min(255, Math.round(v * 1.08)) : v;
        rgba[p] = lifted;
        rgba[p + 1] = lifted;
        rgba[p + 2] = Math.min(255, Math.round(lifted * 1.02));
        rgba[p + 3] = 255;
      }
      octx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(off, ox, oy, drawW, drawH);
    }
  }

  // Soft translucent T2/FLAIR-like glioma contour overlay
  const cx = ox + slice.tumorOverlay.u * scale;
  const cy = oy + slice.tumorOverlay.v * scale;
  const rPx = Math.max(4, slice.tumorOverlay.radiusPx * scale);
  const corePx = Math.max(2.5, rPx * coreRadiusRatio);

  if (typeof ctx.createRadialGradient === 'function') {
    const grad = ctx.createRadialGradient(cx, cy, corePx * 0.15, cx, cy, rPx * 1.12);
    grad.addColorStop(0, 'rgba(251, 191, 36, 0.40)');
    grad.addColorStop(0.62, 'rgba(245, 158, 11, 0.22)');
    grad.addColorStop(1, 'rgba(245, 158, 11, 0.0)');
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = 'rgba(245, 158, 11, 0.28)';
  }
  ctx.beginPath();
  ctx.arc(cx, cy, rPx * 1.08, 0, Math.PI * 2);
  ctx.fill();

  // Solid inner tumor core contour ring
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.78)';
  ctx.lineWidth = isLarge ? 1.5 : 1.0;
  ctx.beginPath();
  ctx.arc(cx, cy, corePx, 0, Math.PI * 2);
  ctx.stroke();

  if (pathology?.grade === 'high') {
    // Illustrative high-grade look: edema halo, dark necrotic centre, bright enhancing rim.
    ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.beginPath();
    ctx.arc(cx, cy, rPx * 1.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(5, 11, 18, 0.82)';
    ctx.beginPath();
    ctx.arc(cx, cy, corePx * 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.86)';
    ctx.lineWidth = isLarge ? 3.5 : 2.25;
    ctx.beginPath();
    ctx.arc(cx, cy, corePx * 0.8, 0, Math.PI * 2);
    ctx.stroke();
  } else if (pathology?.grade === 'recurrent') {
    // Illustrative redo look: the earlier cavity, dark with a thin grey scar rim.
    ctx.fillStyle = 'rgba(5, 11, 18, 0.78)';
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.8)';
    ctx.lineWidth = isLarge ? 1.5 : 1;
    ctx.beginPath();
    ctx.arc(cx, cy, corePx * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Crisp dashed outer diffuse infiltration contour ring
  ctx.save?.();
  ctx.setLineDash?.(isLarge ? [5, 3] : [3, 2]);
  ctx.strokeStyle = 'rgba(252, 211, 77, 0.92)';
  ctx.lineWidth = isLarge ? 1.75 : 1.25;
  ctx.beginPath();
  ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore?.();

  // Subtle amber crosshair with center gap so tumor stays unobstructed
  const gap = Math.max(5, rPx * 0.45);
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
  ctx.lineWidth = isLarge ? 1.1 : 0.9;
  ctx.beginPath();
  ctx.moveTo(ox, cy);
  ctx.lineTo(Math.max(ox, cx - gap), cy);
  ctx.moveTo(Math.min(ox + drawW, cx + gap), cy);
  ctx.lineTo(ox + drawW, cy);
  ctx.moveTo(cx, oy);
  ctx.lineTo(cx, Math.max(oy, cy - gap));
  ctx.moveTo(cx, Math.min(oy + drawH, cy + gap));
  ctx.lineTo(cx, oy + drawH);
  ctx.stroke();

  // Clinical plane & MNI coordinate badges scaled cleanly for thumbnail vs lightbox
  const badgeFont = isLarge ? 12 : 9.5;
  const metaFont = isLarge ? 11 : 8.5;
  const padX = isLarge ? 8 : 5;
  const topY = isLarge ? 15 : 12;

  ctx.font = `700 ${badgeFont}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillStyle = '#fcd34d';
  ctx.fillText(slice.shortLabel, padX, topY);

  const sign = slice.coordMm > 0 ? '+' : '';
  const mmText = isLarge
    ? `${slice.coordinate} ${sign}${slice.coordMm} mm`
    : `${slice.coordinate} ${sign}${slice.coordMm}`;
  ctx.font = `500 ${metaFont}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
  ctx.fillText(mmText, Math.max(32, cssW - mmText.length * (isLarge ? 6.8 : 5.4) - padX), topY);

  // Radiological orientation edges (L/R always; plus top/bottom A/P or S/I in lightbox view)
  ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
  if (isLarge) {
    ctx.fillText(slice.edges[0], padX, cssH * 0.5 + 4);
    ctx.fillText(slice.edges[1], cssW - padX - 8, cssH * 0.5 + 4);
    ctx.fillText(slice.edges[2], cssW * 0.5 - 4, topY);
    ctx.fillText(slice.edges[3], cssW * 0.5 - 4, cssH - 6);
  } else {
    ctx.fillText(slice.edges[0], 4, cssH - 4);
    ctx.fillText(slice.edges[1], cssW - 10, cssH - 4);
  }
}

/**
 * Render tri-planar Pre-Op T1 MRI slices centered on `scenario.tumor_mesh.center`
 * onto `{ axialCanvas, coronalCanvas, sagittalCanvas }` (supports `highRes: true` for lightbox).
 */
export function renderTumorMriSlices(
  t1Data,
  scenario,
  { axialCanvas, coronalCanvas, sagittalCanvas, highRes = false } = {},
) {
  const targets = [
    { axis: 'axial', label: 'AX', canvas: axialCanvas },
    { axis: 'coronal', label: 'COR', canvas: coronalCanvas },
    { axis: 'sagittal', label: 'SAG', canvas: sagittalCanvas },
  ];

  const center = scenario?.tumor_mesh?.center;
  const radiusMm = scenario?.tumor_mesh?.radiusMm ?? 12;
  const hasVolume = Boolean(t1Data?.volume && (t1Data?.header || t1Data?.json) && Array.isArray(center));

  if (!hasVolume) {
    for (const t of targets) {
      drawFallbackSlice(t.canvas, t.label);
    }
    return { rendered: false, slices: null, legend: MRI_PREVIEW_LEGEND };
  }

  const meta = t1Data.header ?? t1Data.json;
  const slices = {};
  for (const t of targets) {
    const slice = extractMriSlice(t1Data.volume, meta, t.axis, center, radiusMm);
    slices[t.axis] = slice;
    if (t.canvas) {
      paintSliceOnCanvas(t.canvas, slice, { highRes, pathology: scenario.pathology });
    }
  }
  return { rendered: true, slices, legend: MRI_PREVIEW_LEGEND };
}
