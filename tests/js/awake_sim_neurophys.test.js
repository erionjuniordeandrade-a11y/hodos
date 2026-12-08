import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  createInitialState,
  simTransition,
} from '../../viewer/sim/sim_fsm.js';
import {
  SEIZURE_TIME_PENALTY_SEC,
  evaluateStimulation,
  computeDebriefScore,
} from '../../viewer/sim/sim_neurophys.js';
import {
  insularSpatialIndex,
  IFOF_DENSE,
  CST_DENSE,
  makeScenario,
} from './awake_sim_test_helpers.js';

describe('sim_neurophys.js — stimulation neurophysiology', () => {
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

  test('Cortical HF cathodal polarity adds 2.5 mA to the anodal M1 threshold', () => {
    const state = createInitialState(makeScenario());
    const index = { queryNearestTract: () => ({ minDistanceMm: 3, fraction: 1 }) };
    const stim = { mode: 'taniguchi_hf', surface: 'cortical', point3: [0, 0, 45], amplitudeMa: 4 };
    const anodal = evaluateStimulation(state, { ...stim, polarity: 'anodal' }, index).mepReadout;
    const cathodal = evaluateStimulation(state, { ...stim, polarity: 'cathodal' }, index).mepReadout;
    assert.equal(cathodal.estimatedThresholdMa - anodal.estimatedThresholdMa, 2.5);
    assert.equal(anodal.mepTriggered, true);
    assert.equal(cathodal.mepTriggered, false);
    assert.equal(anodal.polarityCaution, null);
    assert.match(cathodal.polarityCaution, /M1 threshold \(\+2\.5 mA\)/);
  });

  test('HF MEP latency follows probe Z and amplitude recruits with suprathreshold current', () => {
    const state = createInitialState(makeScenario());
    const index = { queryNearestTract: () => ({ minDistanceMm: 3, fraction: 1 }) };
    for (const [z, expectedMs, muscle] of [
      [35.9, 15.2, 'Orbicularis oris / Face'],
      [36, 21.4, 'APB / FDI (Hand)'],
      [58, 21.4, 'APB / FDI (Hand)'],
      [58.1, 38.6, 'Tibialis anterior (Leg)'],
    ]) {
      const fire = (amplitudeMa) => evaluateStimulation(state, {
        point3: [0, 0, z], mode: 'taniguchi_hf', surface: 'subcortical',
        pulseWidthUs: 500, polarity: 'cathodal', amplitudeMa,
      }, index).mepReadout;
      assert.equal(fire(2.5).latencyMs, undefined);
      const threshold = fire(3);
      assert.equal(threshold.muscle, muscle);
      assert.ok(Math.abs(threshold.latencyMs - expectedMs) < 0.41);
      assert.equal(threshold.latencyMs, fire(3).latencyMs);
      assert.ok(threshold.amplitudeUv >= 60 && threshold.amplitudeUv <= 80);
      assert.ok(fire(6).amplitudeUv > threshold.amplitudeUv);
      assert.ok(fire(20).amplitudeUv > fire(6).amplitudeUv && fire(20).amplitudeUv <= 1200);
      assert.match(threshold.gradedSummary, /ms, \d+ µV .*≤ 3\.0 mm to CST/);
    }
    const zero = evaluateStimulation(state, {
      point3: [0, 0, 45], mode: 'taniguchi_hf', amplitudeMa: 0, pulseWidthUs: 1000,
    }, { queryNearestTract: () => ({ minDistanceMm: 0 }) });
    assert.equal(zero.mepReadout.mepTriggered, false);
    assert.equal(zero.adProbability, 0);
    assert.equal(zero.irritabilityDelta, 0);
  });

  test('A single HF train near a language tract stays silent and logs a false negative in debrief', () => {
    let state = createInitialState(makeScenario());
    state = simTransition(state, { type: 'SELECT_BATTERY', taskIds: ['pptt_semantic'] }).state;
    state = simTransition(state, { type: 'SET_STIMULATOR', mode: 'taniguchi_hf', amplitudeMa: 3 }).state;
    state = simTransition(state, { type: 'START_STIMULATION', point3: IFOF_DENSE.point }).state;
    const index = {
      queryNearestTract: () => ({ minDistanceMm: 30, fraction: 0 }),
      queryAllDistances: () => [{ tractId: 'IFOF_L', minDistanceMm: 5, fraction: 0.2 }],
    };
    const out = simTransition(state, { type: 'COMPLETE_STIMULATION' }, index);
    const { result } = out.event;
    assert.equal(result.responseStatus, 'normal');
    assert.equal(result.deficitTriggered, false);
    assert.equal(result.meaningfulNegative, false);
    assert.equal(result.siteTrialUpdate, null);
    assert.equal(result.falseNegative.reason, 'hf_mode_misses_language');
    assert.equal(result.falseNegative.tractId, 'IFOF_L');
    assert.match(result.falseNegative.clinicalNote, /60 Hz LF bipolar DES/);
    assert.deepEqual(out.state.falseNegatives, [result.falseNegative]);
    assert.deepEqual(
      computeDebriefScore(out.state).taskAppropriateness.breakdown.falseNegatives,
      [result.falseNegative]
    );
    assert.equal(evaluateStimulation(state, { ...state.pendingStimulation, amplitudeMa: 0 }, index).falseNegative, null);
    const mixed = evaluateStimulation(state, state.pendingStimulation, {
      ...index,
      queryNearestTract: () => ({ minDistanceMm: 2, fraction: 0.2 }),
    });
    assert.equal(mixed.mepReadout.mepTriggered, true);
    assert.equal(mixed.trueDeficit, 'mep_twitch');
    assert.equal(mixed.falseNegative.reason, 'hf_mode_misses_language');
    assert.equal(mixed.siteTrialUpdate, null);
    assert.equal(evaluateStimulation(state, { ...state.pendingStimulation, activeTaskId: 'finger_tapping' }, index).falseNegative, null);
  });

  test('LF spread widens with current, and an overlong train adds afterdischarge risk', () => {
    const state = createInitialState(makeScenario());
    const fire = (amplitudeMa, durationSec = 4) => evaluateStimulation(state, {
      point3: IFOF_DENSE.point, amplitudeMa, durationSec, activeTaskId: 'pptt_semantic',
    }, {
      querySphere: (_point, radius) => ({
        tracts: radius >= 4.8 ? {
          IFOF_L: { minDistanceMm: 4.8, fraction: 0.5 },
        } : {},
      }),
      queryAllDistances: () => [],
    });
    const low = fire(1.5);
    const moderate = fire(3.3);
    const high = fire(6);
    assert.equal(low.effectiveSpreadRadiusMm.toFixed(2), '3.83');
    assert.equal(moderate.effectiveSpreadRadiusMm.toFixed(2), '5.00');
    assert.equal(high.effectiveSpreadRadiusMm.toFixed(2), '6.75');
    assert.equal(low.hitTractId, null);
    assert.equal(moderate.hitTractId, 'IFOF_L');
    const overlong = fire(3.3, 5.5);
    assert.ok(overlong.adProbability > moderate.adProbability);
    assert.ok(overlong.irritabilityDelta > moderate.irritabilityDelta);
  });

  test('HF stimulator snaps to 0–20 mA and delivers selectable 2 or 4 ms ISI', () => {
    let state = createInitialState(makeScenario());
    assert.equal(state.stimulator.amplitudeMa, 1.5);
    const configure = (action) => {
      state = simTransition(state, { type: 'SET_STIMULATOR', ...action }).state;
    };
    state = simTransition(state, { type: 'SELECT_BATTERY', taskIds: ['do80_naming'] }).state;
    configure({ mode: 'taniguchi_hf', amplitudeMa: 22 });
    assert.equal(state.stimulator.amplitudeMa, 20);
    assert.equal(state.stimulator.isiMs, 4);
    configure({ isiMs: '2', amplitudeMa: -1 });
    assert.equal(state.stimulator.amplitudeMa, 0);
    assert.equal(state.stimulator.isiMs, 2);
    const activeAd = simTransition({ ...state, simState: 'AFTERDISCHARGE' }, {
      type: 'START_STIMULATION', point3: [0, 0, 45],
    });
    assert.equal(activeAd.event.reason, 'blocked_during_afterdischarge');
    assert.equal(activeAd.state.simState, 'AFTERDISCHARGE');
    configure({ amplitudeMa: 19.6 });
    const started = simTransition(state, { type: 'START_STIMULATION', point3: [0, 0, 45] });
    assert.equal(started.state.pendingStimulation.isiMs, 2);
    assert.equal(started.state.pendingStimulation.amplitudeMa, 19.5);
    const completed = simTransition(started.state, { type: 'COMPLETE_STIMULATION' });
    assert.equal(completed.event.result.isiMs, 2);
    assert.equal(completed.state.stimHistory[0].isiMs, 2);
    configure({ mode: 'penfield_60hz' });
    assert.equal(state.stimulator.amplitudeMa, 6);
    assert.equal(state.stimulator.isiMs, null);
    configure({ mode: 'taniguchi_hf' });
    assert.equal(state.stimulator.isiMs, 4);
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

});
