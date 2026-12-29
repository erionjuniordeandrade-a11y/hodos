import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialState, simTransition, exportSessionLog } from '../../viewer/sim/sim_fsm.js';
import { SCENARIOS } from '../../viewer/sim/sim_scenarios.js';
import { ANESTHESIA_REQUESTS, SEDATION_LEVELS, getVitals } from '../../viewer/sim/sim_anesthesia.js';

const scenario = SCENARIOS[0];
const send = (state, action, index = null) => simTransition(state, action, index);
const tick = (state, deltaSec) => send(state, { type: 'TICK_TIME', deltaSec }).state;
const request = (state, name) => send(state, { type: 'ANESTHESIA_REQUEST', request: name });

function mapping() {
  const preop = createInitialState(scenario, { seed: 1337, mode: 'practice' });
  return send(preop, { type: 'SELECT_BATTERY', taskIds: scenario.optimal_loadout }).state;
}

function resection() {
  return send(mapping(), { type: 'ADVANCE_STAGE', stage: 'SUBCORTICAL_RESECTION' }).state;
}

function ask(state, name) {
  const result = request(state, name);
  assert.equal(result.event.ok, true, `${name}: ${result.event.reason}`);
  assert.equal(result.event.type, 'ANESTHESIA_REQUESTED');
  return result.state;
}

function stimulate(state, extra = {}) {
  const site = scenario.corticalTaskSites[0];
  const started = send(state, {
    type: 'START_STIMULATION', point3: site.point, durationSec: 3,
    activeTaskId: Object.keys(site.responses)[0], amplitudeMa: 3, ...extra,
  });
  assert.equal(started.event.ok, true);
  return { started, done: send(started.state, { type: 'COMPLETE_STIMULATION' }) };
}

test('a calm patient keeps baseline vitals and a stable dMEP through ten minutes of mapping', () => {
  assert.deepEqual(SEDATION_LEVELS, ['cooperative', 'drowsy', 'oversedated']);
  assert.equal(ANESTHESIA_REQUESTS.length, 5);
  const start = mapping();
  assert.deepEqual(getVitals(start), {
    mapMmHg: 75, hrBpm: 72, etco2MmHg: 38, painNrs: 0, sedationLevel: 'cooperative', swellingMm: 0,
  });
  let state = start;
  for (let i = 0; i < 60; i++) state = tick(state, 10);
  const vitals = getVitals(state);
  assert.equal(vitals.sedationLevel, 'cooperative');
  assert.equal(vitals.mapMmHg, 75);
  assert.equal(vitals.etco2MmHg, 38);
  assert.equal(state.monitoring.mepAmplitudePct, 100);
});

test('traction at the superficial margin hurts, and local anesthetic treats it for awake time instead of sedation', () => {
  const start = resection();
  const pial = start.hemostasis.vessels.find((v) => v.kind === 'pial');
  const hurt = send(start, { type: 'RESECT_VOXELS', point3: pial.point3, radiusMm: 5 }).state;
  const before = getVitals(start);
  const after = getVitals(hurt);
  assert.ok(after.painNrs >= 3, `pain ${after.painNrs}`);
  assert.ok(after.hrBpm > before.hrBpm && after.mapMmHg > before.mapMmHg);

  const treated = ask(hurt, 'local_anesthetic');
  assert.ok(getVitals(treated).painNrs < after.painNrs - 2);
  assert.ok(treated.anesthesia.sedationPct <= hurt.anesthesia.sedationPct);
  assert.equal(treated.awakeTimeRemainingSec, hurt.awakeTimeRemainingSec - 45);
  assert.equal(treated.timeline.at(-1).action, 'ANESTHESIA_REQUEST');
});

