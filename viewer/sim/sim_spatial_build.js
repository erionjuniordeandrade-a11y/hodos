// Decoding and 3D flat-grid spatial hash builder for Hodos HCP1065 tract streamlines.
// Pure browser-native ESM; zero DOM dependencies.

export const DEFAULT_CELL_SIZE_MM = 5;
const CELL_BIAS = 512;
const CELL_MASK = 0x3ff; // 10 bits per axis -> [-512, 511] cells (~[-2560, 2555] mm at 5 mm)

/** Normalize a 3D point from [x, y, z] or { x, y, z } into numeric tuple. */
export function normalizePoint3(point) {
  if (Array.isArray(point) && point.length >= 3) {
    const x = Number(point[0]);
    const y = Number(point[1]);
    const z = Number(point[2]);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      return [x, y, z];
    }
  } else if (point && typeof point === 'object') {
    const x = Number(point.x);
    const y = Number(point.y);
    const z = Number(point.z);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      return [x, y, z];
    }
  }
  throw new TypeError('Expected point3 as [x, y, z] or { x, y, z } with finite coordinates');
}

/** Squared Euclidean distance from point (px, py, pz) to segment AB. */
export function pointToSegmentDistanceSq(ax, ay, az, bx, by, bz, px, py, pz) {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const len2 = dx * dx + dy * dy + dz * dz;
  let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / len2 : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const ex = ax + t * dx - px;
  const ey = ay + t * dy - py;
  const ez = az + t * dz - pz;
  return ex * ex + ey * ey + ez * ez;
}

/** Squared distance from point (px, py, pz) to axis-aligned bounding box [minX..maxZ]. */
export function pointToAabbDistanceSq(minX, minY, minZ, maxX, maxY, maxZ, px, py, pz) {
  const dx = px < minX ? minX - px : px > maxX ? px - maxX : 0;
  const dy = py < minY ? minY - py : py > maxY ? py - maxY : 0;
  const dz = pz < minZ ? minZ - pz : pz > maxZ ? pz - maxZ : 0;
  return dx * dx + dy * dy + dz * dz;
}

export function packCellKey(cx, cy, cz) {
  return ((cx + CELL_BIAS) & CELL_MASK) |
    (((cy + CELL_BIAS) & CELL_MASK) << 10) |
    (((cz + CELL_BIAS) & CELL_MASK) << 20);
}

function toByteSlice(bin) {
  if (bin instanceof ArrayBuffer) {
    return { buffer: bin, byteOffset: 0, byteLength: bin.byteLength };
  }
  if (ArrayBuffer.isView(bin)) {
    return { buffer: bin.buffer, byteOffset: bin.byteOffset, byteLength: bin.byteLength };
  }
  throw new TypeError('tractsBinBuffer must be an ArrayBuffer or ArrayBufferView (e.g. Uint8Array)');
}

/**
 * Decode selected bundles from Hodos tracts.json + tracts.bin into flat typed arrays.
 * Supports ArrayBuffer or Uint8Array/Buffer views.
 */
