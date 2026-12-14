import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialState, simTransition, exportSessionLog } from '../../viewer/sim/sim_fsm.js';
import { evaluateStimulation } from '../../viewer/sim/sim_neurophys.js';
import { getScenarioById, validateScenario } from '../../viewer/sim/sim_scenarios.js';
import { createEventHandlers } from '../../viewer/sim/sim_ui_events.js';
import { fullSpatialIndex } from './awake_sim_test_helpers.js';

const frontal = getScenarioById('left-insular-opercular');
const posterior = getScenarioById('left-posterior-temporal');
// Independent ray hits in the default camera, including points off the patch centers.
const operculum = [-52.4, 16.3, 13.3];
const temporal = [-58.3, -47.7, 16.6];
const dorsal = [-57.2, -47.2, 25.6];

test('cortical response maps are immutable and reject stale tasks, codes and duplicate sites', () => {
  const site = posterior.corticalTaskSites[0];
  assert.ok(Object.isFrozen(site.responses) && Object.isFrozen(site.point));
  for (const sites of [[site, site], [{ ...site, point: [0] }],
    [{ ...site, responses: { missing_task: 'anomia' } }], [{ ...site, responses: { do80_naming: 'unknown' } }]]) {
    assert.equal(validateScenario({ ...posterior, corticalTaskSites: sites }).valid, false);
  }
});

function fire(scenario, point3, activeTaskId, overrides = {}, seed = 1337) {
  const state = createInitialState(scenario, { mode: 'graded', seed });
  return evaluateStimulation(state, { point3, activeTaskId, surface: 'cortical', ...overrides }, fullSpatialIndex);
}

test('the two language cases respond on visible cortex at entry without inventing streamline hits', () => {
  for (const [scenario, point, task, expected] of [
    [frontal, operculum, 'counting', 'speech_arrest'],
    [frontal, operculum, 'do80_naming', 'speech_arrest'],
    [frontal, [-57.9, 1, 28.2], 'counting', 'speech_arrest'],
    [frontal, [-51.2, 30, 6.1], 'do80_naming', 'anomia'],
    [frontal, [-51.2, 30, 6.1], 'double_task', 'anomia'],
    [posterior, temporal, 'do80_naming', 'anomia'],
    [posterior, [-60.1, -43.5, 14.2], 'do80_naming', 'anomia'],
    [posterior, temporal, 'repetition_phonological', 'phonological_paraphasia'],
    [posterior, dorsal, 'repetition_phonological', 'phonological_paraphasia'],
    [posterior, [-57.7, -46.2, 30.3], 'do80_naming', 'phonological_paraphasia'],
  ]) {
    const result = fire(scenario, point, task);
    assert.equal(result.trueDeficit, expected, [scenario.id, point, task].join(' '));
    assert.ok(result.corticalSiteId);
    assert.equal(result.hitTractId, null);
    assert.equal(result.hitFraction, 0);
    assert.equal(result.taskAppropriate, true);
    assert.equal(result.falseNegative, null);
    assert.equal(result.siteTrialUpdate.positiveTrials, 1);
  }
});

test('responses stay focal, case-specific, task-specific and limited to cortical LF mapping', () => {
  for (const [scenario, point, task, overrides] of [
    [frontal, [-59.1, -10.2, 2.9], 'counting'],
    [posterior, [-54.1, -61, -1.6], 'do80_naming'],
    [posterior, operculum, 'counting'],
    [frontal, temporal, 'do80_naming'],
    [getScenarioById('left-sma-frontal'), operculum, 'counting'],
    [getScenarioById('right-parietal'), temporal, 'do80_naming'],
    [posterior, temporal, 'do80_naming', { amplitudeMa: 1 }],
    [posterior, temporal, 'do80_naming', { mode: 'taniguchi_hf' }],
    [posterior, temporal, 'do80_naming', { surface: 'subcortical' }],
  ]) {
    const result = fire(scenario, point, task, overrides);
    assert.equal(result.trueDeficit, 'normal');
    assert.equal(result.corticalSiteId, null);
  }
  const mismatch = fire(posterior, temporal, 'visual_field_naming');
  assert.equal(mismatch.trueDeficit, 'normal');
  assert.equal(mismatch.taskAppropriate, false);
  assert.equal(mismatch.meaningfulNegative, false);
  assert.ok(mismatch.falseNegative.corticalSiteId);
  assert.ok(mismatch.falseNegative.validTasks.includes('do80_naming'));
  assert.equal(mismatch.siteTrialUpdate, null);
  const below = fire(posterior, temporal, 'do80_naming', { amplitudeMa: 1 });
  assert.equal(below.meaningfulNegative, false);
  assert.equal(below.siteTrialUpdate, null);
  assert.equal(fire(posterior, [-54.1, -61, -1.6], 'do80_naming').meaningfulNegative, true);
  const deep = fire(posterior, [-37.5, -35.8, 28.1], 'repetition_phonological',
    { surface: 'subcortical', amplitudeMa: 3 });
  assert.equal(deep.hitTractId, 'AF_L');
  assert.equal(deep.trueDeficit, 'phonological_paraphasia');
});