test('repeated opioid boluses oversedate: CO2 rises, the brain swells, MAP and dMEP fall, and each has its own remedy', () => {
  let state = resection();
  for (let i = 0; i < 3; i++) state = ask(state, 'opioid_bolus');
  assert.equal(getVitals(state).sedationLevel, 'oversedated');
  assert.ok(getVitals(state).mapMmHg < 65);

  for (let i = 0; i < 12; i++) state = tick(state, 10);
  const deep = getVitals(state);
  assert.ok(deep.etco2MmHg >= 50, `EtCO2 ${deep.etco2MmHg}`);
  assert.ok(deep.swellingMm >= 1.5, `swelling ${deep.swellingMm}`);
  assert.ok(state.monitoring.mepAmplitudePct < 80, `dMEP ${state.monitoring.mepAmplitudePct}`);
  assert.equal(state.monitoring.ischemiaAlarm, false);
  assert.equal(state.perforatorIschemia.active, false);

  const refused = request(state, 'coach_breathing');
  assert.equal(refused.event.ok, false);
  assert.equal(refused.event.reason, 'patient_too_sedated');

  const pressed = ask(state, 'vasopressor');
  assert.ok(getVitals(pressed).mapMmHg >= 65);
  let recovering = pressed;
  for (let i = 0; i < 6; i++) recovering = tick(recovering, 10);
  assert.equal(recovering.monitoring.mepAmplitudePct, 100);

  let lighter = ask(ask(state, 'lighten_sedation'), 'lighten_sedation');
  assert.notEqual(getVitals(lighter).sedationLevel, 'oversedated');
  const breathed = ask(lighter, 'coach_breathing');
  assert.ok(getVitals(breathed).etco2MmHg < getVitals(lighter).etco2MmHg);
  for (let i = 0; i < 30; i++) lighter = tick(lighter, 10);
  assert.ok(getVitals(lighter).etco2MmHg < 45);
  assert.equal(getVitals(lighter).swellingMm, 0);
});

test('a drowsy or hurting patient cannot validate a language site, while HF motor mapping is unaffected', () => {
  const calm = stimulate(mapping()).done.state;
  assert.equal(calm.stimHistory[0].stateConfound ?? null, null);
  assert.equal(calm.stimHistory[0].deficitTriggered, true);

  const drowsy = ask(ask(mapping(), 'opioid_bolus'), 'opioid_bolus');
  assert.equal(getVitals(drowsy).sedationLevel, 'drowsy');
  const { started, done } = stimulate(drowsy);
  assert.equal(started.event.preview.stateConfound, 'sedation');
  const trial = done.state.stimHistory[0];
  assert.equal(trial.stateConfound, 'sedation');
  assert.equal(trial.deficitTriggered, false);
  assert.deepEqual(done.state.siteTrials, {});
  assert.deepEqual(done.state.falseNegatives, []);
  const call = send(done.state, { type: 'CLASSIFY_RESPONSE', classifiedDeficit: 'anomia' });
  assert.equal(call.event.ok, false);
  assert.match(call.event.message, /sedat/i);
  assert.equal(exportSessionLog(done.state).anesthesia.confoundedTrials, 1);

  const hf = stimulate(drowsy, { mode: 'taniguchi_hf', amplitudeMa: 10 }).done.state;
  assert.equal(hf.stimHistory[0].stateConfound ?? null, null);

  const hurting = { ...mapping(), anesthesia: { ...mapping().anesthesia, painNrs: 8 } };
  assert.equal(stimulate(hurting).done.state.stimHistory[0].stateConfound, 'pain');
});

test('the debrief and the session log report how anesthesia was managed', () => {
  const close = (state) => send(state, { type: 'CLOSE_CAVITY' }).state;
  const control = close(tick(resection(), 300));
  assert.doesNotMatch(control.debrief.summaryBullets.join(' '), /Anesthesia/);

  let state = resection();
  for (let i = 0; i < 3; i++) state = ask(state, 'opioid_bolus');
  state = close(tick(state, 300));
  const managed = state.debrief.complicationManagement;
  assert.ok(managed.score < control.debrief.complicationManagement.score);
  assert.ok(managed.breakdown.anesthesia.oversedatedSec >= 60);
  assert.match(state.debrief.summaryBullets.join(' '), /Anesthesia\..*oversedat/i);

  const log = exportSessionLog(state);
  assert.equal(log.anesthesia.requests.length, 3);
  assert.equal(log.anesthesia.requests[0].request, 'opioid_bolus');
  assert.ok(state.anesthesia.peakEtco2MmHg >= 50);
  assert.equal("peakEtco2MmHg" in log.anesthesia, false);
  assert.ok(state.anesthesia.nadirMapMmHg < 65);
  assert.equal("nadirMapMmHg" in log.anesthesia, false);
  JSON.stringify(log);
});

