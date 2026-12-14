import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTutorialState,
  getTutorialStep,
  TUTORIAL_STATUSES,
  TUTORIAL_STEP_IDS,
  tutorialTransition,
} from '../../viewer/sim/sim_tutorial.js';

function send(state, event) {
  return tutorialTransition(state, event).state;
}

function startAt(stepId) {
  let state = send(createTutorialState(), { type: 'START' });
  while (state.stepId !== stepId) state = send(state, { type: 'NEXT' });
  return state;
}

test('tutorial defines a closed lifecycle and six ordered steps', () => {
  assert.deepEqual(TUTORIAL_STATUSES, ['welcome', 'active', 'completed', 'exited']);
  assert.deepEqual(TUTORIAL_STEP_IDS, [
    'battery', 'calibrate', 'classify_tag', 'ecog_ad', 'subcortical', 'debrief',
  ]);
  assert.deepEqual(createTutorialState(), { status: 'welcome', stepId: null });
  assert.equal(getTutorialStep(createTutorialState()), null);
  assert.equal(getTutorialStep(startAt('battery')).targetSelector, '#preopPanel');
});

test('battery and threshold steps advance only from accepted engine events', () => {
  const battery = startAt('battery');
  const inMapping = { stage: 'CORTICAL_MAPPING', mode: 'practice' };
  assert.equal(send(battery, {
    type: 'OBSERVE', simState: inMapping,
    simEvent: { type: 'BATTERY_SELECTED', ok: false },
  }).stepId, 'battery');
  const calibration = send(battery, {
    type: 'OBSERVE', simState: inMapping,
    simEvent: { type: 'BATTERY_SELECTED', ok: true },
  });
  assert.equal(calibration.stepId, 'calibrate');

  const incomplete = { ...inMapping, calibration: { calibrated: false } };
  assert.equal(send(calibration, {
    type: 'OBSERVE', simState: incomplete,
    simEvent: { type: 'STIMULATION_COMPLETED', ok: true, result: { surface: 'cortical', deficitTriggered: false } },
  }).stepId, 'calibrate');
  assert.equal(send(calibration, {
    type: 'OBSERVE', simState: { ...inMapping, calibration: { calibrated: true } },
    simEvent: { type: 'THRESHOLD_LOCKED', ok: true },
  }).stepId, 'classify_tag');
});

test('classification must precede tagging at the same site', () => {
  const classify = startAt('classify_tag');
  const point3 = [1, 2, 3];
  const tagged = {
    stage: 'CORTICAL_MAPPING', mode: 'practice',
    lastStimulation: { classified: true, point3 }, tags: [{ point3 }],
  };
  const misplaced = send(classify, {
    type: 'OBSERVE', simState: tagged,
    simEvent: { type: 'TAG_PLACED', ok: true, tag: { point3: [9, 9, 9] } },
  });
  assert.equal(misplaced.stepId, 'classify_tag');
  assert.equal(send(classify, {
    type: 'OBSERVE', simState: { ...tagged, lastStimulation: { classified: false, point3 } },
    simEvent: { type: 'TAG_PLACED', ok: true, tag: { point3 } },
  }).stepId, 'classify_tag');
  assert.equal(send(classify, {
    type: 'OBSERVE', simState: tagged,
    simEvent: { type: 'TAG_PLACED', ok: true, tag: { point3 } },
  }).stepId, 'ecog_ad');
});

test('afterdischarge irrigation waits for an accepted 0.5 mA step-down', () => {
  const ecog = startAt('ecog_ad');
  assert.equal(getTutorialStep(ecog, 'CORTICAL_MAPPING').targetSelector, '#stimDurationSelect');
  const irrigated = send(ecog, {
    type: 'OBSERVE',
    simState: { mode: 'practice', stage: 'CORTICAL_MAPPING', calibration: { postAdStepDownPending: true } },
    simEvent: { type: 'COLD_IRRIGATION_APPLIED', ok: true, clearedAfterdischarge: true },
  });
  assert.deepEqual(irrigated, { status: 'active', stepId: 'ecog_ad', phase: 'step_down' });
  assert.equal(getTutorialStep(irrigated, 'CORTICAL_MAPPING').targetSelector, '#stepDownBtn');
  assert.equal(send(irrigated, {
    type: 'OBSERVE',
    simState: { mode: 'practice', stage: 'CORTICAL_MAPPING', calibration: { postAdStepDownPending: true } },
    simEvent: { type: 'STIMULATOR_UPDATED', ok: true },
  }).stepId, 'ecog_ad');
  assert.equal(send(irrigated, {
    type: 'OBSERVE',
    simState: { mode: 'practice', stage: 'CORTICAL_MAPPING', calibration: { postAdStepDownPending: false } },
    simEvent: { type: 'STIMULATOR_UPDATED', ok: true },
  }).stepId, 'subcortical');

  const quiet = send(ecog, { type: 'NEXT' });
  assert.equal(quiet.stepId, 'subcortical', 'learners can skip a challenge if no afterdischarge occurs');
});

