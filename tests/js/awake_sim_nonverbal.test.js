import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, simTransition } from '../../viewer/sim/sim_fsm.js';
import { needsCall } from '../../viewer/sim/sim_rehearsal.js';
import { computeDebriefScore } from '../../viewer/sim/sim_neurophys_score.js';
import { evaluateStimulation } from '../../viewer/sim/sim_neurophys.js';
import { getScenarioById } from '../../viewer/sim/sim_scenarios.js';
import { getEmgRecruitment } from '../../viewer/sim/sim_emg.js';
import { createTrialPrompt } from '../../viewer/sim/sim_dulip.js';
import { buildPatientResponse, createLiveUtterance, observeTask, previewLiveInterruption } from '../../viewer/sim/sim_dulip_responses.js';
import { fullSpatialIndex } from './awake_sim_test_helpers.js';

const sma = getScenarioById('left-sma-frontal');
const right = getScenarioById('right-parietal');
const temporal = getScenarioById('left-posterior-temporal');
const frontal = getScenarioById('left-insular-opercular');
const arm = [-16.5, 2.9, 66.8];
const parietal = [52.6, -48.7, 41.7];
const semantic = [-58.8, -45.4, -9.4];

test('excluded responses never request or accept a call or a classified tag, even after recovery', () => {
  const step = (s, type, fields) => simTransition(s, { type, ...fields }, fullSpatialIndex);
  const initial = createInitialState(sma, { mode: 'graded', seed: 1337 });
  let s = step(initial, 'SELECT_BATTERY', { taskIds: ['finger_tapping'] }).state;
  for (const [durationSec, flag] of [[9, 'invalidatedByAd'], [2, 'seizureTriggered']]) {
    const start = step(s, 'START_STIMULATION', { point3: arm, durationSec });
    s = step(start.state, 'COMPLETE_STIMULATION').state;
    assert.equal(s.lastStimulation[flag], true);
    assert.equal(needsCall(s), false);
    const recovered = step(s, 'TICK_TIME', { deltaSec: 60 }).state;
    assert.equal(needsCall(recovered), false);
    for (const type of ['CLASSIFY_RESPONSE', 'PLACE_TAG']) {
      const action = step(recovered, type, { point3: arm, label: 'Control', classifiedDeficit: 'normal' });
      assert.equal(action.event.ok, false);
      assert.equal(action.state.classifications.length, 0);
    }
  }
  const scored = computeDebriefScore({ ...s, classifications: [{ stimIndex: 1, correct: true }] });
  assert.equal(scored.diagnosticAccuracy.total, 0);
});

test('invalid trials cannot preview a task-specific movement or speech interruption', () => {
  for (const [sc, point, task] of [[sma, arm, 'finger_tapping'], [frontal, [-52.4, 16.3, 13.3], 'counting'],
    [right, parietal, 'double_task'], [temporal, semantic, 'pptt_semantic']]) {
    const trial = createTrialPrompt(task, 0);
    const res = fire(sc, point, task, { durationSec: 9 });
    assert.ok(res.deficitTriggered && res.invalidatedByAd);
    assert.equal(previewLiveInterruption(trial, res, ''), null);
    const feedback = observeTask(trial, res);
    assert.equal(feedback.invalid, true);
    assert.equal(feedback.result, undefined);
    assert.equal(feedback.pointedChoice, undefined);
  }
});

test('a held line trial keeps one mark only if its final result is still valid', () => {
  const trial = createTrialPrompt('line_bisection', 0);
  const preview = fire(right, parietal, trial.taskId, { durationSec: 0.5 });
  const short = fire(right, parietal, trial.taskId, { durationSec: 2 });
  const held = fire(right, parietal, trial.taskId, { durationSec: 9 });
  const first = observeTask(trial, preview, 0, () => 0.3);
  assert.ok(first.lineBisectionOffsetPct > 15);
  const valid = observeTask(trial, short, 0, () => assert.fail('mark changed'), first);
  assert.equal(valid.line, first.line);
  assert.ok(held.invalidatedByAd);
  for (const result of [held, { ...short, seizureTriggered: true }]) {
    const invalid = observeTask(trial, result, 0, Math.random, first);
    assert.equal(invalid.invalid, true);
    assert.equal(invalid.line, undefined);
    assert.equal(invalid.lineBisectionOffsetPct, undefined);
  }
});

test('a concurrent motor response overrides an HF task miss on line and picture cards', () => {
  for (const task of ['line_bisection', 'pptt_semantic']) {
    const trial = createTrialPrompt(task, 0);
    const motor = fire(sma, [-26.9, -26.2, 54], task, { mode: 'taniguchi_hf' });
    assert.ok(motor.mepReadout.mepTriggered);
    const result = { ...motor, falseNegative: { reason: 'hf_mode_misses_language' } };
    const feedback = observeTask(trial, result);
    assert.match(previewLiveInterruption(trial, result, '').text, /hand jerks/);
    assert.equal(feedback.line, undefined);
    assert.equal(feedback.lineBisectionOffsetPct, undefined);
    assert.equal(feedback.pointedChoice, undefined);
  }
});

