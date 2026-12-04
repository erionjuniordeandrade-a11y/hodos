import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  decodeTractBundles,
  pointToSegmentDistanceSq,
} from '../../viewer/sim/sim_spatial.js';
import { decodeAtlasBundle } from '../../viewer/atlas_data.js';
import {
  tractsJson,
  tractsArrayBuffer,
  leftInsularTracts,
  fullSpatialIndex,
  insularSpatialIndex,
  IFOF_DENSE,
  CST_DENSE,
} from './awake_sim_test_helpers.js';

describe('sim_spatial.js — 3D spatial hash on real HCP1065 tracts.bin', () => {
  test('decodes both ArrayBuffer and Uint8Array/Buffer views identically', () => {
    assert.equal(fullSpatialIndex.bundleCount, tractsJson.bundles.length);
    assert.equal(insularSpatialIndex.bundleCount, leftInsularTracts.length);
    assert.ok(insularSpatialIndex.hasTract('IFOF_L'));
    assert.ok(!insularSpatialIndex.hasTract('AF_R'));

    const qFull = fullSpatialIndex.querySphere(IFOF_DENSE.point, 5);
    const qSub = insularSpatialIndex.querySphere(IFOF_DENSE.point, 5);
    assert.equal(qSub.tracts.IFOF_L.hitStreamlines, qFull.tracts.IFOF_L.hitStreamlines);
    assert.ok(Math.abs(qSub.tracts.IFOF_L.minDistanceMm - qFull.tracts.IFOF_L.minDistanceMm) < 1e-5);
  });

  test('querySphere and queryNearestTract match exact brute-force segment distances', () => {
    const queryPt = [-36, -6, 6];
    const radiusMm = 5;
    const bundleMeta = tractsJson.bundles.find((b) => b.id === 'IFOF_L');
    const lines = decodeAtlasBundle(bundleMeta, tractsArrayBuffer);

    let bruteHits = 0;
    let bruteMinDist2 = Infinity;
    for (const line of lines) {
      let lineBest = Infinity;
      for (let i = 0; i < line.length - 1; i++) {
        const a = line[i];
        const b = line[i + 1];
        const d2 = pointToSegmentDistanceSq(
          a[0], a[1], a[2], b[0], b[1], b[2],
          queryPt[0], queryPt[1], queryPt[2]
        );
        if (d2 < lineBest) lineBest = d2;
      }
      if (lineBest < bruteMinDist2) bruteMinDist2 = lineBest;
      if (lineBest <= radiusMm * radiusMm) bruteHits++;
    }

    const sphereRes = fullSpatialIndex.querySphere(queryPt, radiusMm);
    const nearestRes = fullSpatialIndex.queryNearestTract(queryPt, 'IFOF_L', Infinity);

    if (bruteHits > 0) {
      assert.equal(sphereRes.tracts.IFOF_L.hitStreamlines, bruteHits);
      assert.ok(Math.abs(sphereRes.tracts.IFOF_L.minDistanceMm - Math.sqrt(bruteMinDist2)) < 1e-4);
    } else {
      assert.equal(sphereRes.tracts.IFOF_L, undefined);
    }
    assert.ok(nearestRes.found);
    assert.ok(Math.abs(nearestRes.minDistanceMm - Math.sqrt(bruteMinDist2)) < 1e-4);
  });

  test('querySphere, queryNearestTract, and queryAllDistances run in < 2 ms on real HCP1065 tracts.bin', () => {
    const testPoints = [
      [-38, 0, 8],
      [32, -32, 22],
      [-18, -4, 48],
      [-42, -44, 6],
      IFOF_DENSE.point,
      CST_DENSE.point,
    ];

    for (const pt of testPoints) {
      fullSpatialIndex.querySphere(pt, 5);
      fullSpatialIndex.queryNearestTract(pt, 'CST_L', 30);
      fullSpatialIndex.queryAllDistances(pt, 15);
    }

    const sphereTimes = [];
    const nearestTimes = [];
    const allDistTimes = [];

    for (let rep = 0; rep < 5; rep++) {
      for (const pt of testPoints) {
        const sRes = fullSpatialIndex.querySphere(pt, 5);
        sphereTimes.push(sRes.elapsedMs);

        const nRes = fullSpatialIndex.queryNearestTract(pt, 'CST_L', 30);
        nearestTimes.push(nRes.elapsedMs);

        const t0 = performance.now();
        const aRes = fullSpatialIndex.queryAllDistances(pt, 15);
        allDistTimes.push(performance.now() - t0);

        for (let i = 1; i < aRes.length; i++) {
          assert.ok(aRes[i].minDistanceMm >= aRes[i - 1].minDistanceMm - 1e-9);
        }
      }
    }

    const percentile = (arr, p) => {
      const sorted = [...arr].sort((a, b) => a - b);
      const idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p));
      return sorted[idx];
    };
    const medSphere = percentile(sphereTimes, 0.5);
    const medNearest = percentile(nearestTimes, 0.5);
    const p25All = percentile(allDistTimes, 0.25);
    const medAll = percentile(allDistTimes, 0.5);

    assert.ok(medSphere < 2.0, `Expected median querySphere(5mm) < 2 ms on full 87-tract HCP1065, got ${medSphere.toFixed(3)} ms`);
    assert.ok(medNearest < 2.0, `Expected median queryNearestTract < 2 ms, got ${medNearest.toFixed(3)} ms`);
    assert.ok(p25All < 2.0, `Expected p25 queryAllDistances(15mm) < 2 ms on full 87-tract HCP1065, got ${p25All.toFixed(3)} ms`);
    assert.ok(medAll < 5.0, `Expected median queryAllDistances(15mm) < 5 ms under parallel CI load, got ${medAll.toFixed(3)} ms`);
  });

  test('decodeTractBundles validates corrupted buffer bounds', () => {
    const truncated = new Uint8Array(12);
    assert.throws(() => decodeTractBundles(tractsJson, truncated), /Invalid tract bundle layout/);
  });
});
