import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { decodeAtlasBundle } from '../../viewer/atlas_data.js';
import {
  SCENARIO_SCHEMA_VERSION,
  SCENARIOS,
  getScenarioById,
  validateScenario,
  buildTumorVoxelGrid,
} from '../../viewer/sim/sim_scenarios.js';
import { DULIP_TASKS, getDulipTaskById } from '../../viewer/sim/sim_dulip.js';
import {
  parseT1Header,
  extractMriSlice,
  loadT1Template,
  renderTumorMriSlices,
} from '../../viewer/sim/sim_mri_preview.js';

const ATLAS_ROOT = new URL('../../viewer/atlas/', import.meta.url);

async function loadRealTracts() {
  const meta = JSON.parse(await readFile(new URL('tracts.json', ATLAS_ROOT), 'utf8'));
  const raw = await readFile(new URL('tracts.bin', ATLAS_ROOT));
  const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  const byId = new Map();
  for (const bundle of meta.bundles) {
    byId.set(bundle.id, { meta: bundle, lines: decodeAtlasBundle(bundle, ab) });
  }
  return { meta, byId };
}

function queryBundleSphere(lines, point3, radiusMm) {
  const r2 = radiusMm * radiusMm;
  let hit = 0;
  let minD2 = Infinity;
  for (const pts of lines) {
    let lineHit = false;
    for (const p of pts) {
      const dx = p[0] - point3[0];
      const dy = p[1] - point3[1];
      const dz = p[2] - point3[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < minD2) minD2 = d2;
      if (d2 <= r2) lineHit = true;
    }
    if (lineHit) hit += 1;
  }
  return {
    hit,
    total: lines.length,
    fraction: hit / lines.length,
    minDistanceMm: Math.sqrt(minD2),
  };
}

test('SCENARIOS exposes all 4 canonical cases and passes schema validation', () => {
  assert.equal(SCENARIO_SCHEMA_VERSION, 1);
  assert.equal(SCENARIOS.length, 4);

  const expectedIds = [
    'left-insular-opercular',
    'right-parietal',
    'left-sma-frontal',
    'left-posterior-temporal',
  ];
  assert.deepEqual(
    SCENARIOS.map((s) => s.id),
    expectedIds,
  );

  for (const id of expectedIds) {
    const scenario = getScenarioById(id);
    assert.ok(scenario, `getScenarioById(${id}) must find scenario`);
    const res = validateScenario(scenario);
    assert.equal(res.valid, true, `${id} validation errors: ${res.errors.join('; ')}`);
    assert.equal(scenario.awake_budget_sec, 2700);
    assert.equal(scenario.tumor_mesh.voxelSizeMm, 5);
    assert.ok(
      scenario.tumor_mesh.voxels.length >= 30 && scenario.tumor_mesh.voxels.length <= 70,
      `${id} voxel count should be 30..70, got ${scenario.tumor_mesh.voxels.length}`,
    );
  }

  assert.equal(getScenarioById('nonexistent'), null);
  assert.equal(validateScenario(null).valid, false);
  assert.equal(validateScenario({ id: 'broken' }).valid, false);
  assert.equal(buildTumorVoxelGrid([0, 0, 0], 12, 8, 5).length, 57);
});

test('all 4 scenarios match real HCP1065 tracts.json + tracts.bin geometry and surgical proximity', async () => {
  const { byId } = await loadRealTracts();
  const validTaskIds = new Set(DULIP_TASKS.map((t) => t.id));

  for (const scenario of SCENARIOS) {
    const tractIds = Object.keys(scenario.tract_thresholds);
    assert.ok(tractIds.length >= 3, `${scenario.id} should define >=3 eloquent tracts`);

    for (const tractId of tractIds) {
      const entry = byId.get(tractId);
      assert.ok(entry, `${scenario.id} tract ${tractId} must exist in viewer/atlas/tracts.json`);

      if (tractId !== 'CC') {
        assert.ok(
          tractId.endsWith(`_${scenario.hemisphere}`),
          `${scenario.id} tract ${tractId} must match hemisphere ${scenario.hemisphere}`,
        );
      }

      const cfg = scenario.tract_thresholds[tractId];
      for (const taskId of cfg.validTasks) {
        assert.ok(validTaskIds.has(taskId), `${scenario.id}:${tractId} unknown task ${taskId}`);
      }

      let minVoxelDist = Infinity;
      for (const v of scenario.tumor_mesh.voxels) {
        const q = queryBundleSphere(entry.lines, [v.x, v.y, v.z], 5);
        if (q.minDistanceMm < minVoxelDist) minVoxelDist = q.minDistanceMm;
      }
      assert.ok(
        minVoxelDist <= 6.0,
        `${scenario.id} tract ${tractId} must border tumor_mesh (<=6 mm), got ${minVoxelDist.toFixed(2)} mm`,
      );
    }

    for (const site of scenario.craniotomy_window.exposedCorticalSites) {
      const entry = byId.get(site.tractId);
      assert.ok(entry, `${scenario.id} site ${site.id} tract ${site.tractId} exists in tracts.json`);
      const q = queryBundleSphere(entry.lines, site.point, 5);
      if (site.tractId === 'CC') {
        assert.ok(
          q.minDistanceMm <= 3.5,
          `${scenario.id} site ${site.id} (${site.tractId}) should be <=3.5 mm from CC, got ${q.minDistanceMm.toFixed(2)}`,
        );
      } else {
        assert.ok(
          q.fraction >= 0.15,
          `${scenario.id} site ${site.id} (${site.tractId}) must intersect >=15% streamlines within 5 mm, got ${(q.fraction * 100).toFixed(1)}%`,
        );
      }
    }

    const recCost = scenario.recommended_tasks.reduce(
      (sum, tid) => sum + (getDulipTaskById(tid)?.timeCostSec ?? 0),
      0,
    );
    const totalAllTasks = DULIP_TASKS.reduce((sum, t) => sum + t.timeCostSec, 0);
    assert.ok(
      recCost <= scenario.battery_budget_sec,
      `${scenario.id} recommended tasks (${recCost}s) must fit battery budget (${scenario.battery_budget_sec}s)`,
    );
    assert.ok(
      totalAllTasks > scenario.battery_budget_sec,
      `${scenario.id} battery budget (${scenario.battery_budget_sec}s) must enforce triage (< ${totalAllTasks}s)`,
    );
  }
});