export function decodeTractBundles(tractsJson, tractsBinBuffer, tractIdsFilter = null) {
  if (!tractsJson || !Array.isArray(tractsJson.bundles)) {
    throw new TypeError('tractsJson must contain a bundles array');
  }
  const { buffer, byteOffset, byteLength } = toByteSlice(tractsBinBuffer);
  const scale = Number(tractsJson.scale) > 0 ? Number(tractsJson.scale) : 100;
  const invScale = 1 / scale;

  let filterSet = null;
  if (tractIdsFilter instanceof Set) {
    filterSet = tractIdsFilter;
  } else if (Array.isArray(tractIdsFilter)) {
    filterSet = new Set(tractIdsFilter);
  }

  const selectedBundles = filterSet
    ? tractsJson.bundles.filter((b) => filterSet.has(b.id))
    : tractsJson.bundles;

  let totalLines = 0;
  let totalPoints = 0;
  let totalSegments = 0;
  for (const meta of selectedBundles) {
    const { offset, lines, points_per_line: ppl, bytes } = meta;
    if (
      ![offset, lines, ppl, bytes].every(Number.isSafeInteger) ||
      offset < 0 ||
      lines < 1 ||
      ppl < 2 ||
      bytes !== lines * ppl * 6 ||
      offset + bytes > byteLength
    ) {
      throw new Error(`Invalid tract bundle layout for "${meta.id}"`);
    }
    totalLines += lines;
    totalPoints += lines * ppl;
    totalSegments += lines * (ppl - 1);
  }

  const points = new Float32Array(totalPoints * 3);
  const lineStart = new Uint32Array(totalLines + 1);
  const lineBundle = new Uint16Array(totalLines);
  const lineBounds = new Float32Array(totalLines * 6);
  const segPointStart = new Uint32Array(totalSegments);
  const segLine = new Uint32Array(totalSegments);
  const bundleBounds = new Float32Array(selectedBundles.length * 6);
  const bundles = [];
  const bundleIndexById = new Map();

  const view = new DataView(buffer, byteOffset, byteLength);
  let lineIdx = 0;
  let pointIdx = 0;
  let segIdx = 0;

  for (let bIdx = 0; bIdx < selectedBundles.length; bIdx++) {
    const meta = selectedBundles[bIdx];
    const { id, group, offset, lines, points_per_line: ppl } = meta;
    const firstLine = lineIdx;
    bundleIndexById.set(id, bIdx);

    let bMinX = Infinity, bMinY = Infinity, bMinZ = Infinity;
    let bMaxX = -Infinity, bMaxY = -Infinity, bMaxZ = -Infinity;

    let cursor = offset;
    for (let l = 0; l < lines; l++) {
      lineStart[lineIdx] = pointIdx;
      lineBundle[lineIdx] = bIdx;

      let lMinX = Infinity, lMinY = Infinity, lMinZ = Infinity;
      let lMaxX = -Infinity, lMaxY = -Infinity, lMaxZ = -Infinity;

      for (let p = 0; p < ppl; p++) {
        const x = view.getInt16(cursor, true) * invScale;
        const y = view.getInt16(cursor + 2, true) * invScale;
        const z = view.getInt16(cursor + 4, true) * invScale;
        cursor += 6;

        const base = pointIdx * 3;
        points[base] = x;
        points[base + 1] = y;
        points[base + 2] = z;

        if (x < lMinX) lMinX = x;
        if (y < lMinY) lMinY = y;
        if (z < lMinZ) lMinZ = z;
        if (x > lMaxX) lMaxX = x;
        if (y > lMaxY) lMaxY = y;
        if (z > lMaxZ) lMaxZ = z;

        if (p < ppl - 1) {
          segPointStart[segIdx] = pointIdx;
          segLine[segIdx] = lineIdx;
          segIdx++;
        }
        pointIdx++;
      }

      const lb = lineIdx * 6;
      lineBounds[lb] = lMinX;
      lineBounds[lb + 1] = lMinY;
      lineBounds[lb + 2] = lMinZ;
      lineBounds[lb + 3] = lMaxX;
      lineBounds[lb + 4] = lMaxY;
      lineBounds[lb + 5] = lMaxZ;

      if (lMinX < bMinX) bMinX = lMinX;
      if (lMinY < bMinY) bMinY = lMinY;
      if (lMinZ < bMinZ) bMinZ = lMinZ;
      if (lMaxX > bMaxX) bMaxX = lMaxX;
      if (lMaxY > bMaxY) bMaxY = lMaxY;
      if (lMaxZ > bMaxZ) bMaxZ = lMaxZ;

      lineIdx++;
    }

    const bb = bIdx * 6;
    bundleBounds[bb] = bMinX;
    bundleBounds[bb + 1] = bMinY;
    bundleBounds[bb + 2] = bMinZ;
    bundleBounds[bb + 3] = bMaxX;
    bundleBounds[bb + 4] = bMaxY;
    bundleBounds[bb + 5] = bMaxZ;

    bundles.push(Object.freeze({
      id,
      group: group ?? 'Unknown',
      firstLine,
      totalStreamlines: lines,
      pointsPerLine: ppl,
      bounds: Object.freeze([
        Object.freeze([bMinX, bMinY, bMinZ]),
        Object.freeze([bMaxX, bMaxY, bMaxZ]),
      ]),
    }));
  }

  lineStart[totalLines] = totalPoints;

  return {
    points,
    lineStart,
    lineBundle,
    lineBounds,
    segPointStart,
    segLine,
    bundleBounds,
    bundles,
    bundleIndexById,
    totalLines,
    totalSegments,
  };
}