test('overlapping cortical observations preserve tract-dependent complications and compatible tasks', () => {
  const withoutSites = { ...frontal, corticalTaskSites: [] };
  const original = fire(withoutSites, operculum, 'counting', { amplitudeMa: 5 });
  assert.equal(original.hitTractId, 'FAT_L');
  assert.ok(original.adProbability > 0);
  const overlap = fire(frontal, operculum, 'counting', { amplitudeMa: 5 });
  assert.ok(overlap.corticalSiteId);
  assert.equal(overlap.hitTractId, original.hitTractId);
  assert.equal(overlap.hitFraction, original.hitFraction);
  assert.equal(overlap.reproducibilityProb, original.reproducibilityProb);
  assert.equal(overlap.adProbability, original.adProbability);
  assert.equal(overlap.afterdischargeTriggered, original.afterdischargeTriggered);
  assert.equal(overlap.siteTrialUpdate, null);
  const alternate = fire(frontal, operculum, 'repetition_phonological', { amplitudeMa: 4.5 });
  assert.equal(alternate.hitTractId, 'AF_L');
  assert.equal(alternate.trueDeficit, 'phonological_paraphasia');
  assert.equal(alternate.falseNegative, null);
  const naming = fire(frontal, [-50.6, 18.4, 19.8], 'do80_naming', { amplitudeMa: 3 });
  assert.equal(naming.corticalSiteId, 'frontal-opercular');
  assert.equal(naming.hitTractId, 'AF_L');
  assert.equal(naming.trueDeficit, 'phonological_paraphasia');
});

test('low-current controls away from the relevant cortical site still count as negatives', () => {
  const control = [-54.1, -61, -1.6];
  const remote = fire(posterior, control, 'do80_naming', { amplitudeMa: 1 });
  assert.equal(remote.meaningfulNegative, true);
  assert.equal(remote.siteTrialUpdate.totalTrials, 1);
  const sham = fire(posterior, control, 'do80_naming', { amplitudeMa: 0 });
  assert.equal(sham.meaningfulNegative, false);
  assert.equal(sham.siteTrialUpdate, null);
});

test('a cortical trial uses the seeded response and afterdischarge rules', () => {
  const outcomes = Array.from({ length: 64 }, (_, i) => fire(posterior, temporal, 'do80_naming', {}, i + 1));
  assert.ok(outcomes.some(r => r.deficitTriggered));
  const miss = outcomes.find(r => r.probabilisticMiss);
  assert.ok(miss);
  assert.equal(miss.trueDeficit, 'normal');
  assert.equal(miss.meaningfulNegative, false);
  const invalid = fire(posterior, temporal, 'do80_naming', { durationSec: 9 });
  assert.equal(invalid.afterdischargeTriggered, true);
  assert.equal(invalid.siteTrialUpdate, null);
});

test('a completed trial that exhausts the clock carries the patient observation into debrief', () => {
  const s = createInitialState(posterior, { mode: 'graded', seed: 1337 });
  const ready = simTransition(s, { type: 'SELECT_BATTERY', taskIds: ['do80_naming'] }).state;
  const start = simTransition({ ...ready, awakeTimeRemainingSec: 12 },
    { type: 'START_STIMULATION', point3: temporal }, fullSpatialIndex);
  const end = simTransition(start.state, { type: 'COMPLETE_STIMULATION' }, fullSpatialIndex);
  assert.equal(end.event.type, 'AWAKE_WINDOW_EXPIRED');
  assert.equal(end.event.trueDeficit, 'anomia');
  const observed = [];
  const ui = createEventHandlers({
    getViewport: () => null,
    simAudio: { stopStimMonitor() {} },
    consoleUi: { releaseEmg() {}, showAlert() {} },
    patientUi: {
      cancelLiveSpeech: () => observed.push('cancelled'),
      handleStimulationResult(result) {
        observed.push(result.trueDeficit);
        return 'I know it, I can’t say it…';
      },
    },
    debriefUi: { enterDebrief: (_, finalAnswer) => observed.push(finalAnswer) },
  });
  ui.handleAcceptedEvent(start.state, end.state, end.event);
  assert.deepEqual(observed, ['anomia', 'I know it, I can’t say it…']);
});

test('repeated graded responses are confirmed, classified and exported as cortical observations', () => {
  const step = (state, type, args) => simTransition(state, { type, ...args }, fullSpatialIndex);
  let s = createInitialState(posterior, { mode: 'graded', seed: 1337 });
  s = step(s, 'SELECT_BATTERY', { taskIds: ['do80_naming'] }).state;
  for (let i = 0; i < 2; i++) {
    const start = step(s, 'START_STIMULATION', { point3: temporal });
    assert.equal(start.event.preview.trueDeficit, 'anomia');
    assert.equal(start.state.rngState, s.rngState);
    const done = step(start.state, 'COMPLETE_STIMULATION');
    assert.equal(done.event.trueDeficit, 'anomia');
    const call = step(done.state, 'CLASSIFY_RESPONSE', { classifiedDeficit: 'anomia' });
    assert.equal(call.event.classification.correct, true);
    s = step(call.state, 'FINISH_RESPONSE_WINDOW').state;
  }
  assert.equal(s.calibration.calibrationMethod, 'positive_response');
  const log = exportSessionLog(s);
  const trials = log.timeline.filter(e => e.action === 'COMPLETE_STIMULATION');
  assert.equal(trials.length, 2);
  for (const { detail, summary } of trials) {
    assert.equal(detail.hitTractId, null);
    assert.ok(detail.corticalSiteId);
    assert.equal(detail.activeTaskId, 'do80_naming');
    assert.doesNotMatch(summary, /null|undefined/);
  }
});