test('subcortical step requires real voxel removal and debrief requires confirmed closure', () => {
  const resection = startAt('subcortical');
  assert.equal(send(resection, {
    type: 'OBSERVE',
    simState: { mode: 'practice', stage: 'SUBCORTICAL_RESECTION', resectedVoxelIds: [] },
    simEvent: { type: 'VOXELS_RESECTED', ok: true, removedCount: 0 },
  }).stepId, 'subcortical');
  const debrief = send(resection, {
    type: 'OBSERVE',
    simState: { mode: 'practice', stage: 'SUBCORTICAL_RESECTION', resectedVoxelIds: ['v1'] },
    simEvent: { type: 'VOXELS_RESECTED', ok: true, removedCount: 1 },
  });
  assert.equal(debrief.stepId, 'debrief');
  assert.equal(send(debrief, {
    type: 'OBSERVE', simState: { mode: 'practice', stage: 'DEBRIEF' },
    simEvent: { type: 'CAVITY_CLOSED', ok: false },
  }).status, 'exited');
  assert.equal(send(debrief, {
    type: 'OBSERVE', simState: { mode: 'practice', stage: 'DEBRIEF' },
    simEvent: { type: 'CAVITY_CLOSED', ok: true },
  }).status, 'completed');
});

test('Back, skip, exit, and graded-mode changes keep the walkthrough contained', () => {
  const battery = startAt('battery');
  assert.equal(send(battery, { type: 'BACK' }).stepId, 'battery');
  assert.equal(send(battery, { type: 'NEXT' }).stepId, 'calibrate');
  assert.equal(send(startAt('debrief'), { type: 'NEXT' }).status, 'exited');
  assert.equal(send(startAt('calibrate'), { type: 'EXIT' }).status, 'exited');
  assert.equal(send(battery, {
    type: 'OBSERVE', simState: { mode: 'graded', stage: 'PREOP_BATTERY' }, simEvent: null,
  }).status, 'exited');
  assert.equal(getTutorialStep(startAt('calibrate'), 'SUBCORTICAL_RESECTION').hintWorldPoint3, null);
});

test('returning to Graded clears the current coaching instruction and target', () => {
  const state = send(startAt('calibrate'), {
    type: 'OBSERVE', simState: { mode: 'graded', stage: 'CORTICAL_MAPPING' },
  });
  assert.equal(getTutorialStep(state, 'CORTICAL_MAPPING'), null);
});

function assertChecklist(step, done, activeIndex, target) {
  assert(step.where);
  assert.deepEqual(step.checklist.map((item) => item.done), done);
  assert.deepEqual(step.checklist.map((item) => item.active), done.map((_, i) => i === activeIndex));
  assert.equal(step.targetSelector, target);
}

test('battery checklist follows the task selection and start button', () => {
  const guide = startAt('battery');
  const state = { stage: 'PREOP_BATTERY', selectedTaskIds: [] };
  assertChecklist(getTutorialStep(guide, state.stage, state), [false, false], 0, '#selectRecommendedBtn');
  state.selectedTaskIds = ['naming'];
  assertChecklist(getTutorialStep(guide, state.stage, state), [true, false], 1, '#startMappingBtn');
  state.stage = 'CORTICAL_MAPPING';
  assertChecklist(getTutorialStep(guide, state.stage, state), [true, true], -1, null);
});

test('calibration checklist follows the bipolar tool, stimulation, and locked threshold', () => {
  const guide = startAt('calibrate');
  const stage = 'CORTICAL_MAPPING';
  const state = { activeTool: 'tag', stimHistory: [] };
  assertChecklist(getTutorialStep(guide, stage, state), [false, false, false], 0, '#simToolPalette [data-tool="bipolar"]');
  state.activeTool = 'bipolar';
  assertChecklist(getTutorialStep(guide, stage, state), [true, false, false], 1, '#simViewport');
  state.stimHistory = [{}];
  assertChecklist(getTutorialStep(guide, stage, state), [true, true, false], 2, '#lockThresholdBtn');
  state.lastStimulation = { deficitTriggered: false, amplitudeMa: 1.5 };
  state.stimulator = { amplitudeMa: 1.5 };
  assertChecklist(getTutorialStep(guide, stage, state), [true, true, false], 2, '#stimAmplitudeUp');
  state.stimulator.amplitudeMa = 2;
  assertChecklist(getTutorialStep(guide, stage, state), [true, true, false], 2, '#simViewport');
  state.calibration = { calibrated: true };
  assertChecklist(getTutorialStep(guide, stage, state), [true, true, true], -1, null);
});