test('sim_mri_preview extracts real T1 tri-planar slices from template-t1.bin for all 4 scenarios', async () => {
  const t1Json = JSON.parse(await readFile(new URL('template-t1.json', ATLAS_ROOT), 'utf8'));
  const t1Raw = await readFile(new URL('template-t1.bin', ATLAS_ROOT));
  const t1Vol = new Uint8Array(t1Raw.buffer, t1Raw.byteOffset, t1Raw.byteLength);

  const header = parseT1Header(t1Json);
  assert.deepEqual([...header.dims], [147, 184, 156]);
  assert.deepEqual([...header.origin], [-73, -109, -72]);
  assert.equal(header.spacing, 1);
  assert.equal(header.byteLength, 147 * 184 * 156);
  assert.equal(t1Vol.byteLength, header.byteLength);
  assert.throws(() => parseT1Header(null));
  assert.throws(() => parseT1Header({ dims: [10, 10] }));

  const expectedDims = {
    axial: [147, 184],
    coronal: [147, 156],
    sagittal: [184, 156],
  };

  for (const scenario of SCENARIOS) {
    for (const axis of ['axial', 'coronal', 'sagittal']) {
      const slice = extractMriSlice(
        t1Vol,
        t1Json,
        axis,
        scenario.tumor_mesh.center,
        scenario.tumor_mesh.radiusMm,
      );
      assert.equal(slice.width, expectedDims[axis][0]);
      assert.equal(slice.height, expectedDims[axis][1]);
      assert.ok(slice.pixels instanceof Uint8Array);
      assert.equal(slice.pixels.length, slice.width * slice.height);

      let nonZero = 0;
      for (let i = 0; i < slice.pixels.length; i++) {
        if (slice.pixels[i] > 10) nonZero += 1;
      }
      assert.ok(
        nonZero > 2000,
        `${scenario.id} ${axis} T1 slice should contain substantial brain signal, got ${nonZero} pixels`,
      );

      assert.ok(slice.crosshair.u >= 0 && slice.crosshair.u < slice.width);
      assert.ok(slice.crosshair.v >= 0 && slice.crosshair.v < slice.height);
      assert.equal(slice.tumorOverlay.u, slice.crosshair.u);
      assert.equal(slice.tumorOverlay.v, slice.crosshair.v);
      assert.equal(slice.tumorOverlay.radiusPx, scenario.tumor_mesh.radiusMm);

      const cu = Math.round(slice.crosshair.u);
      const cv = Math.round(slice.crosshair.v);
      const centerVal = slice.pixels[cv * slice.width + cu];
      assert.ok(
        centerVal > 15,
        `${scenario.id} ${axis} tumor center (${cu},${cv}) should lie inside T1 brain mask, got intensity ${centerVal}`,
      );
    }
  }

  const makeMockCanvas = () => {
    let draws = 0;
    const ctx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      setTransform() {},
      save() {},
      restore() {},
      setLineDash() {},
      fillRect() { draws += 1; },
      beginPath() {},
      arc() {},
      fill() {},
      moveTo() {},
      lineTo() {},
      stroke() { draws += 1; },
      fillText() {},
    };
    return {
      width: 128,
      height: 128,
      clientWidth: 128,
      clientHeight: 128,
      getContext: (k) => (k === '2d' ? ctx : null),
      getDraws: () => draws,
    };
  };

  const cAx = makeMockCanvas();
  const cCor = makeMockCanvas();
  const cSag = makeMockCanvas();
  const rendered = renderTumorMriSlices(
    { ok: true, header, json: t1Json, volume: t1Vol },
    SCENARIOS[0],
    { axialCanvas: cAx, coronalCanvas: cCor, sagittalCanvas: cSag },
  );
  assert.equal(rendered.rendered, true);
  assert.ok(cAx.getDraws() > 0 && cCor.getDraws() > 0 && cSag.getDraws() > 0);

  const fallback = renderTumorMriSlices(null, SCENARIOS[0], {
    axialCanvas: cAx,
    coronalCanvas: cCor,
    sagittalCanvas: cSag,
  });
  assert.equal(fallback.rendered, false);
  assert.equal(typeof loadT1Template, 'function');
});