test('requests are refused outside surgery and for unknown names', () => {
  const preop = createInitialState(scenario, { seed: 1, mode: 'practice' });
  assert.equal(request(preop, 'opioid_bolus').event.reason, 'not_in_active_surgical_stage');
  assert.equal(request(mapping(), 'propofol').event.reason, 'unknown_request');
  const idle = request(mapping(), 'vasopressor');
  assert.equal(idle.event.ok, true);
  assert.equal(request(idle.state, 'vasopressor').event.reason, 'vasopressor_already_running');
});

test('the vitals note and the walkthrough coach name the one remedy for the most urgent problem', async () => {
  const { vitalsAdvice } = await import('../../viewer/sim/sim_anesthesia.js');
  const { createTutorialState, getTutorialStep, tutorialTransition } = await import('../../viewer/sim/sim_tutorial.js');
  assert.equal(vitalsAdvice(mapping()), null);

  const hurting = { ...mapping(), anesthesia: { ...mapping().anesthesia, painNrs: 8 } };
  assert.deepEqual([vitalsAdvice(hurting).id, vitalsAdvice(hurting).target], ['treat_pain', '[data-anesthesia-request="local_anesthetic"]']);

  const drowsy = ask(ask(mapping(), 'opioid_bolus'), 'opioid_bolus');
  assert.equal(vitalsAdvice(drowsy).id, 'lighten_sedation');

  let deep = ask(drowsy, 'opioid_bolus');
  assert.equal(vitalsAdvice(deep).id, 'raise_pressure');
  deep = ask(deep, 'vasopressor');
  assert.equal(vitalsAdvice(deep).id, 'lighten_sedation');
  for (let i = 0; i < 12; i++) deep = tick(deep, 10);
  const light = ask(ask(deep, 'lighten_sedation'), 'lighten_sedation');
  assert.deepEqual([vitalsAdvice(light).id, vitalsAdvice(light).target], ['coach_breathing', '[data-anesthesia-request="coach_breathing"]']);

  let tutorial = tutorialTransition(createTutorialState(), { type: 'START' }).state;
  const step = getTutorialStep(tutorial, hurting.stage, hurting);
  assert.equal(step.targetSelector, '[data-anesthesia-request="local_anesthetic"]');
  assert.match(step.actionCue, /pain/i);
});

const cstIndex = {
  querySphere: () => ({ tracts: { CST_L: { fraction: 0.5, minDistanceMm: 1, totalStreamlines: 100 } } }),
  queryAllDistances: () => [{ tractId: 'CST_L', minDistanceMm: 2 }],
};
const drowsyMapping = () => ask(ask(mapping(), 'opioid_bolus'), 'opioid_bolus');
const awaken = (state) => ask(ask(state, 'lighten_sedation'), 'lighten_sedation');

test('an unreadable trial earns no credit: not for the task, the calibration ramp, a tag or the next aspiration', () => {
  const wrongTask = { activeTaskId: 'line_bisection' };
  const trial = stimulate(drowsyMapping(), wrongTask).done.state;
  assert.equal(trial.stimHistory[0].stateConfound, 'sedation');
  const closed = send(trial, { type: 'CLOSE_CAVITY' }).state;
  assert.equal(closed.debrief.taskAppropriateness.breakdown.totalEvaluatedActions, 0);

  const tag = send(trial, { type: 'PLACE_TAG', point3: scenario.corticalTaskSites[0].point });
  assert.equal(tag.event.ok, false);
  assert.match(tag.event.message, /sedat/i);

  const low = awaken(stimulate(drowsyMapping(), { amplitudeMa: 2 }).done.state);
  const high = stimulate(tick(low, 10), { amplitudeMa: 5 }).done.state;
  assert.equal(high.calibration.skippedRampPenalty, true);
});

