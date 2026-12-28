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
  assert.equal(treated.anesthesia.sedationPct, hurt.anesthesia.sedationPct);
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
  assert.ok(log.anesthesia.peakEtco2MmHg >= 50);
  assert.ok(log.anesthesia.nadirMapMmHg < 65);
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
