import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialState, simTransition } from '../../viewer/sim/sim_fsm.js';
import { SCENARIOS } from '../../viewer/sim/sim_scenarios.js';

const base = SCENARIOS[0];
const withBaseline = (errorRate) => ({
  ...base,
  patient_profile: { ...base.patient_profile, baselineDeficits: { do80_naming: { deficitType: 'anomia', errorRate } } },
});
const send = (state, action) => simTransition(state, action, null);
const quietPoint = base.craniotomy_window.center;
const languageSite = base.corticalTaskSites.find((s) => s.responses.do80_naming);

function mapping(scenario) {
  const preop = createInitialState(scenario, { seed: 1337, mode: 'practice' });
  return send(preop, { type: 'SELECT_BATTERY', taskIds: ['counting', 'do80_naming', 'pptt_semantic'] }).state;
}

function trial(state, point3, extra = {}) {
  const started = send(state, {
    type: 'START_STIMULATION', point3, durationSec: 3, amplitudeMa: 3, activeTaskId: 'do80_naming', ...extra,
  });
  assert.equal(started.event.ok, true, started.event.reason);
  const done = send(started.state, { type: 'COMPLETE_STIMULATION' }).state;
  return send(done, { type: 'TICK_TIME', deltaSec: 20 }).state;
}

test('a patient with a baseline naming deficit makes errors that the stimulation site did not cause', () => {
  let state = mapping(withBaseline(1));
  for (let i = 0; i < 3; i++) state = trial(state, quietPoint);
  for (const t of state.stimHistory) {
    assert.equal(t.baselineError, true);
    assert.equal(t.deficitTriggered, false);
    assert.equal(t.trueDeficit, 'anomia');
  }
  assert.equal(Object.values(state.siteTrials).some((s) => s.confirmed), false);

  const sham = trial(mapping(withBaseline(1)), quietPoint, { amplitudeMa: 0 });
  assert.equal(sham.stimHistory[0].baselineError, true, 'a zero-current trial samples the baseline');
});

test('a case without baseline deficits behaves exactly as before, and a zero rate never errs', () => {
  const plain = trial(trial(mapping(base), quietPoint), quietPoint);
  const zero = trial(trial(mapping(withBaseline(0)), quietPoint), quietPoint);
  assert.equal(plain.stimHistory[0].deficitTriggered, false);
  assert.equal(plain.stimHistory.some((t) => t.baselineError), false);
  assert.equal(zero.stimHistory.some((t) => t.baselineError), false);
  const noBaseline = { ...base, patient_profile: { ...base.patient_profile, baselineDeficits: {} } };
  assert.equal(trial(trial(mapping(noBaseline), quietPoint), quietPoint).rngState, plain.rngState);
});

test('a stimulation-evoked error at a language site is still read as the site response', () => {
  const state = trial(mapping(withBaseline(1)), languageSite.point, { amplitudeMa: 4 });
  const t = state.stimHistory[0];
  if (t.deficitTriggered) assert.equal(t.baselineError ?? false, false);
  else assert.equal(t.baselineError, true);
});

test('a tag placed on baseline errors alone is reported and earns no mapping credit', () => {
  const close = (state) => send(state, { type: 'CLOSE_CAVITY' }).state.debrief;
  let state = mapping(withBaseline(1));
  for (let i = 0; i < 2; i++) state = trial(state, quietPoint);
  // One site confirmed elsewhere, so the mapping score is not capped as an unmapped case.
  const elsewhere = { center: [0, 60, 0], confirmed: true, totalTrials: 3, positiveTrials: 3, recentOutcomes: [true, true, true] };
  state = { ...state, siteTrials: { ...state.siteTrials, elsewhere } };
  const untagged = close(state);
  assert.equal(untagged.mappingEfficiency.breakdown.baseline.errors, 2);
  assert.equal(untagged.mappingEfficiency.breakdown.baseline.taggedAsFunctional, 0);
  assert.match(untagged.summaryBullets.join(' '), /Baseline\. 2 task errors/);

  const tagged = send(state, { type: 'PLACE_TAG', point3: quietPoint, classifiedDeficit: 'anomia' });
  assert.equal(tagged.event.ok, true);
  const debrief = close(tagged.state);
  assert.equal(debrief.mappingEfficiency.breakdown.baseline.taggedAsFunctional, 1);
  assert.ok(debrief.mappingEfficiency.score < untagged.mappingEfficiency.score,
    `${debrief.mappingEfficiency.score} vs ${untagged.mappingEfficiency.score}`);
  assert.match(debrief.summaryBullets.join(' '), /1 tagged as a functional site/);

  const plain = close(trial(mapping(base), quietPoint));
  assert.equal(plain.mappingEfficiency.breakdown.baseline.errors, 0);
  assert.doesNotMatch(plain.summaryBullets.join(' '), /Baseline\./);
});

test('the patient shows a baseline error like any other error, and Practice names it as baseline', async () => {
  const { observeTask, previewLiveInterruption } = await import('../../viewer/sim/sim_dulip_responses.js');
  const { createTrialPrompt } = await import('../../viewer/sim/sim_dulip.js');
  const state = trial(mapping(withBaseline(1)), quietPoint);
  const result = { ...state.stimHistory[0], mode: 'penfield_60hz' };
  const prompt = createTrialPrompt('do80_naming', 0);
  const seen = observeTask(prompt, result, 0, () => 0.5);
  assert.match(seen.line.diagnosticHint, /baseline/i);
  assert.notEqual(seen.line.status, 'normal');
  assert.ok(previewLiveInterruption(prompt, result, 'This is a'), 'the live utterance breaks too');
  assert.equal(observeTask(prompt, { ...result, baselineError: false, deficitType: null }, 0, () => 0.5).line, undefined);
});