test('an involuntary 60 Hz motor response is still read in a drowsy patient', () => {
  const started = send(drowsyMapping(), {
    type: 'START_STIMULATION', point3: [0, 0, 0], durationSec: 3, amplitudeMa: 6, activeTaskId: 'finger_tapping',
  }, cstIndex);
  const done = send(started.state, { type: 'COMPLETE_STIMULATION' }, cstIndex).state;
  const trial = done.stimHistory[0];
  if (trial.deficitTriggered) assert.equal(trial.stateConfound ?? null, null);
  assert.equal(trial.hitTractId, 'CST_L');
});

test('requests wait for the stimulation train, and operating time moves the vitals', () => {
  const site = scenario.corticalTaskSites[0];
  const started = send(mapping(), { type: 'START_STIMULATION', point3: site.point, durationSec: 3, amplitudeMa: 3 });
  const refused = request(started.state, 'opioid_bolus');
  assert.equal(refused.event.ok, false);
  assert.equal(refused.event.reason, 'stimulation_in_progress');

  const supported = ask(ask(mapping(), 'vasopressor'), 'local_anesthetic');
  assert.equal(supported.anesthesia.pressorSec, 135);
});

test('the two dMEP loops do not fight: aspiration keeps a low-pressure drop, and Raise MAP ends with the alarm', () => {
  let low = resection();
  for (let i = 0; i < 3; i++) low = ask(low, 'opioid_bolus');
  low = tick(low, 200);
  const before = low.monitoring.mepAmplitudePct;
  assert.ok(before < 80 && getVitals(low).mapMmHg < 65);
  const step = send(low, { type: 'RESECT_VOXELS', point3: scenario.tumor_mesh.center, radiusMm: 5 });
  assert.ok(step.event.removedCount > 0);
  assert.ok(step.state.monitoring.mepAmplitudePct <= before, `dMEP ${step.state.monitoring.mepAmplitudePct}`);

  const alarm = send(resection(), { type: 'RESECT_VOXELS', point3: scenario.tumor_mesh.center, radiusMm: 5 }, cstIndex).state;
  assert.equal(alarm.perforatorIschemia.active, true);
  const raised = send(alarm, { type: 'RAISE_MAP' }).state;
  assert.equal(getVitals(raised).mapMmHg, 95);
  const recovered = tick(raised, 120);
  assert.equal(recovered.perforatorIschemia.active, false);
  assert.equal(recovered.perforatorIschemia.mapBoostActive, false);
  assert.ok(getVitals(recovered).mapMmHg < 85);
});

test('after an unreadable trial the calibration coach asks for a repeat, not for more current', async () => {
  const { getTutorialStep } = await import('../../viewer/sim/sim_tutorial.js');
  const sim = awaken(stimulate(drowsyMapping()).done.state);
  const step = getTutorialStep({ status: 'active', stepId: 'calibrate' }, sim.stage, sim);
  assert.doesNotMatch(step.checklist.map((c) => c.label).join(' '), /raise the current/i);
});

test('a motor site stimulated with the wrong task in a drowsy patient is unreadable, not a silent site', () => {
  const run = (state) => {
    const action = { type: 'START_STIMULATION', point3: [0, 0, 0], durationSec: 3, amplitudeMa: 4, activeTaskId: 'line_bisection' };
    const started = send(state, action, cstIndex);
    return send(started.state, { type: 'COMPLETE_STIMULATION' }, cstIndex).state.stimHistory[0];
  };
  const alert = run(mapping());
  assert.equal(alert.hitTractId, 'CST_L');
  assert.equal(alert.deficitTriggered, false);
  assert.equal(alert.afterdischargeTriggered, false);
  assert.equal(alert.stateConfound ?? null, null);
  assert.equal(run(drowsyMapping()).stateConfound, 'sedation');
});

