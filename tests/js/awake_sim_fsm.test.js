import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  CLINICAL_STAGES,
  SIM_STATES,
  TOOLS,
  createInitialState,
  simTransition,
  buildReplayFrames,
  exportSessionLog,
} from '../../viewer/sim/sim_fsm.js';
import { computeDebriefScore } from '../../viewer/sim/sim_neurophys.js';
import {
  insularSpatialIndex,
  IFOF_DENSE,
  makeScenario,
} from './awake_sim_test_helpers.js';

describe('sim_fsm.js — explicit state machine, determinism, calibration, classification & replay', () => {
  test('exports frozen state lists and never mutates input state', () => {
    assert.ok(Object.isFrozen(CLINICAL_STAGES));
    assert.ok(Object.isFrozen(SIM_STATES));
    assert.ok(Object.isFrozen(TOOLS));
    assert.deepEqual([...CLINICAL_STAGES], ['PREOP_BATTERY', 'CORTICAL_MAPPING', 'SUBCORTICAL_RESECTION', 'DEBRIEF']);
    assert.deepEqual([...SIM_STATES], ['IDLE', 'STIMULATING', 'RESPONSE_WINDOW', 'AFTERDISCHARGE', 'SEIZURE', 'RECOVERY']);
    assert.deepEqual([...TOOLS], ['bipolar', 'monopolar', 'aspirator', 'tag', 'cautery']);

    const scenario = makeScenario();
    const s0 = createInitialState(scenario, { seed: 42, mode: 'graded' });
    const snapshot = JSON.stringify(s0);
    const { state: s1, event } = simTransition(s0, {
      type: 'SELECT_BATTERY',
      taskIds: ['do80_naming', 'pptt_semantic'],
    });
    assert.equal(event.ok, true);
    assert.equal(s1.stage, 'CORTICAL_MAPPING');
    assert.equal(JSON.stringify(s0), snapshot, 'initial state must remain untouched');
  });

  test('SELECT_BATTERY enforces battery time budget before entering CORTICAL_MAPPING', () => {
    const scenario = makeScenario({ battery_budget_sec: 160 });
    const s0 = createInitialState(scenario, { seed: 7, mode: 'graded' });

    const bad = simTransition(s0, {
      type: 'SELECT_BATTERY',
      taskIds: ['do80_naming', 'pptt_semantic', 'repetition_phonological'],
    });
    assert.equal(bad.event.ok, false);
    assert.equal(bad.event.reason, 'budget_exceeded');
    assert.equal(bad.state.stage, 'PREOP_BATTERY');

    const good = simTransition(s0, {
      type: 'SELECT_BATTERY',
      taskIds: ['do80_naming', 'counting'],
    });
    assert.equal(good.event.ok, true);
    assert.equal(good.state.stage, 'CORTICAL_MAPPING');
    assert.equal(good.state.activeTaskId, 'do80_naming');
  });

  test('Practice Mode bypasses battery budget cap for all 8 tasks and pre-populates recommended tasks', () => {
    const allEight = [
      'counting',
      'do80_naming',
      'pptt_semantic',
      'repetition_phonological',
      'line_bisection',
      'finger_tapping',
      'double_task',
      'visual_field_naming',
    ];
    const scenario = makeScenario({ battery_budget_sec: 300 });

    // Graded Mode strictly blocks all 8 tasks (530s > 300s)
    const graded = createInitialState(scenario, { seed: 19, mode: 'graded' });
    assert.deepEqual(graded.selectedTaskIds, []);
    const gradedOver = simTransition(graded, { type: 'SELECT_BATTERY', taskIds: allEight });
    assert.equal(gradedOver.event.ok, false);
    assert.equal(gradedOver.event.reason, 'budget_exceeded');
    assert.equal(gradedOver.state.stage, 'PREOP_BATTERY');

    // Switching Graded -> Practice in PREOP_BATTERY pre-populates recommended_tasks
    const switched = simTransition(graded, { type: 'SET_MODE', mode: 'practice' });
    assert.equal(switched.event.ok, true);
    assert.deepEqual(switched.state.selectedTaskIds, scenario.recommended_tasks);

    // Practice Mode initial state also pre-populates recommended_tasks
    const practice = createInitialState(scenario, { seed: 19, mode: 'practice' });
    assert.deepEqual(practice.selectedTaskIds, scenario.recommended_tasks);
    assert.equal(practice.activeTaskId, scenario.recommended_tasks[0]);

    // Practice Mode accepts all 8 tasks past battery_budget_sec (530s > 300s)
    const practiceAll = simTransition(practice, { type: 'SELECT_BATTERY', taskIds: allEight });
    assert.equal(practiceAll.event.ok, true);
    assert.equal(practiceAll.event.budgetBypassed, true);
    assert.equal(practiceAll.state.stage, 'CORTICAL_MAPPING');
    assert.equal(practiceAll.state.selectedTaskIds.length, 8);
  });

  test('Double-Task swap synergy fits left-insular loadout under 360 s & Practice preloads optimal_loadout', () => {
    const optimal = ['counting', 'double_task', 'pptt_semantic', 'repetition_phonological'];
    const scenario = makeScenario({ battery_budget_sec: 360, optimal_loadout: optimal });
    const s0 = createInitialState(scenario, { seed: 29, mode: 'graded' });

    const practiceOpt = createInitialState(scenario, { seed: 29, mode: 'practice' });
    assert.deepEqual(practiceOpt.selectedTaskIds, optimal);

    // Raw 400 s - 125 s excluded standalone naming (75) + motor (50) = 275 s <= 360 s
    const montpellierSet = [...optimal, 'do80_naming', 'finger_tapping'];
    const ok = simTransition(s0, { type: 'SELECT_BATTERY', taskIds: montpellierSet });
    assert.equal(ok.event.ok, true);
    assert.equal(ok.event.rawCostSec, 400);
    assert.equal(ok.event.mergeSavingsSec, 125);
    assert.equal(ok.event.totalCostSec, 275);
    assert.equal(ok.state.stage, 'CORTICAL_MAPPING');

    // Adding unrelated line_bisection (60) + visual_field_naming (65) -> 400 s > 360 s blocked
    const over = simTransition(s0, {
      type: 'SELECT_BATTERY',
      taskIds: [...montpellierSet, 'line_bisection', 'visual_field_naming'],
    });
    assert.equal(over.event.ok, false);
    assert.equal(over.event.reason, 'budget_exceeded');
    assert.equal(over.event.totalCostSec, 400);
    assert.equal(over.state.stage, 'PREOP_BATTERY');
  });

  test('Stimulator ceilings, polarity auto-switch, AD tag block & post-AD step-down prompt', () => {
    const scenario = makeScenario();
    let s = createInitialState(scenario, { seed: 71, mode: 'graded' });
    assert.equal(s.stimulator.polarity, 'biphasic');
    assert.equal(s.stimulator.isiMs, null);
    s = simTransition(s, { type: 'SELECT_BATTERY', taskIds: ['do80_naming', 'pptt_semantic'] }).state;

    // 60 Hz Penfield soft-capped at 6.0 mA
    s = simTransition(s, { type: 'SET_STIMULATOR', amplitudeMa: 9.0, mode: 'penfield_60hz' }).state;
    assert.equal(s.stimulator.amplitudeMa, 6.0);
    assert.equal(s.stimulator.pulseWidthUs, 1000);

    // HF Train-of-5: anodal in cortical, up to 20.0 mA, auto-cathodal on SUBCORTICAL_RESECTION
    let hf = simTransition(s, { type: 'SET_TOOL', tool: 'monopolar' }).state;
    assert.equal(hf.stimulator.mode, 'taniguchi_hf');
    assert.equal(hf.stimulator.pulseWidthUs, 500);
    assert.equal(hf.stimulator.isiMs, 4);
    assert.equal(hf.stimulator.polarity, 'anodal');
    hf = simTransition(hf, { type: 'SET_STIMULATOR', amplitudeMa: 14.0 }).state;
    assert.equal(hf.stimulator.amplitudeMa, 14.0);
    hf = { ...hf, calibration: { ...hf.calibration, calibrated: true, workingThresholdMa: 2.5 }, tags: [{ id: 'tag_0', point3: IFOF_DENSE.point, label: 'Mapped' }] };
    hf = simTransition(hf, { type: 'ADVANCE_STAGE', stage: 'SUBCORTICAL_RESECTION' }).state;
    assert.equal(hf.stimulator.polarity, 'cathodal');

    // Trigger AD on 60 Hz -> siteTrials NOT incremented, PLACE_TAG blocked with TAG_BLOCKED_AD
    s = simTransition(s, { type: 'START_STIMULATION', point3: IFOF_DENSE.point, durationSec: 6.0, surface: 'cortical' }).state;
    const adRes = simTransition(s, { type: 'COMPLETE_STIMULATION' }, insularSpatialIndex);
    assert.equal(adRes.state.simState, 'AFTERDISCHARGE');
    assert.equal(adRes.event.result.invalidatedByAd, true);
    assert.deepEqual(adRes.state.siteTrials, {});
    const blockedTag = simTransition(adRes.state, { type: 'PLACE_TAG', point3: IFOF_DENSE.point, label: 'Invalid AD' });
    assert.equal(blockedTag.event.ok, false);
    assert.equal(blockedTag.event.type, 'TAG_BLOCKED_AD');
    assert.equal(blockedTag.event.reason, 'invalid_during_afterdischarge');

    // APPLY_COLD_IRRIGATION sets postAdStepDownPending -> cleared by stepping down >= 0.5 mA
    const irr = simTransition(adRes.state, { type: 'APPLY_COLD_IRRIGATION' }).state;
    assert.equal(irr.calibration.postAdStepDownPending, true);
    assert.equal(irr.calibration.recommendedStepDownMa, 5.5);
    const stepped = simTransition(irr, { type: 'SET_STIMULATOR', amplitudeMa: 5.5 }).state;
    assert.equal(stepped.calibration.postAdStepDownPending, false);
  });

  test('TOGGLE_XRAY is blocked in active graded stages, allowed in practice mode and DEBRIEF', () => {
    const scenario = makeScenario();
    let s = createInitialState(scenario, { seed: 11, mode: 'graded' });
    s = simTransition(s, { type: 'SELECT_BATTERY', taskIds: ['do80_naming', 'pptt_semantic'] }).state;

    const blocked = simTransition(s, { type: 'TOGGLE_XRAY', enabled: true });
    assert.equal(blocked.event.ok, false);
    assert.equal(blocked.event.reason, 'locked_in_graded_mode');
    assert.equal(blocked.state.xrayVisible, false);

    let p = createInitialState(scenario, { seed: 11, mode: 'practice' });
    p = simTransition(p, { type: 'SELECT_BATTERY', taskIds: ['do80_naming'] }).state;
    const allowed = simTransition(p, { type: 'TOGGLE_XRAY', enabled: true });
    assert.equal(allowed.event.ok, true);
    assert.equal(allowed.state.xrayVisible, true);

    const closed = simTransition(s, { type: 'CLOSE_CAVITY' });
    assert.equal(closed.state.stage, 'DEBRIEF');
    assert.equal(closed.state.xrayVisible, true);
    const toggleOff = simTransition(closed.state, { type: 'TOGGLE_XRAY', enabled: false });
    assert.equal(toggleOff.event.ok, true);
    assert.equal(toggleOff.state.xrayVisible, false);
  });

  test('same seed produces 100% reproducible session trajectories and JSON logs', () => {
    const scenario = makeScenario();
    const runSession = (seed) => {
      let s = createInitialState(scenario, { seed, mode: 'graded' });
      const steps = [
        { type: 'SELECT_BATTERY', taskIds: ['pptt_semantic', 'counting'] },
        { type: 'SET_STIMULATOR', amplitudeMa: 3.0, mode: 'penfield_60hz' },
        { type: 'START_STIMULATION', point3: IFOF_DENSE.point, durationSec: 3.0, surface: 'cortical' },
        { type: 'COMPLETE_STIMULATION' },
        { type: 'FINISH_RESPONSE_WINDOW' },
        { type: 'START_STIMULATION', point3: IFOF_DENSE.point, durationSec: 3.0, surface: 'cortical' },
        { type: 'COMPLETE_STIMULATION' },
        { type: 'PLACE_TAG', point3: IFOF_DENSE.point, label: 'Semantic Paraphasia' },
        { type: 'ADVANCE_STAGE', stage: 'SUBCORTICAL_RESECTION' },
        { type: 'RESECT_VOXELS', point3: scenario.tumor_mesh.center, radiusMm: 5 },
        { type: 'CLOSE_CAVITY' },
      ];
      for (const action of steps) {
        s = simTransition(s, action, insularSpatialIndex).state;
      }
      return exportSessionLog(s);
    };

    const logA = runSession(20261204);
    const logB = runSession(20261204);
    assert.deepEqual(logA, logB);
    assert.deepEqual(JSON.parse(JSON.stringify(logA)), logA);
  });

  test('Cortical threshold calibration: 1.5 mA start, ramp history, auto-calibrate (positive & AD ceiling), LOCK_THRESHOLD, and skippedRampPenalty', () => {
    const scenario = makeScenario();
    let s = createInitialState(scenario, { seed: 2026, mode: 'graded' });
    assert.equal(s.stimulator.amplitudeMa, 1.5);
    assert.equal(s.calibration.calibrated, false);
    assert.deepEqual(s.calibration.rampHistory, []);

    s = simTransition(s, { type: 'SELECT_BATTERY', taskIds: ['pptt_semantic', 'do80_naming'] }).state;
    assert.equal(s.stimulator.amplitudeMa, 1.5, 'Entry to CORTICAL_MAPPING starts at 1.5 mA');

    s = simTransition(s, { type: 'START_STIMULATION', point3: IFOF_DENSE.point, durationSec: 2.5, surface: 'cortical' }).state;
    s = simTransition(s, { type: 'COMPLETE_STIMULATION' }, insularSpatialIndex).state;
    s = simTransition(s, { type: 'FINISH_RESPONSE_WINDOW' }).state;
    assert.equal(s.calibration.rampHistory.length, 1);
    assert.equal(s.calibration.skippedRampPenalty, false);
    assert.equal(s.calibration.calibrated, false);

    s = simTransition(s, { type: 'SET_STIMULATOR', amplitudeMa: 2.5, mode: 'penfield_60hz' }).state;
    for (let i = 0; i < 4 && !s.calibration.calibrated; i++) {
      s = simTransition(s, { type: 'START_STIMULATION', point3: IFOF_DENSE.point, durationSec: 2.5, surface: 'cortical' }).state;
      s = simTransition(s, { type: 'COMPLETE_STIMULATION' }, insularSpatialIndex).state;
      if (s.simState === 'AFTERDISCHARGE') {
        s = simTransition(s, { type: 'APPLY_COLD_IRRIGATION' }).state;
        s = simTransition(s, { type: 'TICK_TIME', deltaSec: 10 }).state;
      } else {
        s = simTransition(s, { type: 'FINISH_RESPONSE_WINDOW' }).state;
        s = simTransition(s, { type: 'TICK_TIME', deltaSec: 25 }).state;
      }
    }
    assert.equal(s.calibration.calibrated, true);
    assert.equal(s.calibration.workingThresholdMa, 2.5);
    assert.equal(s.calibration.calibrationMethod, 'positive_response');
    assert.equal(s.calibration.skippedRampPenalty, false);

    const locked = simTransition(s, { type: 'LOCK_THRESHOLD', amplitudeMa: 3.5 });
    assert.equal(locked.event.ok, true);
    assert.equal(locked.state.calibration.workingThresholdMa, 3.5);
    assert.equal(locked.state.calibration.calibrationMethod, 'manual_lock');
    assert.equal(locked.state.stimulator.amplitudeMa, 3.5);

    let jump = createInitialState(scenario, { seed: 303, mode: 'graded' });
    jump = simTransition(jump, { type: 'SELECT_BATTERY', taskIds: ['do80_naming'] }).state;
    jump = simTransition(jump, { type: 'SET_STIMULATOR', amplitudeMa: 6.0, mode: 'penfield_60hz' }).state;
    jump = simTransition(jump, { type: 'START_STIMULATION', point3: [-38, 0, 8], durationSec: 6.5, surface: 'cortical' }).state;
    jump = simTransition(jump, { type: 'COMPLETE_STIMULATION' }, insularSpatialIndex).state;
    assert.equal(jump.calibration.skippedRampPenalty, true);
    assert.equal(jump.calibration.calibrated, true);
    assert.equal(jump.calibration.calibrationMethod, 'ad_ceiling');
    assert.equal(jump.calibration.workingThresholdMa, 5.5);

    const jumpScore = computeDebriefScore(jump);
    assert.equal(jumpScore.complicationManagement.breakdown.skippedRampPenalty, true);
    assert.equal(jumpScore.mappingEfficiency.breakdown.skippedRampPenalty, true);
  });

  test('Blind deficit classification (CLASSIFY_RESPONSE & PLACE_TAG) scores diagnosticAccuracy and handles false negatives', () => {
    const scenario = makeScenario();
    const ifofIndex = {
      querySphere: () => ({
        tracts: { IFOF_L: { hitStreamlines: 110, totalStreamlines: 220, fraction: 0.5, minDistanceMm: 1.0 } },
        elapsedMs: 0.05,
      }),
      queryAllDistances: () => [{ tractId: 'IFOF_L', minDistanceMm: 1.0, fraction: 0.5 }],
      queryNearestTract: () => ({ found: false, minDistanceMm: 25, hitStreamlines: 0, totalStreamlines: 220, fraction: 0 }),
    };

    let s = createInitialState(scenario, { seed: 42, mode: 'graded' });
    s = simTransition(s, { type: 'SELECT_BATTERY', taskIds: ['pptt_semantic', 'counting'] }).state;
    s = simTransition(s, { type: 'SET_STIMULATOR', amplitudeMa: 2.5, mode: 'penfield_60hz' }).state;

    s = simTransition(s, { type: 'START_STIMULATION', point3: IFOF_DENSE.point, durationSec: 2.5, surface: 'cortical' }).state;
    s = simTransition(s, { type: 'COMPLETE_STIMULATION' }, ifofIndex).state;
    assert.equal(s.lastStimulation.trueDeficit, 'semantic_paraphasia');
    const c1 = simTransition(s, { type: 'CLASSIFY_RESPONSE', classifiedDeficit: 'semantic_paraphasia' });
    assert.equal(c1.event.ok, true);
    assert.equal(c1.event.classification.correct, true);
    s = simTransition(c1.state, { type: 'FINISH_RESPONSE_WINDOW' }).state;
    s = simTransition(s, { type: 'TICK_TIME', deltaSec: 20 }).state;

    s = simTransition(s, { type: 'START_STIMULATION', point3: IFOF_DENSE.point, durationSec: 2.5, surface: 'cortical' }).state;
    s = simTransition(s, { type: 'COMPLETE_STIMULATION' }, ifofIndex).state;
    const tagWrong = simTransition(s, {
      type: 'PLACE_TAG',
      point3: IFOF_DENSE.point,
      label: 'Phonological?',
      classifiedDeficit: 'phonological_paraphasia',
    });
    assert.equal(tagWrong.event.tag.classifiedDeficit, 'phonological_paraphasia');
    s = simTransition(tagWrong.state, { type: 'FINISH_RESPONSE_WINDOW' }).state;
    s = simTransition(s, { type: 'TICK_TIME', deltaSec: 20 }).state;

    s = simTransition(s, { type: 'SET_ACTIVE_TASK', taskId: 'counting' }).state;
    s = simTransition(s, { type: 'START_STIMULATION', point3: IFOF_DENSE.point, durationSec: 2.5, surface: 'cortical' }).state;
    s = simTransition(s, { type: 'COMPLETE_STIMULATION' }, ifofIndex).state;
    assert.equal(s.lastStimulation.falseNegative, true);
    assert.equal(s.lastStimulation.trueDeficit, 'normal');
    const c3 = simTransition(s, { type: 'CLASSIFY_RESPONSE', classifiedDeficit: 'normal' });
    assert.equal(c3.event.classification.correct, true);

    const debrief = computeDebriefScore(c3.state);
    assert.equal(debrief.diagnosticAccuracy.total, 3);
    assert.equal(debrief.diagnosticAccuracy.correct, 2);
    assert.equal(debrief.diagnosticAccuracy.score, 67);
    assert.equal(debrief.diagnosticAccuracy.mistakes.length, 1);
    assert.equal(debrief.diagnosticAccuracy.mistakes[0].expected, 'semantic_paraphasia');
    assert.equal(debrief.diagnosticAccuracy.mistakes[0].called, 'phonological_paraphasia');
  });

  test('buildReplayFrames(state) builds deterministic 3D Debrief timeline keyframes matching an internal snapshot, separate from public logs', () => {
    const scenario = makeScenario();
    let s = createInitialState(scenario, { seed: 808, mode: 'graded' });
    s = simTransition(s, { type: 'SELECT_BATTERY', taskIds: ['pptt_semantic', 'counting'] }).state;
    s = simTransition(s, { type: 'SET_STIMULATOR', amplitudeMa: 2.5, mode: 'penfield_60hz' }).state;
    s = simTransition(s, { type: 'START_STIMULATION', point3: IFOF_DENSE.point, durationSec: 2.5, surface: 'cortical' }).state;
    s = simTransition(s, { type: 'COMPLETE_STIMULATION' }, insularSpatialIndex).state;
    s = simTransition(s, { type: 'CLASSIFY_RESPONSE', classifiedDeficit: s.lastStimulation.trueDeficit }).state;
    s = simTransition(s, { type: 'FINISH_RESPONSE_WINDOW' }).state;
    s = simTransition(s, { type: 'PLACE_TAG', point3: IFOF_DENSE.point, label: 'IFOF Semantic' }).state;
    s = { ...s, calibration: { ...s.calibration, calibrated: true, workingThresholdMa: 2.5 } };
    s = simTransition(s, { type: 'ADVANCE_STAGE', stage: 'SUBCORTICAL_RESECTION' }).state;
    s = simTransition(s, { type: 'RESECT_VOXELS', point3: scenario.tumor_mesh.center, radiusMm: 5 }, insularSpatialIndex).state;
    s = simTransition(s, { type: 'CLOSE_CAVITY' }).state;

    const frames = buildReplayFrames(s);
    assert.equal(frames.length, s.timeline.length);
    assert.equal(frames[0].index, 0);
    assert.equal(frames[0].actionType, 'SELECT_BATTERY');
    assert.equal(frames[0].resectedVoxelIds.length, 0);
    assert.equal(frames[0].tags.length, 0);

    const last = frames[frames.length - 1];
    assert.equal(last.actionType, 'CLOSE_CAVITY');
    assert.equal(last.stage, 'DEBRIEF');
    assert.equal(last.resectedVoxelIds.length, s.resectedVoxelIds.length);
    assert.equal(last.tags.length, 1);
    assert.ok(last.brainShiftMm > 0);
    assert.ok(typeof last.mepPct === 'number');

    const exported = JSON.parse(JSON.stringify(exportSessionLog(s)));
    assert.deepEqual(exported.timeline.map(e => e.action), s.timeline.map(e => e.action));
    assert.doesNotMatch(JSON.stringify(exported), /eorPercent|mepPct|timeSec|brainShiftMm|score/i);
    assert.deepEqual(buildReplayFrames(JSON.parse(JSON.stringify(s))), frames);
  });
});