/**
 * Build compact CSR 3D spatial hash with flat Int32Array lookup table (or sparse Map fallback).
 */
export function buildSpatialGrid(decoded, cellSizeMm) {
  const { points, segPointStart, bundleBounds, bundles, totalSegments } = decoded;
  const invCell = 1 / cellSizeMm;

  let gMinX = Infinity, gMinY = Infinity, gMinZ = Infinity;
  let gMaxX = -Infinity, gMaxY = -Infinity, gMaxZ = -Infinity;
  for (let bIdx = 0; bIdx < bundles.length; bIdx++) {
    const bb = bIdx * 6;
    if (bundleBounds[bb] < gMinX) gMinX = bundleBounds[bb];
    if (bundleBounds[bb + 1] < gMinY) gMinY = bundleBounds[bb + 1];
    if (bundleBounds[bb + 2] < gMinZ) gMinZ = bundleBounds[bb + 2];
    if (bundleBounds[bb + 3] > gMaxX) gMaxX = bundleBounds[bb + 3];
    if (bundleBounds[bb + 4] > gMaxY) gMaxY = bundleBounds[bb + 4];
    if (bundleBounds[bb + 5] > gMaxZ) gMaxZ = bundleBounds[bb + 5];
  }

  const gx0 = Number.isFinite(gMinX) ? Math.floor(gMinX * invCell) : 0;
  const gy0 = Number.isFinite(gMinY) ? Math.floor(gMinY * invCell) : 0;
  const gz0 = Number.isFinite(gMinZ) ? Math.floor(gMinZ * invCell) : 0;
  const gx1 = Number.isFinite(gMaxX) ? Math.floor(gMaxX * invCell) : -1;
  const gy1 = Number.isFinite(gMaxY) ? Math.floor(gMaxY * invCell) : -1;
  const gz1 = Number.isFinite(gMaxZ) ? Math.floor(gMaxZ * invCell) : -1;
  const gDimX = Math.max(0, gx1 - gx0 + 1);
  const gDimY = Math.max(0, gy1 - gy0 + 1);
  const gDimZ = Math.max(0, gz1 - gz0 + 1);
  const gDimXY = gDimX * gDimY;
  const totalGridSlots = gDimXY * gDimZ;
  const useDenseGrid = totalGridSlots > 0 && totalGridSlots <= 250000;

  let cellStart;
  let cellSegs;
  let denseGrid = null;
  let sparseGrid = null;
  let numCells = 0;

  if (useDenseGrid) {
    const counts = new Uint32Array(totalGridSlots);
    let totalEntries = 0;
    for (let s = 0; s < totalSegments; s++) {
      const p0 = segPointStart[s] * 3;
      const ax = points[p0], ay = points[p0 + 1], az = points[p0 + 2];
      const bx = points[p0 + 3], by = points[p0 + 4], bz = points[p0 + 5];
      const x0 = Math.floor((ax < bx ? ax : bx) * invCell) - gx0;
      const x1 = Math.floor((ax > bx ? ax : bx) * invCell) - gx0;
      const y0 = Math.floor((ay < by ? ay : by) * invCell) - gy0;
      const y1 = Math.floor((ay > by ? ay : by) * invCell) - gy0;
      const z0 = Math.floor((az < bz ? az : bz) * invCell) - gz0;
      const z1 = Math.floor((az > bz ? az : bz) * invCell) - gz0;
      for (let z = z0; z <= z1; z++) {
        const zOff = z * gDimXY;
        for (let y = y0; y <= y1; y++) {
          const yzOff = zOff + y * gDimX;
          for (let x = x0; x <= x1; x++) {
            counts[yzOff + x]++;
            totalEntries++;
          }
        }
      }
    }

    denseGrid = new Int32Array(totalGridSlots);
    denseGrid.fill(-1);
    for (let slot = 0; slot < totalGridSlots; slot++) {
      if (counts[slot] > 0) numCells++;
    }
    cellStart = new Uint32Array(numCells + 1);
    const cellCursor = new Uint32Array(numCells);
    let cIdx = 0;
    let running = 0;
    for (let slot = 0; slot < totalGridSlots; slot++) {
      const c = counts[slot];
      if (c > 0) {
        denseGrid[slot] = cIdx;
        cellStart[cIdx] = running;
        cellCursor[cIdx] = running;
        running += c;
        cIdx++;
      }
    }
    cellStart[numCells] = running;

    cellSegs = new Uint32Array(totalEntries);
    for (let s = 0; s < totalSegments; s++) {
      const p0 = segPointStart[s] * 3;
      const ax = points[p0], ay = points[p0 + 1], az = points[p0 + 2];
      const bx = points[p0 + 3], by = points[p0 + 4], bz = points[p0 + 5];
      const x0 = Math.floor((ax < bx ? ax : bx) * invCell) - gx0;
      const x1 = Math.floor((ax > bx ? ax : bx) * invCell) - gx0;
      const y0 = Math.floor((ay < by ? ay : by) * invCell) - gy0;
      const y1 = Math.floor((ay > by ? ay : by) * invCell) - gy0;
      const z0 = Math.floor((az < bz ? az : bz) * invCell) - gz0;
      const z1 = Math.floor((az > bz ? az : bz) * invCell) - gz0;
      for (let z = z0; z <= z1; z++) {
        const zOff = z * gDimXY;
        for (let y = y0; y <= y1; y++) {
          const yzOff = zOff + y * gDimX;
          for (let x = x0; x <= x1; x++) {
            const ci = denseGrid[yzOff + x];
            cellSegs[cellCursor[ci]++] = s;
          }
        }
      }
    }
  } else {
    const cellCounts = new Map();
    let totalEntries = 0;
    for (let s = 0; s < totalSegments; s++) {
      const p0 = segPointStart[s] * 3;
      const ax = points[p0], ay = points[p0 + 1], az = points[p0 + 2];
      const bx = points[p0 + 3], by = points[p0 + 4], bz = points[p0 + 5];
      const x0 = Math.floor((ax < bx ? ax : bx) * invCell);
      const x1 = Math.floor((ax > bx ? ax : bx) * invCell);
      const y0 = Math.floor((ay < by ? ay : by) * invCell);
      const y1 = Math.floor((ay > by ? ay : by) * invCell);
      const z0 = Math.floor((az < bz ? az : bz) * invCell);
      const z1 = Math.floor((az > bz ? az : bz) * invCell);
      for (let cx = x0; cx <= x1; cx++) {
        for (let cy = y0; cy <= y1; cy++) {
          for (let cz = z0; cz <= z1; cz++) {
            const key = packCellKey(cx, cy, cz);
            cellCounts.set(key, (cellCounts.get(key) || 0) + 1);
            totalEntries++;
          }
        }
      }
    }
    numCells = cellCounts.size;
    sparseGrid = new Map();
    cellStart = new Uint32Array(numCells + 1);
    const cellCursor = new Uint32Array(numCells);
    let cIdx = 0;
    let running = 0;
    for (const [key, count] of cellCounts) {
      sparseGrid.set(key, cIdx);
      cellStart[cIdx] = running;
      cellCursor[cIdx] = running;
      running += count;
      cIdx++;
    }
    cellStart[numCells] = running;
    cellSegs = new Uint32Array(totalEntries);
    for (let s = 0; s < totalSegments; s++) {
      const p0 = segPointStart[s] * 3;
      const ax = points[p0], ay = points[p0 + 1], az = points[p0 + 2];
      const bx = points[p0 + 3], by = points[p0 + 4], bz = points[p0 + 5];
      const x0 = Math.floor((ax < bx ? ax : bx) * invCell);
      const x1 = Math.floor((ax > bx ? ax : bx) * invCell);
      const y0 = Math.floor((ay < by ? ay : by) * invCell);
      const y1 = Math.floor((ay > by ? ay : by) * invCell);
      const z0 = Math.floor((az < bz ? az : bz) * invCell);
      const z1 = Math.floor((az > bz ? az : bz) * invCell);
      for (let cx = x0; cx <= x1; cx++) {
        for (let cy = y0; cy <= y1; cy++) {
          for (let cz = z0; cz <= z1; cz++) {
            const ci = sparseGrid.get(packCellKey(cx, cy, cz));
            cellSegs[cellCursor[ci]++] = s;
          }
        }
      }
    }
  }

  return {
    invCell,
    gx0, gy0, gz0,
    gx1, gy1, gz1,
    gDimX, gDimXY,
    useDenseGrid,
    denseGrid,
    sparseGrid,
    cellStart,
    cellSegs,
    numCells,
  };
}
