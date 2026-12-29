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
  let evoked = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const preop = createInitialState(withBaseline(1), { seed, mode: 'practice' });
    const start = send(preop, { type: 'SELECT_BATTERY', taskIds: ['counting', 'do80_naming', 'pptt_semantic'] }).state;
    const t = trial(start, languageSite.point, { amplitudeMa: 4 }).stimHistory[0];
    if (!t.deficitTriggered) continue;
    evoked += 1;
    assert.equal(t.baselineError ?? false, false);
    assert.equal(t.trueDeficit, languageSite.responses.do80_naming);
  }
  assert.ok(evoked >= 6, `${evoked} evoked of 12`);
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

test('calling a baseline error normal is right, and a Negative Site tag on it costs nothing', () => {
  const close = (state) => send(state, { type: 'CLOSE_CAVITY' }).state.debrief;
  const state = trial(mapping(withBaseline(1)), quietPoint);
  for (const call of ['normal', 'anomia']) {
    const called = send(state, { type: 'CLASSIFY_RESPONSE', classifiedDeficit: call });
    assert.equal(called.state.classifications.at(-1).correct, true, call);
  }
  assert.equal(send(state, { type: 'CLASSIFY_RESPONSE', classifiedDeficit: 'speech_arrest' }).state.classifications.at(-1).correct, false);

  const negative = send(state, { type: 'PLACE_TAG', point3: quietPoint, classifiedDeficit: 'normal' }).state;
  assert.equal(negative.classifications.at(-1).correct, true);
  assert.equal(close(negative).mappingEfficiency.breakdown.baseline.taggedAsFunctional, 0);
  const functional = send(state, { type: 'PLACE_TAG', point3: quietPoint, classifiedDeficit: 'anomia' }).state;
  assert.equal(close(functional).mappingEfficiency.breakdown.baseline.taggedAsFunctional, 1);
});

test('the record of a baseline-error trial says so, on the timeline and in line bisection too', async () => {
  const state = trial(mapping(withBaseline(1)), quietPoint);
  const entry = state.timeline.findLast((t) => t.action === 'COMPLETE_STIMULATION');
  assert.match(entry.summary, /baseline/i);
  assert.doesNotMatch(entry.summary, /Silent/);
  assert.equal(entry.detail.baselineError, true);

  const { observeTask } = await import('../../viewer/sim/sim_dulip_responses.js');
  const { createTrialPrompt } = await import('../../viewer/sim/sim_dulip.js');
  const result = { ...state.stimHistory[0], activeTaskId: 'line_bisection', deficitType: 'neglect_shift', mode: 'penfield_60hz' };
  const seen = observeTask(createTrialPrompt('line_bisection', 0), result, 0, () => 0.5);
  assert.match(seen.line.diagnosticHint, /baseline/i);
  assert.ok(Math.abs(seen.lineBisectionOffsetPct) > 5);
});

test('the naming deficit also shows in the Double-Task, and beside a site that needs another task', () => {
  const start = send(createInitialState(withBaseline(1), { seed: 1337, mode: 'practice' }),
    { type: 'SELECT_BATTERY', taskIds: ['counting', 'double_task', 'pptt_semantic'] }).state;
  const dual = trial(start, quietPoint, { activeTaskId: 'double_task' }).stimHistory[0];
  assert.equal(dual.baselineError, true);
  assert.equal(dual.trueDeficit, 'anomia');

  const semanticOnly = base.corticalTaskSites.find((s) => !s.responses.counting);
  const withCounting = { ...base, patient_profile: { ...base.patient_profile, baselineDeficits: { counting: { deficitType: 'hesitation', errorRate: 1 } } } };
  const wrongTask = trial(mapping(withCounting), semanticOnly.point, { activeTaskId: 'counting' }).stimHistory[0];
  assert.equal(wrongTask.falseNegative, true, 'precondition: the site needs another task');
  assert.equal(wrongTask.baselineError, true);
});

test('a baseline-error trial is not a useful negative, and a tag that also rests on evoked errors keeps its credit', () => {
  const close = (state) => send(state, { type: 'CLOSE_CAVITY' }).state.debrief;
  const state = trial(mapping(withBaseline(1)), quietPoint);
  assert.equal(state.stimHistory[0].meaningfulNegative, false);

  const evoked = { ...state.stimHistory[0], stimIndex: 1, baselineError: undefined, deficitTriggered: true, deficitType: 'anomia' };
  const mixed = send({ ...state, stimHistory: [...state.stimHistory, evoked] },
    { type: 'PLACE_TAG', point3: quietPoint, classifiedDeficit: 'anomia' }).state;
  assert.equal(close(mixed).mappingEfficiency.breakdown.baseline.taggedAsFunctional, 0);
});

test('a task mismatch does not hide a baseline error on the line or picture card', async () => {
  const { observeTask } = await import('../../viewer/sim/sim_dulip_responses.js');
  const { createTrialPrompt } = await import('../../viewer/sim/sim_dulip.js');
  const mismatch = { falseNegative: { reason: 'wrong task' }, deficitType: 'neglect_shift' };
  const line = createTrialPrompt('line_bisection', 0);
  const normal = observeTask(line, mismatch, 0, () => 0.5);
  assert.equal(normal.line.status, 'normal');
  const baseline = { ...mismatch, baselineError: true };
  const shifted = observeTask(line, baseline, 0, () => 0.5, normal);
  assert.equal(shifted.line.status, 'neglect_shift');
  assert.ok(shifted.lineBisectionOffsetPct > 15);
  assert.match(shifted.line.blindDisplayText, /far to the right/);
  assert.doesNotMatch(shifted.line.blindDisplayText, /baseline|neglect/i);
  const held = observeTask(line, baseline, 0, () => assert.fail('mark changed'), shifted);
  assert.equal(held.lineBisectionOffsetPct, shifted.lineBisectionOffsetPct);
  assert.equal(observeTask(line, mismatch, 0, () => 0.5, held).line.status, 'normal');

  const picture = createTrialPrompt('pptt_semantic', 0);
  const missed = { ...mismatch, deficitType: 'semantic_paraphasia' };
  assert.equal(observeTask(picture, missed).pointedChoice, picture.correctChoice);
  const error = observeTask(picture, { ...missed, baselineError: true });
  assert.equal(error.pointedChoice, picture.wrongChoice);
  assert.ok(error.line.blindDisplayText.includes(picture.wrongChoice));
});

test('Practice explains the observed baseline error even if the site needed a different task', async () => {
  const { practiceHint, BASELINE_HINT } = await import('../../viewer/sim/sim_dulip_responses.js');
  const falseNegative = { reason: 'wrong task', clinicalNote: 'silent tract' };
  for (const site of [{ corticalSiteId: 'site' }, { hitTractId: 'tract' }]) {
    const result = { ...site, falseNegative };
    assert.equal(practiceHint({ ...result, baselineError: true }, 'generic hint'), BASELINE_HINT);
    assert.match(practiceHint(result, 'generic hint'), /Try a different task/);
    assert.doesNotMatch(practiceHint(result, 'generic hint'), /silent tract|wrong task/);
  }
});
