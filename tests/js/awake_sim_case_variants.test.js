import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialState, simTransition, exportSessionLog } from '../../viewer/sim/sim_fsm.js';
import { SCENARIOS, validateScenario } from '../../viewer/sim/sim_scenarios.js';
import { CASE_VARIANTS, applyCaseVariant } from '../../viewer/sim/sim_case_variants.js';
import { getVitals, BULGING_SWELLING_MM } from '../../viewer/sim/sim_anesthesia.js';

const send = (state, action) => simTransition(state, action, null);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function resection(scenario) {
  const preop = createInitialState(scenario, { seed: 1337, mode: 'practice' });
  const mapping = send(preop, { type: 'SELECT_BATTERY', taskIds: scenario.optimal_loadout }).state;
  return send(mapping, { type: 'ADVANCE_STAGE', stage: 'SUBCORTICAL_RESECTION' }).state;
}

test('every anatomy offers a primary low-grade, a high-grade and a redo case, all valid', () => {
  assert.deepEqual(CASE_VARIANTS.map((v) => v.id), ['primary_lgg', 'hgg', 'redo']);
  for (const base of SCENARIOS) {
    assert.equal(applyCaseVariant(base, 'primary_lgg'), base);
    assert.equal(applyCaseVariant(base, 'unknown'), base);
    for (const id of ['hgg', 'redo']) {
      const variant = applyCaseVariant(base, id);
      assert.deepEqual(validateScenario(variant), { valid: true, errors: [] }, `${base.id} ${id}`);
      assert.equal(variant.id, base.id);
      assert.equal(variant.variant, id);
      assert.notEqual(variant.title, base.title);
      assert.match(variant.clinical_vignette, /^Fictional teaching case/);
      assert.equal(Object.isFrozen(variant) && Object.isFrozen(variant.pathology), true);
      const deficits = Object.entries(variant.patient_profile.baselineDeficits);
      assert.ok(deficits.length >= 1);
      for (const [task, cfg] of deficits) {
        assert.ok(variant.recommended_tasks.includes(task));
        assert.ok(cfg.errorRate > 0 && cfg.errorRate <= 0.25, `${cfg.errorRate}`);
      }
    }
  }
});

test('a high-grade case has a necrotic core, edema that bulges earlier, and a lower afterdischarge threshold', () => {
  const base = SCENARIOS[0];
  const hgg = applyCaseVariant(base, 'hgg');
  assert.ok(hgg.seizure_threshold_ma < base.seizure_threshold_ma);
  const necrotic = new Set(hgg.pathology.necroticVoxelIds);
  assert.ok(necrotic.size >= 3);
  for (const v of hgg.tumor_mesh.voxels) if (necrotic.has(v.id)) assert.equal(v.zone, 'core');

  const co2 = (scenario) => {
    const s = resection(scenario);
    return { ...s, anesthesia: { ...s.anesthesia, etco2MmHg: 48 } };
  };
  assert.ok(getVitals(co2(base)).swellingMm < BULGING_SWELLING_MM);
  assert.ok(getVitals(co2(hgg)).swellingMm >= BULGING_SWELLING_MM);
  assert.ok(getVitals(resection(hgg)).swellingMm > 0, 'edema shows at a normal EtCO2');
});

test('a redo case has scar at the surface that hurts more under traction, and displaced functional sites', () => {
  const base = SCENARIOS[0];
  const redo = applyCaseVariant(base, 'redo');
  assert.ok(redo.pathology.scarVoxelIds.length >= 3);
  assert.equal(redo.corticalTaskSites.length, base.corticalTaskSites.length);
  redo.corticalTaskSites.forEach((site, i) => {
    const moved = dist(site.point, base.corticalTaskSites[i].point);
    assert.ok(moved >= 4 && moved <= 8, `${site.id} moved ${moved}`);
    assert.deepEqual(site.responses, base.corticalTaskSites[i].responses);
  });

  const pain = (scenario) => {
    const start = resection(scenario);
    const pial = start.hemostasis.vessels.find((v) => v.kind === 'pial');
    return send(start, { type: 'RESECT_VOXELS', point3: pial.point3, radiusMm: 5 }).state.anesthesia.peakPainNrs;
  };
  assert.ok(pain(redo) > pain(base), `${pain(redo)} vs ${pain(base)}`);
});

test('the session log names the case variant', () => {
  const log = exportSessionLog(resection(applyCaseVariant(SCENARIOS[1], 'hgg')));
  assert.equal(log.caseVariant, 'hgg');
  assert.equal(exportSessionLog(resection(SCENARIOS[1])).caseVariant, 'primary_lgg');
});

test('a baseline deficit must name a recommended task, a known deficit and a rate between 0 and 1', () => {
  const base = SCENARIOS[0];
  const withDeficit = (task, cfg) => validateScenario({
    ...base, patient_profile: { ...base.patient_profile, baselineDeficits: { [task]: cfg } },
  });
  assert.equal(withDeficit('do80_naming', { deficitType: 'anomia', errorRate: 0.2 }).valid, true);
  for (const [task, cfg] of [
    ['not_a_task', { deficitType: 'anomia', errorRate: 0.2 }],
    ['do80_naming', { deficitType: 'made_up', errorRate: 0.2 }],
    ['do80_naming', { deficitType: 'anomia', errorRate: 1 }],
  ]) assert.deepEqual(withDeficit(task, cfg).errors, [`Invalid baseline deficit for ${task}`]);
});
