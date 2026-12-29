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

test('a high-grade case has edema that bulges earlier and a lower afterdischarge threshold', () => {
  const base = SCENARIOS[0];
  const hgg = applyCaseVariant(base, 'hgg');
  assert.ok(hgg.seizure_threshold_ma < base.seizure_threshold_ma);
  assert.equal(hgg.pathology.grade, 'high');

  const co2 = (scenario) => {
    const s = resection(scenario);
    return { ...s, anesthesia: { ...s.anesthesia, etco2MmHg: 48 } };
  };
  assert.ok(getVitals(co2(base)).swellingMm < BULGING_SWELLING_MM);
  assert.ok(getVitals(co2(hgg)).swellingMm >= BULGING_SWELLING_MM);
  assert.ok(getVitals(resection(hgg)).swellingMm > 0, 'edema shows at a normal EtCO2');
});

test('a redo case has scar that hurts under traction, and one site the anatomy predicts is silent', () => {
  for (const base of SCENARIOS) {
    const redo = applyCaseVariant(base, 'redo');
    const silent = base.corticalTaskSites.find((s) => s.id === redo.pathology.silentSiteId);
    assert.ok(silent, base.id);
    assert.deepEqual(redo.corticalTaskSites, base.corticalTaskSites.filter((s) => s !== silent));
    assert.match(redo.clinical_vignette, /silent/);

    // Where no other site is in reach, the old location gives no response on any of five trials.
    if (redo.corticalTaskSites.some((s) => dist(s.point, silent.point) < 12)) continue;
    const task = Object.keys(silent.responses)[0];
    const quiet = { ...redo, patient_profile: { ...redo.patient_profile, baselineDeficits: {} } };
    for (const [scenario, expected] of [[base, true], [quiet, false]]) {
      const preop = createInitialState(scenario, { seed: 1337, mode: 'practice' });
      let state = send(preop, { type: 'SELECT_BATTERY', taskIds: scenario.recommended_tasks.slice(0, 4).includes(task) ? scenario.recommended_tasks.slice(0, 4) : [task] }).state;
      for (let i = 0; i < 5; i++) {
        const started = send(state, { type: 'START_STIMULATION', point3: silent.point, durationSec: 3, amplitudeMa: 3, activeTaskId: task });
        state = send(send(started.state, { type: 'COMPLETE_STIMULATION' }).state, { type: 'TICK_TIME', deltaSec: 20 }).state;
      }
      assert.equal(state.stimHistory.some((t) => t.deficitTriggered), expected, `${base.id} ${scenario.variant ?? 'base'}`);
    }
  }
});

test('scar raises traction pain where the scar is, and nowhere else', () => {
  const base = SCENARIOS[0];
  const redo = applyCaseVariant(base, 'redo');
  assert.ok(redo.pathology.scarVoxelIds.length >= 3);
  const painAt = (scenario, pick) => {
    const start = resection(scenario);
    return send(start, { type: 'RESECT_VOXELS', point3: pick(start), radiusMm: 5 }).state.anesthesia.peakPainNrs;
  };
  const scarVoxel = (s) => { const v = s.voxels.find((x) => x.id === redo.pathology.scarVoxelIds[0]); return [v.x, v.y, v.z]; };
  const deepVoxel = (s) => {
    const scar = new Set(redo.pathology.scarVoxelIds);
    const far = s.voxels.filter((x) => !scar.has(x.id)).sort((a, b) =>
      dist([b.x, b.y, b.z], base.craniotomy_window.center) - dist([a.x, a.y, a.z], base.craniotomy_window.center))[0];
    return [far.x, far.y, far.z];
  };
  assert.ok(painAt(redo, scarVoxel) > painAt(base, scarVoxel), 'scar hurts more');
  assert.equal(painAt(redo, deepVoxel), painAt(base, deepVoxel));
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
