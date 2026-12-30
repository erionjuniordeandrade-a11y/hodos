import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  createInitialState,
  simTransition,
} from '../../viewer/sim/sim_fsm.js';
import {
  computeBrainShift,
  evaluateStimulation,
  computeDebriefScore,
} from '../../viewer/sim/sim_neurophys.js';
import { makeScenario } from './awake_sim_test_helpers.js';

describe('Brain shift, continuous monitoring and debrief scoring', () => {
  test('Progressive brain shift (0 -> 3.5 mm) drifts subcortical spatial queries & continuous MEP/speech monitoring updates on resection', () => {
    const scenario = makeScenario();
    const fullShiftL = computeBrainShift(scenario, 1.0);
    assert.ok(Math.abs(fullShiftL.magnitudeMm - 3.5) < 1e-3);
    assert.ok(fullShiftL.vectorMm[0] > 0);
    assert.ok(fullShiftL.vectorMm[1] < 0);
    assert.ok(fullShiftL.vectorMm[2] < 0);

    const rightShift = computeBrainShift({ hemisphere: 'R', tumor_mesh: { center: [32, -32, 22] } }, 1.0);
    assert.ok(rightShift.vectorMm[0] < 0);

    let s = createInitialState(scenario, { seed: 505, mode: 'practice' });
    s = simTransition(s, { type: 'SELECT_BATTERY', taskIds: ['finger_tapping', 'pptt_semantic'] }).state;
    s = simTransition(s, { type: 'ADVANCE_STAGE', stage: 'SUBCORTICAL_RESECTION' }).state;

    assert.equal(s.brainShift.magnitudeMm, 0);
    assert.equal(s.monitoring.mepAmplitudePct, 100);
    assert.equal(s.monitoring.mepStatus, 'stable');

    const warningCstIndex = {
      querySphere: () => ({ tracts: {}, elapsedMs: 0.05 }),
      queryAllDistances: () => [{ tractId: 'IFOF_L', minDistanceMm: 3.2, fraction: 0.1 }],
      queryNearestTract: (pt, id) => {
        if (id === 'CST_L') return { tractId: id, found: true, minDistanceMm: 4.0, hitStreamlines: 0, totalStreamlines: 220, fraction: 0 };
        return { tractId: id, found: false, minDistanceMm: 30, hitStreamlines: 0, totalStreamlines: 220, fraction: 0 };
      },
    };
    const rWarn = simTransition(s, { type: 'RESECT_VOXELS', point3: scenario.tumor_mesh.center, radiusMm: 8 }, warningCstIndex);
    s = rWarn.state;
    assert.ok(s.brainShift.magnitudeMm > 0 && s.brainShift.magnitudeMm <= 3.5);
    assert.equal(rWarn.state.monitoring.modality, 'dMEP_strip');
    assert.equal(rWarn.state.monitoring.ischemiaAlarm, false);
    assert.equal(s.monitoring.nearestMotorDistMm, 4);
    assert.equal(s.monitoring.mepStatus, 'stable');
    assert.equal(s.monitoring.mepAmplitudePct, 100);
    assert.equal(s.monitoring.continuousSpeechStatus, 'hesitant');
    assert.equal(s.monitoring.mepHistory.length, 2);

    let queriedPt = null;
    const spyIndex = {
      queryNearestTract: (pt, id) => {
        queriedPt = pt;
        return { tractId: id, found: true, minDistanceMm: 5.0, hitStreamlines: 0, totalStreamlines: 220, fraction: 0 };
      },
      querySphere: () => ({ tracts: {}, elapsedMs: 0.01 }),
      queryAllDistances: () => [],
    };
    s = simTransition(s, { type: 'SET_TOOL', tool: 'monopolar' }).state;
    s = simTransition(s, { type: 'START_STIMULATION', point3: [-30, 0, 10], durationSec: 2.0, surface: 'subcortical' }).state;
    s = simTransition(s, { type: 'COMPLETE_STIMULATION' }, spyIndex).state;
    s = simTransition(s, { type: 'FINISH_RESPONSE_WINDOW' }).state;
    assert.ok(queriedPt);
    assert.ok(Math.abs(queriedPt[0] - (-30 - s.brainShift.vectorMm[0])) < 1e-3);
    assert.ok(Math.abs(queriedPt[2] - (10 - s.brainShift.vectorMm[2])) < 1e-3);

    const criticalCstIndex = {
      querySphere: () => ({ tracts: { CST_L: { fraction: .20, minDistanceMm: 2 } }, elapsedMs: 0.05 }),
      queryAllDistances: () => [{ tractId: 'CST_L', minDistanceMm: 2.0, fraction: 0.2 }],
      queryNearestTract: (pt, id) => ({ tractId: id, found: true, minDistanceMm: 2.0, hitStreamlines: 20, totalStreamlines: 220, fraction: 0.09 }),
    };
    const remaining = s.voxels.find((v) => !s.resectedVoxelIds.includes(v.id));
    const rCrit = simTransition(s, { type: 'RESECT_VOXELS', point3: [remaining.x, remaining.y, remaining.z], radiusMm: 5 }, criticalCstIndex);
    assert.equal(rCrit.event.removedCount > 0, true);
    assert.equal(rCrit.state.monitoring.mepStatus, 'critical');
    assert.equal(rCrit.state.monitoring.modality, 'dMEP_strip');
    assert.equal(rCrit.state.monitoring.ischemiaAlarm, true);
    assert.ok(rCrit.state.monitoring.mepAmplitudePct >= 25 && rCrit.state.monitoring.mepAmplitudePct <= 48);
  });

  test('computeDebriefScore returns all 4 dimensions (0-100) and penalizes carpet-bombing & seizures', () => {
    const scenario = makeScenario();
    let s = createInitialState(scenario, { seed: 404, mode: 'graded' });
    s = simTransition(s, { type: 'SELECT_BATTERY', taskIds: ['do80_naming', 'pptt_semantic', 'counting'] }).state;
    s = simTransition(s, { type: 'SET_STIMULATOR', amplitudeMa: 2.5, mode: 'penfield_60hz' }).state;

    const safeTumorCenter = scenario.tumor_mesh.center;
    const cleanIndex = {
      querySphere: () => ({ tracts: {}, elapsedMs: 0.05 }),
      queryAllDistances: () => [],
      queryNearestTract: () => ({ found: false, minDistanceMm: 30, hitStreamlines: 0, totalStreamlines: 220, fraction: 0 }),
    };
    for (let i = 0; i < 3; i++) {
      const pt = [safeTumorCenter[0] + i * 4, safeTumorCenter[1], safeTumorCenter[2]];
      s = simTransition(s, { type: 'START_STIMULATION', point3: pt, durationSec: 2.5, surface: 'cortical' }).state;
      s = simTransition(s, { type: 'COMPLETE_STIMULATION' }, cleanIndex).state;
      s = simTransition(s, { type: 'FINISH_RESPONSE_WINDOW' }).state;
    }
    s = simTransition(s, { type: 'PLACE_TAG', point3: safeTumorCenter, label: 'Negative margin' }).state;
    s = { ...s, calibration: { ...s.calibration, calibrated: true, workingThresholdMa: 2.5 } };
    s = simTransition(s, { type: 'ADVANCE_STAGE', stage: 'SUBCORTICAL_RESECTION' }).state;
    for (const v of s.voxels) {
      if (s.hemostasis?.active) {
        s = simTransition(s, { type: 'APPLY_HEMOSTASIS', method: 'cottonoid', point3: s.hemostasis.point3 }).state;
      }
      // A clean run treats traction pain before it becomes severe.
      if (s.anesthesia.painNrs >= 4) s = simTransition(s, { type: 'ANESTHESIA_REQUEST', request: 'local_anesthetic' }).state;
      s = simTransition(s, { type: 'RESECT_VOXELS', point3: [v.x, v.y, v.z], radiusMm: 5 }, cleanIndex).state;
    }
    if (s.hemostasis?.active) {
      s = simTransition(s, { type: 'APPLY_HEMOSTASIS', method: 'cottonoid', point3: s.hemostasis.point3 }).state;
    }
    const cleanDebrief = simTransition(s, { type: 'CLOSE_CAVITY' }).state.debrief;

    assert.equal(cleanDebrief.oncoFunctionalBalance.score, 100);
    assert.ok(cleanDebrief.mappingEfficiency.score >= 70);
    assert.equal(cleanDebrief.taskAppropriateness.score, 100);
    assert.equal(cleanDebrief.complicationManagement.score, 100);
    assert.ok(cleanDebrief.overall >= 90);

    let sloppy = createInitialState(scenario, { seed: 404, mode: 'graded' });
    sloppy = simTransition(sloppy, { type: 'SELECT_BATTERY', taskIds: ['do80_naming'] }).state;
    for (let i = 0; i < 35; i++) {
      sloppy = simTransition(sloppy, { type: 'START_STIMULATION', point3: safeTumorCenter, durationSec: 2.0 }).state;
      sloppy = simTransition(sloppy, { type: 'COMPLETE_STIMULATION' }, cleanIndex).state;
      if (sloppy.simState === 'AFTERDISCHARGE') {
        sloppy = simTransition(sloppy, { type: 'APPLY_COLD_IRRIGATION' }).state;
        sloppy = simTransition(sloppy, { type: 'TICK_TIME', deltaSec: 10 }).state;
      } else {
        sloppy = simTransition(sloppy, { type: 'FINISH_RESPONSE_WINDOW' }).state;
      }
    }
    const sloppyDebrief = computeDebriefScore(sloppy);
    assert.ok(sloppyDebrief.mappingEfficiency.score < cleanDebrief.mappingEfficiency.score - 30);
  });
});