test('fatigue does not turn a pointing or movement task into a spoken description', () => {
  for (const task of ['finger_tapping', 'pptt_semantic', 'line_bisection']) {
    const prompt = createTrialPrompt(task, 0);
    const response = buildPatientResponse({ prompt, fatigue: 1, rng: () => 0 });
    assert.equal(response.status, 'normal');
    assert.ok(!response.speechText.includes(prompt.expectedResponse));
    if (task === 'line_bisection') assert.ok(Number.isFinite(response.neglectOffsetPct));
    else assert.equal(response.speechText, '');
  }
  const prompt = createTrialPrompt('do80_naming', 0);
  assert.equal(buildPatientResponse({ prompt, fatigue: 1, rng: () => 0 }).status, 'hesitation');
});

function fire(scenario, point3, activeTaskId, overrides = {}) {
  const s = createInitialState(scenario, { mode: 'graded', seed: 1337 });
  return evaluateStimulation(s, { activeTaskId, point3, surface: 'cortical', ...overrides }, fullSpatialIndex);
}

test('real cortical contacts can interrupt movement, spatial attention and associations at entry', () => {
  for (const [sc, point, task, expected] of [
    [sma, arm, 'finger_tapping', 'motor_arrest'],
    [sma, [-33.4, -15.1, 66.1], 'double_task', 'motor_arrest'],
    [frontal, [-57.9, 1, 28.2], 'finger_tapping', 'motor_arrest'],
    [right, parietal, 'line_bisection', 'neglect_shift'],
    [right, [60.4, -33.2, 37.3], 'double_task', 'neglect_shift'],
    [temporal, semantic, 'pptt_semantic', 'semantic_paraphasia'],
    [frontal, [-43.8, 26, -9.1], 'pptt_semantic', 'semantic_paraphasia'],
  ]) {
    const result = fire(sc, point, task);
    assert.equal(result.trueDeficit, expected, sc.id + ' ' + task);
    assert.ok(result.corticalSiteId);
    assert.equal(result.hitTractId, null);
    assert.deepEqual(getEmgRecruitment(result, sc), {});
    assert.equal(result.siteTrialUpdate.positiveTrials, 1);
    assert.equal(fire(sc, point, task, { surface: 'subcortical' }).trueDeficit, 'normal');
    assert.equal(fire(sc, point, task, { corticalContact: false }).trueDeficit, 'normal');
    assert.equal(fire(sc, point, task, { amplitudeMa: 1 }).trueDeficit, 'normal');
  }
  for (const [sc, p, task] of [
    [sma, [-35.7, 14.8, 51.3], 'finger_tapping'],
    [right, [43.7, -28.1, 48.4], 'line_bisection'],
    [temporal, [-54.1, -61, -1.6], 'pptt_semantic'],
  ]) {
    const result = fire(sc, p, task);
    assert.equal(result.trueDeficit, 'normal');
    assert.equal(result.corticalSiteId, null);
  }
  assert.equal(fire(right, parietal, 'finger_tapping').taskAppropriate, false);
  assert.equal(fire(sma, arm, 'do80_naming').trueDeficit, 'normal');
});

test('a dual task distinguishes missing speech, interrupted movement and loss of attention', () => {
  const prompt = createTrialPrompt('double_task', 0);
  assert.match(createLiveUtterance(prompt).textAt(3.95), /bridge/i);
  const interrupt = (sc, p) => previewLiveInterruption(prompt, fire(sc, p, 'double_task'), 'This is a');
  const speech = interrupt(frontal, [-52.4, 16.3, 13.3]);
  assert.match(speech.text, /silent/i);
  assert.doesNotMatch(speech.text, /hand stops/i);
  const movement = interrupt(sma, arm);
  assert.match(movement.text, /stops/i);
  assert.match(movement.text, /bridge/i);
  assert.match(movement.recovery, /resumes/i);
  const attention = interrupt(right, parietal);
  assert.match(attention.text, /left arm/i);
  assert.match(attention.text, /bridge/i);
  assert.doesNotMatch(attention.text, /neglect|SLF|tract/i);
});

test('a true HF response identifies the same muscle in the patient observation and EMG', () => {
  const prompt = createTrialPrompt('finger_tapping', 0);
  for (const [point, channel] of [[[-26.9, -26.2, 54], 'hand'], [[-14.7, -24.5, 71.2], 'leg']]) {
    const r = fire(sma, point, prompt.taskId, { mode: 'taniguchi_hf' });
    assert.equal(r.trueDeficit, 'mep_twitch');
    assert.ok(getEmgRecruitment(r, sma)[channel]);
    assert.equal(r.corticalSiteId, null);
    const observed = previewLiveInterruption(prompt, r, '');
    assert.match(observed.text, new RegExp(channel, 'i'));
    assert.doesNotMatch(observed.text, /CST|MEP|steady|rhythmically/i);
    const sham = fire(sma, point, prompt.taskId, { mode: 'taniguchi_hf', amplitudeMa: 0 });
    assert.equal(previewLiveInterruption(prompt, sham, ''), null);
  }
});
