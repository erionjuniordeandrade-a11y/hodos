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