test('after an excluded trial the coach asks for a new observation before a call', () => {
  const state = { simState: 'IDLE', lastStimulation: { point3: [1, 2, 3], seizureTriggered: true } };
  const step = getTutorialStep(startAt('classify_tag'), 'CORTICAL_MAPPING', state);
  assert.equal(step.targetSelector, '#simViewport');
  assert.match(step.actionCue, /excluded/i);
  assert.ok(!step.checklist.some(entry => entry.id === 'classify'));
});

test('tagging checklist projects the most recent stimulation site', () => {
  const guide = startAt('classify_tag');
  const stage = 'CORTICAL_MAPPING';
  const point3 = [1, 2, 3];
  const state = { tool: 'bipolar', lastStimulation: { point3, classified: false }, tags: [] };
  const first = getTutorialStep(guide, stage, state);
  assertChecklist(first, [false, false, false], 0, '#deficitClassifier');
  assert.deepEqual(first.hintWorldPoint3, point3);
  state.lastStimulation.classified = true;
  assertChecklist(getTutorialStep(guide, stage, state), [true, false, false], 1, '#simToolPalette [data-tool="tag"]');
  state.tool = 'tag';
  const tagged = getTutorialStep(guide, stage, state);
  assertChecklist(tagged, [true, true, false], 2, '#simViewport');
  assert.deepEqual(tagged.hintWorldPoint3, point3);
  state.tags = [{ point3 }];
  assertChecklist(getTutorialStep(guide, stage, state), [true, true, true], -1, null);
});

test('ECoG checklist highlights the train, irrigation, and step-down in order', () => {
  const guide = startAt('ecog_ad');
  const stage = 'CORTICAL_MAPPING';
  const state = { simState: 'IDLE' };
  assertChecklist(getTutorialStep(guide, stage, state), [false, false, false], 0, '#stimDurationSelect');
  state.simState = 'AFTERDISCHARGE';
  assertChecklist(getTutorialStep(guide, stage, state), [true, false, false], 1, '#coldIrrigationBtn');
  state.simState = 'RECOVERY';
  const cleared = { ...guide, phase: 'step_down' };
  state.calibration = { postAdStepDownPending: true };
  assertChecklist(getTutorialStep(cleared, stage, state), [true, true, false], 2, '#stepDownBtn');
  state.calibration.postAdStepDownPending = false;
  assertChecklist(getTutorialStep(cleared, stage, state), [true, true, true], -1, null);
});

test('subcortical checklist interrupts aspiration for an active bleed', () => {
  const guide = startAt('subcortical');
  const state = { stage: 'CORTICAL_MAPPING', tool: 'bipolar', resectedVoxelIds: [] };
  assertChecklist(getTutorialStep(guide, state.stage, state), [false, false, false], 0, '#advanceStageBtn');
  state.stage = 'SUBCORTICAL_RESECTION';
  assertChecklist(getTutorialStep(guide, state.stage, state), [true, false, false], 1, '#simToolPalette [data-tool="aspirator"]');
  state.tool = 'aspirator';
  assertChecklist(getTutorialStep(guide, state.stage, state), [true, false, false], 1, '#simViewport');
  state.resectedVoxelIds.push('v1');
  state.hemostasis = { active: true };
  const bleed = getTutorialStep(guide, state.stage, state);
  assertChecklist(bleed, [true, true, false], 2, '#applyCottonoidBtn');
  assert.match(bleed.checklist[2].label, /Active bleed!.*Cottonoid \+ Warm Irrigation/);
  assert.equal(bleed.hintWorldPoint3, null);
});

test('debrief coaching handles a dMEP drop before asking the learner to close', () => {
  const guide = startAt('debrief');
  const state = { stage: 'SUBCORTICAL_RESECTION', perforatorIschemia: { active: true } };
  const alarm = getTutorialStep(guide, state.stage, state);
  assert.equal(alarm.targetSelector, '#raiseMapBtn');
  assert.match(alarm.checklist.find((item) => item.active).label, /Raise MAP \+ Pause/);
  state.perforatorIschemia = { active: true, resectionPaused: true, mapBoostActive: true };
  assert.equal(getTutorialStep(guide, state.stage, state).targetSelector, '#mapStatus');
  state.perforatorIschemia.active = false;
  assertChecklist(getTutorialStep(guide, state.stage, state), [false, false], 0, '#closeCavityBtn');
  state.stage = 'DEBRIEF';
  assertChecklist(getTutorialStep(guide, state.stage, state), [true, false], 1, '#debriefScorecard');
});
