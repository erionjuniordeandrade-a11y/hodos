// Pure browser-native ESM 3D spatial hash index over Hodos HCP1065 tract streamlines.
// Public entry point + high-speed sphere/distance query API. Zero DOM dependencies.

import {
  DEFAULT_CELL_SIZE_MM,
  normalizePoint3,
  pointToSegmentDistanceSq,
  pointToAabbDistanceSq,
  packCellKey,
  decodeTractBundles,
  buildSpatialGrid,
} from './sim_spatial_build.js';

export { normalizePoint3, pointToSegmentDistanceSq, decodeTractBundles };

const HASH_CELL_LIMIT = 1500;

function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/**
 * Build a 3D voxel spatial hash index over HCP1065 tract streamlines.
 *
 * @param {object} tractsJson - Parsed viewer/atlas/tracts.json metadata
 * @param {ArrayBuffer|ArrayBufferView} tractsBinBuffer - Raw viewer/atlas/tracts.bin bytes
 * @param {string[]|Set<string>|null} [tractIdsFilter] - Optional subset of tract IDs to index
 * @param {{ cellSizeMm?: number }} [options] - Optional cell size (default 5 mm)
 */
export function buildTractSpatialIndex(tractsJson, tractsBinBuffer, tractIdsFilter = null, options = {}) {
  const tBuild0 = nowMs();
  const cellSizeMm = Number(options?.cellSizeMm) > 0 ? Number(options.cellSizeMm) : DEFAULT_CELL_SIZE_MM;

  const decoded = decodeTractBundles(tractsJson, tractsBinBuffer, tractIdsFilter);
  const {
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
  } = decoded;

  const grid = buildSpatialGrid(decoded, cellSizeMm);
  const {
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
  } = grid;

  // Reusable scratch buffers (zero allocation during queries)
  const bundleCount = bundles.length;
  const segStamp = new Int32Array(totalSegments);
  const lineStamp = new Int32Array(totalLines);
  const bundleStamp = new Int32Array(bundleCount);
  const bundleMinDist2 = new Float32Array(bundleCount);
  const bundleHits = new Uint32Array(bundleCount);
  const touchedBundles = new Uint16Array(bundleCount);
  let queryStamp = 0;

  function nextStamp() {
    queryStamp++;
    if (queryStamp >= 0x7fffffff) {
      segStamp.fill(0);
      lineStamp.fill(0);
      bundleStamp.fill(0);
      queryStamp = 1;
    }
    return queryStamp;
  }

  function runSphereSearch(px, py, pz, radiusMm, collectLineIndices) {
    const stamp = nextStamp();
    const r = Math.max(0, Number(radiusMm) || 0);
    const r2 = r * r;
    let touchedCount = 0;
    const hitLineIndicesByBundle = collectLineIndices ? new Map() : null;

    const x0 = Math.floor((px - r) * invCell);
    const x1 = Math.floor((px + r) * invCell);
    const y0 = Math.floor((py - r) * invCell);
    const y1 = Math.floor((py + r) * invCell);
    const z0 = Math.floor((pz - r) * invCell);
    const z1 = Math.floor((pz + r) * invCell);
    const cellCount = (x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1);

    if (cellCount <= HASH_CELL_LIMIT) {
      const cxMin = useDenseGrid ? Math.max(x0, gx0) : x0;
      const cxMax = useDenseGrid ? Math.min(x1, gx1) : x1;
      const cyMin = useDenseGrid ? Math.max(y0, gy0) : y0;
      const cyMax = useDenseGrid ? Math.min(y1, gy1) : y1;
      const czMin = useDenseGrid ? Math.max(z0, gz0) : z0;
      const czMax = useDenseGrid ? Math.min(z1, gz1) : z1;

      for (let cz = czMin; cz <= czMax; cz++) {
        const minZ = cz * cellSizeMm;
        const maxZ = minZ + cellSizeMm;
        const cdz = pz < minZ ? minZ - pz : pz > maxZ ? pz - maxZ : 0;
        const cdz2 = cdz * cdz;
        if (cdz2 > r2) continue;
        const zOff = useDenseGrid ? (cz - gz0) * gDimXY : 0;

        for (let cy = cyMin; cy <= cyMax; cy++) {
          const minY = cy * cellSizeMm;
          const maxY = minY + cellSizeMm;
          const cdy = py < minY ? minY - py : py > maxY ? py - maxY : 0;
          const cdyz2 = cdz2 + cdy * cdy;
          if (cdyz2 > r2) continue;
          const yzOff = useDenseGrid ? zOff + (cy - gy0) * gDimX : 0;

          for (let cx = cxMin; cx <= cxMax; cx++) {
            const minX = cx * cellSizeMm;
            const maxX = minX + cellSizeMm;
            const cdx = px < minX ? minX - px : px > maxX ? px - maxX : 0;
            if (cdyz2 + cdx * cdx > r2) continue;

            const cIdx = useDenseGrid
              ? denseGrid[yzOff + (cx - gx0)]
              : sparseGrid.get(packCellKey(cx, cy, cz));
            if (cIdx === undefined || cIdx < 0) continue;
            const start = cellStart[cIdx];
            const end = cellStart[cIdx + 1];
            for (let i = start; i < end; i++) {
              const s = cellSegs[i];
              if (segStamp[s] === stamp) continue;
              segStamp[s] = stamp;

              const p0 = segPointStart[s] * 3;
              const ax = points[p0], ay = points[p0 + 1], az = points[p0 + 2];
              const dx = points[p0 + 3] - ax;
              const dy = points[p0 + 4] - ay;
              const dz = points[p0 + 5] - az;
              const len2 = dx * dx + dy * dy + dz * dz;
              let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / len2 : 0;
              if (t < 0) t = 0;
              else if (t > 1) t = 1;
              const ex = ax + t * dx - px;
              const ey = ay + t * dy - py;
              const ez = az + t * dz - pz;
              const d2 = ex * ex + ey * ey + ez * ez;

              if (d2 <= r2) {
                const lineIdx = segLine[s];
                const bIdx = lineBundle[lineIdx];
                if (bundleStamp[bIdx] !== stamp) {
                  bundleStamp[bIdx] = stamp;
                  bundleMinDist2[bIdx] = d2;
                  bundleHits[bIdx] = 0;
                  touchedBundles[touchedCount++] = bIdx;
                  if (hitLineIndicesByBundle) hitLineIndicesByBundle.set(bIdx, []);
                } else if (d2 < bundleMinDist2[bIdx]) {
                  bundleMinDist2[bIdx] = d2;
                }
                if (lineStamp[lineIdx] !== stamp) {
                  lineStamp[lineIdx] = stamp;
                  bundleHits[bIdx]++;
                  if (hitLineIndicesByBundle) {
                    hitLineIndicesByBundle.get(bIdx).push(lineIdx - bundles[bIdx].firstLine);
                  }
                }
              }
            }
          }
        }
      }
    } else {
      // Large radius fallback: exact two-level AABB-culled scan
      for (let bIdx = 0; bIdx < bundleCount; bIdx++) {
        const bb = bIdx * 6;
        if (
          pointToAabbDistanceSq(
            bundleBounds[bb], bundleBounds[bb + 1], bundleBounds[bb + 2],
            bundleBounds[bb + 3], bundleBounds[bb + 4], bundleBounds[bb + 5],
            px, py, pz
          ) > r2
        ) {
          continue;
        }
        const meta = bundles[bIdx];
        const endLine = meta.firstLine + meta.totalStreamlines;
        let bMin = Infinity;
        let hits = 0;
        let indices = null;

        for (let l = meta.firstLine; l < endLine; l++) {
          const lb = l * 6;
          if (
            pointToAabbDistanceSq(
              lineBounds[lb], lineBounds[lb + 1], lineBounds[lb + 2],
              lineBounds[lb + 3], lineBounds[lb + 4], lineBounds[lb + 5],
              px, py, pz
            ) > r2
          ) {
            continue;
          }
          let lineBest = Infinity;
          for (let p = lineStart[l], endP = lineStart[l + 1] - 1; p < endP; p++) {
            const p0 = p * 3;
            const d2 = pointToSegmentDistanceSq(
              points[p0], points[p0 + 1], points[p0 + 2],
              points[p0 + 3], points[p0 + 4], points[p0 + 5],
              px, py, pz
            );
            if (d2 < lineBest) lineBest = d2;
          }
          if (lineBest <= r2) {
            hits++;
            if (lineBest < bMin) bMin = lineBest;
            if (collectLineIndices) {
              if (!indices) indices = [];
              indices.push(l - meta.firstLine);
            }
          }
        }

        if (hits > 0) {
          bundleStamp[bIdx] = stamp;
          bundleMinDist2[bIdx] = bMin;
          bundleHits[bIdx] = hits;
          touchedBundles[touchedCount++] = bIdx;
          if (hitLineIndicesByBundle && indices) {
            hitLineIndicesByBundle.set(bIdx, indices);
          }
        }
      }
    }

    return { touchedCount, hitLineIndicesByBundle };
  }

  function querySphere(point3, radiusMm) {
    const t0 = nowMs();
    const [px, py, pz] = normalizePoint3(point3);
    const { touchedCount, hitLineIndicesByBundle } = runSphereSearch(px, py, pz, radiusMm, true);

    const tracts = {};
    for (let i = 0; i < touchedCount; i++) {
      const bIdx = touchedBundles[i];
      const meta = bundles[bIdx];
      const hitStreamlines = bundleHits[bIdx];
      const totalStreamlines = meta.totalStreamlines;
      const fraction = totalStreamlines > 0 ? hitStreamlines / totalStreamlines : 0;
      tracts[meta.id] = {
        hitStreamlines,
        totalStreamlines,
        fraction,
        minDistanceMm: Math.sqrt(bundleMinDist2[bIdx]),
        hitStreamlineIndices: hitLineIndicesByBundle.get(bIdx) ?? [],
      };
    }

    return { tracts, elapsedMs: nowMs() - t0 };
  }

  function queryNearestTract(point3, tractId, maxRadiusMm = Infinity) {
    const t0 = nowMs();
    const [px, py, pz] = normalizePoint3(point3);
    const bIdx = bundleIndexById.get(tractId);
    if (bIdx === undefined) {
      return {
        tractId,
        found: false,
        minDistanceMm: Infinity,
        hitStreamlines: 0,
        totalStreamlines: 0,
        fraction: 0,
        elapsedMs: nowMs() - t0,
      };
    }

    const meta = bundles[bIdx];
    const maxR = Number.isFinite(maxRadiusMm) ? Math.max(0, maxRadiusMm) : Infinity;
    const maxR2 = Number.isFinite(maxR) ? maxR * maxR : Infinity;

    const bb = bIdx * 6;
    const bbDist2 = pointToAabbDistanceSq(
      bundleBounds[bb], bundleBounds[bb + 1], bundleBounds[bb + 2],
      bundleBounds[bb + 3], bundleBounds[bb + 4], bundleBounds[bb + 5],
      px, py, pz
    );
    if (bbDist2 > maxR2) {
      return {
        tractId,
        found: false,
        minDistanceMm: Infinity,
        hitStreamlines: 0,
        totalStreamlines: meta.totalStreamlines,
        fraction: 0,
        elapsedMs: nowMs() - t0,
      };
    }

    let bestDist2 = Infinity;
    let hitStreamlines = 0;
    const endLine = meta.firstLine + meta.totalStreamlines;

    for (let l = meta.firstLine; l < endLine; l++) {
      const lb = l * 6;
      const lbDist2 = pointToAabbDistanceSq(
        lineBounds[lb], lineBounds[lb + 1], lineBounds[lb + 2],
        lineBounds[lb + 3], lineBounds[lb + 4], lineBounds[lb + 5],
        px, py, pz
      );
      if (Number.isFinite(maxR2)) {
        if (lbDist2 > maxR2) continue;
      } else if (lbDist2 > bestDist2) {
        continue;
      }

      let lineBest = Infinity;
      for (let p = lineStart[l], endP = lineStart[l + 1] - 1; p < endP; p++) {
        const p0 = p * 3;
        const d2 = pointToSegmentDistanceSq(
          points[p0], points[p0 + 1], points[p0 + 2],
          points[p0 + 3], points[p0 + 4], points[p0 + 5],
          px, py, pz
        );
        if (d2 < lineBest) lineBest = d2;
      }

      if (lineBest < bestDist2 && lineBest <= maxR2) {
        bestDist2 = lineBest;
      }
      if (lineBest <= maxR2) {
        hitStreamlines++;
      }
    }

    const found = bestDist2 <= maxR2 && Number.isFinite(bestDist2);
    const totalStreamlines = meta.totalStreamlines;
    return {
      tractId,
      found,
      minDistanceMm: found ? Math.sqrt(bestDist2) : Infinity,
      hitStreamlines: found ? hitStreamlines : 0,
      totalStreamlines,
      fraction: found && totalStreamlines > 0 ? hitStreamlines / totalStreamlines : 0,
      elapsedMs: nowMs() - t0,
    };
  }

  function queryAllDistances(point3, maxRadiusMm = 20) {
    const [px, py, pz] = normalizePoint3(point3);
    const { touchedCount } = runSphereSearch(px, py, pz, maxRadiusMm, false);
    const results = new Array(touchedCount);
    for (let i = 0; i < touchedCount; i++) {
      const bIdx = touchedBundles[i];
      const meta = bundles[bIdx];
      const hitStreamlines = bundleHits[bIdx];
      const totalStreamlines = meta.totalStreamlines;
      results[i] = {
        tractId: meta.id,
        minDistanceMm: Math.sqrt(bundleMinDist2[bIdx]),
        hitStreamlines,
        totalStreamlines,
        fraction: totalStreamlines > 0 ? hitStreamlines / totalStreamlines : 0,
      };
    }
    results.sort((a, b) => a.minDistanceMm - b.minDistanceMm || b.fraction - a.fraction);
    return results;
  }

  const bundleIds = Object.freeze(bundles.map((b) => b.id));

  return Object.freeze({
    cellSizeMm,
    bundleCount,
    totalStreamlines: totalLines,
    totalSegments,
    cellCount: numCells,
    buildMs: nowMs() - tBuild0,
    bundleIds,
    hasTract: (tractId) => bundleIndexById.has(tractId),
    getTractMeta: (tractId) => {
      const idx = bundleIndexById.get(tractId);
      return idx === undefined ? null : bundles[idx];
    },
    querySphere,
    queryNearestTract,
    queryAllDistances,
  });
}
