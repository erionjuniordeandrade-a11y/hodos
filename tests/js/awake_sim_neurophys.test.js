import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  createInitialState,
  simTransition,
} from '../../viewer/sim/sim_fsm.js';
import {
  SEIZURE_TIME_PENALTY_SEC,
  computeBrainShift,
  evaluateStimulation,
  computeDebriefScore,
} from '../../viewer/sim/sim_neurophys.js';
import {
  insularSpatialIndex,
  IFOF_DENSE,
  CST_DENSE,
  makeScenario,
} from './awake_sim_test_helpers.js';

describe('sim_neurophys.js — neurophysiological rules, brain shift, continuous monitoring & debrief scoring', () => {
  test('Current-Distance Rule: monopolar HF (taniguchi_hf) triggers MEP when minDistanceMm <= amplitudeMa', () => {
    const scenario = makeScenario();
    let s = createInitialState(scenario, { seed: 99, mode: 'practice' });
    s = simTransition(s, { type: 'SELECT_BATTERY', taskIds: ['finger_tapping', 'do80_naming'] }).state;
    s = simTransition(s, { type: 'ADVANCE_STAGE', stage: 'SUBCORTICAL_RESECTION' }).state;
    s = simTransition(s, { type: 'SET_TOOL', tool: 'monopolar' }).state;
    assert.equal(s.stimulator.mode, 'taniguchi_hf');

    const offsetPt = [CST_DENSE.point[0] - 6, CST_DENSE.point[1], CST_DENSE.point[2]];
    const exactDist = insularSpatialIndex.queryNearestTract(offsetPt, 'CST_L', Infinity).minDistanceMm;
    assert.ok(exactDist > 1.5 && exactDist < 9.5, `Expected offset distance in (1.5, 9.5) mm, got ${exactDist}`);

    const lowMa = Math.max(1.0, Math.floor((exactDist - 0.6) * 2) / 2);
    s = simTransition(s, { type: 'SET_STIMULATOR', amplitudeMa: lowMa, mode: 'taniguchi_hf' }).state;
    s = simTransition(s, { type: 'START_STIMULATION', point3: offsetPt, durationSec: 2.0, surface: 'subcortical' }).state;
    const subRes = simTransition(s, { type: 'COMPLETE_STIMULATION' }, insularSpatialIndex);
    assert.equal(subRes.event.result.mepReadout.mepTriggered, false);
    assert.equal(subRes.event.result.deficitTriggered, false);

    s = simTransition(subRes.state, { type: 'FINISH_RESPONSE_WINDOW' }).state;
    const highMa = Math.min(10.0, Math.ceil((exactDist + 0.6) * 2) / 2);
    s = simTransition(s, { type: 'SET_STIMULATOR', amplitudeMa: highMa, mode: 'taniguchi_hf' }).state;
    s = simTransition(s, { type: 'START_STIMULATION', point3: offsetPt, durationSec: 2.0, surface: 'subcortical' }).state;
    const supRes = simTransition(s, { type: 'COMPLETE_STIMULATION' }, insularSpatialIndex);
    assert.equal(supRes.event.result.mepReadout.mepTriggered, true);
    assert.equal(supRes.event.result.deficitTriggered, true);
    assert.equal(supRes.event.result.deficitType, 'mep_twitch');
    assert.equal(supRes.event.result.mepReadout.polarity, 'cathodal');
    assert.equal(supRes.event.result.mepReadout.polarityCaution, null);
    assert.ok(Math.abs(supRes.event.result.mepReadout.minDistanceMm - exactDist) < 0.05);

    // Subcortical anodal polarity raises CST threshold by +2 mA and attaches polarityCaution
    s = simTransition(supRes.state, { type: 'FINISH_RESPONSE_WINDOW' }).state;
    s = simTransition(s, { type: 'SET_STIMULATOR', amplitudeMa: highMa, mode: 'taniguchi_hf', polarity: 'anodal' }).state;
    s = simTransition(s, { type: 'START_STIMULATION', point3: offsetPt, durationSec: 2.0, surface: 'subcortical' }).state;
    const anodalRes = simTransition(s, { type: 'COMPLETE_STIMULATION' }, insularSpatialIndex);
    assert.equal(anodalRes.event.result.mepReadout.mepTriggered, false);
    assert.ok(anodalRes.event.result.mepReadout.polarityCaution);
  });

  test('Bipolar Ojemann DES: 5 mm sphere >=15% fraction gives 80-90% reproducibility and 2/3 site confirmation', () => {
    const scenario = makeScenario();
    const baseState = simTransition(
      createInitialState(scenario, { seed: 1001, mode: 'graded' }),
      { type: 'SELECT_BATTERY', taskIds: ['pptt_semantic'] }
    ).state;

    let hits = 0;
    const trials = 400;
    let rngState = baseState.rngState;
    for (let i = 0; i < trials; i++) {
      const res = evaluateStimulation(
        { ...baseState, rngState, stimulator: { amplitudeMa: 3.0, pulseWidthUs: 1000, mode: 'penfield_60hz' } },
        { point3: IFOF_DENSE.point, durationSec: 3.0, surface: 'cortical' },
        insularSpatialIndex
      );
      rngState = res.rngState;
      if (res.deficitTriggered) hits++;
      assert.ok(res.reproducibilityProb >= 0.80 && res.reproducibilityProb <= 0.90);
    }
    const empiricalRate = hits / trials;
    assert.ok(empiricalRate >= 0.75 && empiricalRate <= 0.95, `Expected 80-90% reproducibility, got ${(empiricalRate * 100).toFixed(1)}%`);

    const sparseIndex = {
      querySphere: () => ({
        tracts: { IFOF_L: { hitStreamlines: 10, totalStreamlines: 220, fraction: 0.045, minDistanceMm: 3.5 } },
        elapsedMs: 0.1,
      }),
      queryAllDistances: () => [{ tractId: 'IFOF_L', minDistanceMm: 3.5, fraction: 0.045 }],
    };
    const sparseRes = evaluateStimulation(
      { ...baseState, stimulator: { amplitudeMa: 4.0, pulseWidthUs: 1000, mode: 'penfield_60hz' } },
      { point3: IFOF_DENSE.point, durationSec: 3.0, surface: 'cortical' },
      sparseIndex
    );
    assert.equal(sparseRes.deficitTriggered, false);
    assert.equal(sparseRes.falseNegative, null);

    let s = simTransition(baseState, { type: 'SET_STIMULATOR', amplitudeMa: 3.0, mode: 'penfield_60hz' }).state;
    let confirmedSeen = false;
    for (let t = 0; t < 4; t++) {
      s = simTransition(s, { type: 'START_STIMULATION', point3: IFOF_DENSE.point, durationSec: 2.5, surface: 'cortical' }).state;
      const out = simTransition(s, { type: 'COMPLETE_STIMULATION' }, insularSpatialIndex);
      s = out.state;
      if (out.event.result.siteTrialUpdate?.confirmed) {
        confirmedSeen = true;
        break;
      }
      s = simTransition(s, { type: 'FINISH_RESPONSE_WINDOW' }).state;
      s = simTransition(s, { type: 'TICK_TIME', deltaSec: 20 }).state;
    }
    assert.equal(confirmedSeen, true, 'Site should confirm once >=2 positive trials occur');
    const tagOut = simTransition(s, { type: 'PLACE_TAG', point3: IFOF_DENSE.point, label: 'IFOF Semantic' });
    assert.equal(tagOut.event.tag.confirmed, true);
    assert.equal(tagOut.event.tag.tractId, 'IFOF_L');
  });

  test('False Negative: wrong DuLIP task on IFOF returns silent response and logs falseNegative audit', () => {
    const scenario = makeScenario();
    let s = createInitialState(scenario, { seed: 55, mode: 'graded' });
    s = simTransition(s, { type: 'SELECT_BATTERY', taskIds: ['counting', 'pptt_semantic'] }).state;
    assert.equal(s.activeTaskId, 'counting');
    s = simTransition(s, { type: 'SET_STIMULATOR', amplitudeMa: 3.0, mode: 'penfield_60hz' }).state;
    s = simTransition(s, { type: 'START_STIMULATION', point3: IFOF_DENSE.point, durationSec: 3.0, surface: 'subcortical' }).state;

    const ifofOnlyIndex = {
      querySphere: () => ({
        tracts: { IFOF_L: { hitStreamlines: 90, totalStreamlines: 220, fraction: 0.409, minDistanceMm: 1.2 } },
        elapsedMs: 0.05,
      }),
      queryAllDistances: () => [{ tractId: 'IFOF_L', minDistanceMm: 1.2, fraction: 0.409 }],
    };

    const out = simTransition(s, { type: 'COMPLETE_STIMULATION' }, ifofOnlyIndex);
    assert.equal(out.event.result.deficitTriggered, false, 'clinical readout must appear silent');
    assert.equal(out.event.result.responseStatus, 'normal');
    assert.ok(out.event.result.falseNegative, 'false negative audit record must be logged');
    assert.equal(out.event.result.falseNegative.tractId, 'IFOF_L');
    assert.equal(out.event.result.falseNegative.activeTaskId, 'counting');
    assert.equal(out.state.falseNegatives.length, 1);

    const closed = simTransition(out.state, { type: 'CLOSE_CAVITY' }).state;
    assert.equal(closed.debrief.taskAppropriateness.breakdown.falseNegativeCount, 1);
    assert.ok(closed.debrief.taskAppropriateness.score < 85);
  });

  test('Afterdischarge -> Cold Ringer Irrigation clears to RECOVERY -> IDLE; ignoring AD triggers SEIZURE (-600s)', () => {
    const scenario = makeScenario();
    let s = createInitialState(scenario, { seed: 77, mode: 'graded' });
    s = simTransition(s, { type: 'SELECT_BATTERY', taskIds: ['do80_naming'] }).state;
    s = simTransition(s, { type: 'SET_STIMULATOR', amplitudeMa: 8.5, mode: 'penfield_60hz' }).state;
    s = simTransition(s, { type: 'START_STIMULATION', point3: [-38, 0, 8], durationSec: 6.5, surface: 'cortical' }).state;
    const adOut = simTransition(s, { type: 'COMPLETE_STIMULATION' }, insularSpatialIndex);
    assert.equal(adOut.state.simState, 'AFTERDISCHARGE');
    assert.equal(adOut.event.result.afterdischargeTriggered, true);
    assert.ok(adOut.state.corticalIrritability > 40);

    const keepAd = simTransition(adOut.state, { type: 'FINISH_RESPONSE_WINDOW' }).state;
    assert.equal(keepAd.simState, 'AFTERDISCHARGE');

    const irrigated = simTransition(keepAd, { type: 'APPLY_COLD_IRRIGATION' });
    assert.equal(irrigated.event.ok, true);
    assert.equal(irrigated.event.clearedAfterdischarge, true);
    assert.equal(irrigated.state.simState, 'RECOVERY');
    assert.ok(irrigated.state.corticalIrritability < keepAd.corticalIrritability);
    const recovered = simTransition(irrigated.state, { type: 'TICK_TIME', deltaSec: 6 }).state;
    assert.equal(recovered.simState, 'IDLE');

    const beforeRemaining = keepAd.awakeTimeRemainingSec;
    const beforeFatigue = keepAd.fatigue;
    const s2 = simTransition(keepAd, {
      type: 'START_STIMULATION',
      point3: [-38, 0, 8],
      durationSec: 2.0,
      surface: 'cortical',
    }).state;
    const szOut = simTransition(s2, { type: 'COMPLETE_STIMULATION' }, insularSpatialIndex);
    assert.equal(szOut.state.simState, 'SEIZURE');
    assert.equal(szOut.event.result.seizureTriggered, true);
    assert.equal(szOut.state.complications.seizures.length, 1);
    assert.ok(beforeRemaining - szOut.state.awakeTimeRemainingSec >= SEIZURE_TIME_PENALTY_SEC);
    assert.ok(szOut.state.fatigue >= beforeFatigue + 20);

    const toRecovery = simTransition(szOut.state, { type: 'TICK_TIME', deltaSec: 16 }).state;
    assert.equal(toRecovery.simState, 'RECOVERY');
    const toIdle = simTransition(toRecovery, { type: 'TICK_TIME', deltaSec: 20 }).state;
    assert.equal(toIdle.simState, 'IDLE');
  });

  test('RESECT_VOXELS removes tumor voxels (both tuple and object formats) and penalizes >20% critical tract transection', () => {
    const tupleScenario = makeScenario({
      tumor_mesh: {
        center: IFOF_DENSE.point,
        radiusMm: 10,
        voxels: [
          IFOF_DENSE.point,
          [IFOF_DENSE.point[0] + 4, IFOF_DENSE.point[1], IFOF_DENSE.point[2]],
          [IFOF_DENSE.point[0] + 20, IFOF_DENSE.point[1], IFOF_DENSE.point[2]],
        ],
      },
    });
    let s = createInitialState(tupleScenario, { seed: 3, mode: 'practice' });
    s = simTransition(s, { type: 'SELECT_BATTERY', taskIds: ['pptt_semantic'] }).state;
    s = simTransition(s, { type: 'ADVANCE_STAGE', stage: 'SUBCORTICAL_RESECTION' }).state;

    const res1 = simTransition(s, {
      type: 'RESECT_VOXELS',
      point3: IFOF_DENSE.point,
      radiusMm: 5,
    }, insularSpatialIndex);
    assert.equal(res1.event.ok, true);
    assert.equal(res1.event.removedCount, 2);
    assert.ok(res1.state.eorPercent > 60);
    assert.ok(res1.state.tractDamage.IFOF_L.fraction > 0.20);
    assert.equal(res1.state.tractDamage.IFOF_L.breached20Pct, true);

    // Re-aspirating empty spot returns noTumorHit=true and causes ZERO silent tract transection
    const prevFrac = res1.state.tractDamage.IFOF_L.fraction;
    const res2 = simTransition(res1.state, {
      type: 'RESECT_VOXELS',
      point3: IFOF_DENSE.point,
      radiusMm: 5,
    }, insularSpatialIndex);
    assert.equal(res2.event.removedCount, 0);
    assert.equal(res2.event.noTumorHit, true);
    assert.equal(res2.state.tractDamage.IFOF_L.fraction, prevFrac);

    const debrief = computeDebriefScore(res2.state);
    assert.ok(debrief.oncoFunctionalBalance.breakdown.criticalBreaches.length >= 1);
    assert.ok(debrief.oncoFunctionalBalance.score < res2.state.eorPercent - 30);
  });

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
    assert.equal(s.monitoring.mepStatus, 'warning');
    assert.ok(s.monitoring.mepAmplitudePct >= 58 && s.monitoring.mepAmplitudePct <= 78);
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
      querySphere: () => ({ tracts: {}, elapsedMs: 0.05 }),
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
      s = simTransition(s, { type: 'RESECT_VOXELS', point3: [v.x, v.y, v.z], radiusMm: 5 }, cleanIndex).state;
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