test('the action that ends the awake window still counts its own operating time in the debrief', () => {
  const start = resection();
  const hurting = {
    ...start,
    awakeTimeRemainingSec: 10,
    anesthesia: { ...start.anesthesia, painNrs: 9.5, severePainSec: 55 },
  };
  const last = send(hurting, { type: 'RESECT_VOXELS', point3: scenario.tumor_mesh.center, radiusMm: 5 });
  assert.equal(last.event.type, 'AWAKE_WINDOW_EXPIRED');
  assert.equal(last.state.stage, 'DEBRIEF');
  assert.equal(last.state.anesthesia.severePainSec, 75);
  assert.equal(last.state.debrief.complicationManagement.breakdown.anesthesia.severePainSec, 75);
  assert.match(last.state.debrief.summaryBullets.join(' '), /severe untreated pain/);
  assert.deepEqual(last.event.debrief, last.state.debrief);
  assert.match(last.state.timeline.at(-1).summary, new RegExp(`Overall ${last.state.debrief.overall}/100`));
});

test('an aspiration under low pressure records the held dMEP, and recovery returns to the earlier value', () => {
  let low = resection();
  low = { ...low, monitoring: { ...low.monitoring, mepAmplitudePct: 85 } };
  for (let i = 0; i < 3; i++) low = ask(low, 'opioid_bolus');
  low = tick(low, 30);
  const held = low.monitoring.mepAmplitudePct;
  assert.ok(held < 85 && getVitals(low).mapMmHg < 65, `dMEP ${held}`);

  const step = send(low, { type: 'RESECT_VOXELS', point3: scenario.tumor_mesh.center, radiusMm: 5 });
  assert.ok(step.event.removedCount > 0);
  assert.ok(step.state.resectionHistory.at(-1).mepAmplitudePct <= held);
  assert.ok(step.event.monitoring.mepAmplitudePct <= held);
  assert.ok(step.state.timeline.at(-1).detail.mepPct <= held);

  const recovered = tick(awaken(low), 120);
  assert.ok(getVitals(recovered).mapMmHg >= 65);
  assert.equal(recovered.monitoring.mepAmplitudePct, 85);
  assert.equal(recovered.anesthesia.hypotensionMepDrop, false);
});

test('a displayed vital never shows an alarm value while the model is still below the threshold', async () => {
  const { vitalsAdvice } = await import('../../viewer/sim/sim_anesthesia.js');
  const base = mapping();
  const withA = (patch) => ({ ...base, anesthesia: { ...base.anesthesia, ...patch } });
  assert.equal(getVitals(withA({ painNrs: 6.96 })).painNrs, 6.9);
  assert.equal(getVitals(withA({ etco2MmHg: 49.6 })).etco2MmHg, 49);
  const nearlyLow = withA({ sedationPct: 62 });
  assert.equal(getVitals(nearlyLow).mapMmHg, 65);
  assert.notEqual(vitalsAdvice(nearlyLow)?.id, 'raise_pressure');
  const low = withA({ sedationPct: 63.2 });
  assert.equal(getVitals(low).mapMmHg, 64);
  assert.equal(vitalsAdvice(low).id, 'raise_pressure');
});

test('recovery after low pressure retains the pre-drop baseline after aspiration without overlap', () => {
  const nearIndex = {
    querySphere: () => ({ tracts: {} }),
    queryAllDistances: () => [{ tractId: 'CST_L', minDistanceMm: 7.9 }],
  };
  let low = resection();
  for (let i = 0; i < 3; i++) low = ask(low, 'opioid_bolus');
  low = tick(low, 30);
  assert.ok(low.monitoring.mepAmplitudePct < 92 && low.anesthesia.mepBeforeDropPct === 100);
  const step = send(low, { type: 'RESECT_VOXELS', point3: scenario.tumor_mesh.center, radiusMm: 5 }, nearIndex);
  assert.ok(step.event.removedCount > 0);
  assert.equal(step.state.monitoring.nearestMotorDistMm, 7.9);
  assert.equal(step.state.perforatorIschemia.active, false);
  const recovered = tick(awaken(step.state), 120);
  assert.ok(getVitals(recovered).mapMmHg >= 65);
  assert.equal(recovered.monitoring.mepAmplitudePct, 100);
});
