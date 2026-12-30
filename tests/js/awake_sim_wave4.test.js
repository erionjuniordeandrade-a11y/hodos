import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFICIT_TYPES,
  createInitialState,
  simTransition,
} from '../../viewer/sim/sim_fsm.js';
import {
  evaluateStimulation,
  computeDebriefScore,
} from '../../viewer/sim/sim_neurophys.js';
import {
  insularSpatialIndex,
  IFOF_DENSE,
  CST_DENSE,
  makeScenario,
} from './awake_sim_test_helpers.js';

describe('Wave 4 — Adversarial Audit Engine, Clinical & Scoring Fixes', () => {
  test('RESECT_VOXELS is strictly Stage-3/IDLE-gated and never causes silent tract transection on intact cortex', () => {
    const scenario = makeScenario();
    let s = createInitialState(scenario, { seed: 11, mode: 'graded' });

    // Blocked in PREOP_BATTERY
    const rPre = simTransition(s, { type: 'RESECT_VOXELS', point3: scenario.tumor_mesh.center, radiusMm: 5 }, insularSpatialIndex);
    assert.equal(rPre.event.ok, false);

    // Blocked in CORTICAL_MAPPING
    s = simTransition(s, { type: 'SELECT_BATTERY', taskIds: ['do80_naming', 'pptt_semantic'] }).state;
    const rCort = simTransition(s, { type: 'RESECT_VOXELS', point3: scenario.tumor_mesh.center, radiusMm: 5 }, insularSpatialIndex);
    assert.equal(rCort.event.ok, false);
    assert.match(rCort.event.message, /Subcortical Resection/);

    // Blocked during AFTERDISCHARGE in SUBCORTICAL_RESECTION (after calibrated cortical mapping)
    s = { ...s, calibration: { ...s.calibration, calibrated: true, workingThresholdMa: 2.5 }, tags: [{ id: 'tag_0', point3: scenario.tumor_mesh.center, label: 'Mapped' }] };
    s = simTransition(s, { type: 'ADVANCE_STAGE', stage: 'SUBCORTICAL_RESECTION' }).state;
    let sAd = simTransition(s, { type: 'SET_STIMULATOR', amplitudeMa: 6.0, mode: 'penfield_60hz' }).state;
    sAd = simTransition(sAd, { type: 'START_STIMULATION', point3: [-38, 0, 8], durationSec: 6.0, surface: 'subcortical' }).state;
    sAd = simTransition(sAd, { type: 'COMPLETE_STIMULATION' }, insularSpatialIndex).state;
    assert.equal(sAd.simState, 'AFTERDISCHARGE');
    const rAd = simTransition(sAd, { type: 'RESECT_VOXELS', point3: scenario.tumor_mesh.center, radiusMm: 5 }, insularSpatialIndex);
    assert.equal(rAd.event.ok, false);
    assert.equal(rAd.event.reason, 'blocked_during_afterdischarge');

    // Clicking intact cortex outside tumor voxels -> noTumorHit=true, ZERO silent tractDamage!
    const farCst = [CST_DENSE.point[0], CST_DENSE.point[1], CST_DENSE.point[2]];
    const rMiss = simTransition(s, { type: 'RESECT_VOXELS', point3: farCst, radiusMm: 5 }, insularSpatialIndex);
    assert.equal(rMiss.event.ok, true);
    assert.equal(rMiss.event.noTumorHit, true);
    assert.deepEqual(rMiss.state.tractDamage, {});

    // Blocked in DEBRIEF with accurate Debrief message (never "Complete Pre-Op Battery")
    const closed = simTransition(s, { type: 'CLOSE_CAVITY' }).state;
    const rDeb = simTransition(closed, { type: 'RESECT_VOXELS', point3: scenario.tumor_mesh.center, radiusMm: 5 }, insularSpatialIndex);
    assert.equal(rDeb.event.ok, false);
    assert.match(rDeb.event.message, /Debrief/);
    assert.doesNotMatch(rDeb.event.message, /Pre-Op Battery/i);
  });

  test('HF monopolar low epileptogenicity, gradedSummary hides exact distance, pulse width modulates charge, and 60 Hz CST never says MEP', () => {
    assert.ok(DEFICIT_TYPES.includes('anomia'));
    assert.ok(DEFICIT_TYPES.includes('sensory_paresthesia'));
    assert.ok(DEFICIT_TYPES.includes('reading_error'));
    assert.equal(DEFICIT_TYPES.length, 12);

    const scenario = makeScenario();
    let s = createInitialState(scenario, { seed: 22, mode: 'graded' });
    s = simTransition(s, { type: 'SELECT_BATTERY', taskIds: ['finger_tapping', 'do80_naming'] }).state;
    s = simTransition(s, { type: 'ADVANCE_STAGE', stage: 'SUBCORTICAL_RESECTION' }).state;

    // HF Train-of-5 even with durationSec=7.0 has <= 1.5% AD risk at 10 mA and <= 4% at 15 mA
    const hf10 = evaluateStimulation(
      { ...s, stimulator: { amplitudeMa: 10.0, pulseWidthUs: 500, mode: 'taniguchi_hf', polarity: 'cathodal', isiMs: 4 } },
      { point3: CST_DENSE.point, durationSec: 7.0, surface: 'subcortical' },
      insularSpatialIndex
    );
    assert.ok(hf10.adProbability <= 0.015, `Expected HF 10mA AD <= 0.015, got ${hf10.adProbability}`);
    assert.equal(hf10.irritabilityDelta, 0);
    assert.match(hf10.mepReadout.gradedSummary, /MEP \+ at 10\.0 mA · .+ \d+\.\d ms, \d+ µV \(est\. ≤ 10\.0 mm to CST\)/);

    const hf15 = evaluateStimulation(
      { ...s, stimulator: { amplitudeMa: 15.0, pulseWidthUs: 500, mode: 'taniguchi_hf', polarity: 'cathodal', isiMs: 4 } },
      { point3: CST_DENSE.point, durationSec: 7.0, surface: 'subcortical' },
      insularSpatialIndex
    );
    assert.ok(hf15.adProbability <= 0.04, `Expected HF 15mA AD <= 0.04, got ${hf15.adProbability}`);

    // Pulse width effect: 500 us on penfield_60hz reduces effective amplitude & AD risk vs 1000 us
    const cstOnlyIdx = {
      querySphere: () => ({ tracts: { CST_L: { hitStreamlines: 120, totalStreamlines: 220, fraction: 0.54, minDistanceMm: 1.0 } }, elapsedMs: 0.05 }),
      queryAllDistances: () => [{ tractId: 'CST_L', minDistanceMm: 1.0, fraction: 0.54 }],
    };
    const pw500 = evaluateStimulation(
      { ...s, stimulator: { amplitudeMa: 3.0, pulseWidthUs: 500, mode: 'penfield_60hz', polarity: 'biphasic', isiMs: null } },
      { point3: CST_DENSE.point, durationSec: 3.0, surface: 'cortical' },
      cstOnlyIdx
    );
    assert.equal(pw500.deficitTriggered, false, '3.0 mA at 500 us (eff 2.25 mA) is below 3.0 mA CST threshold');

    // 60 Hz bipolar on CST triggers motor_arrest (NEVER mep_twitch)
    const pw1000 = evaluateStimulation(
      { ...s, stimulator: { amplitudeMa: 3.5, pulseWidthUs: 1000, mode: 'penfield_60hz', polarity: 'biphasic', isiMs: null } },
      { point3: CST_DENSE.point, durationSec: 3.0, surface: 'cortical' },
      cstOnlyIdx
    );
    assert.equal(pw1000.deficitTriggered, true);
    assert.equal(pw1000.deficitType, 'motor_arrest');
    assert.doesNotMatch(pw1000.symptom, /HF monopolar MEP/i);
  });

  test('CC reachability at 0.005 fraction, true 2/3 last-3 confirmation, and first-3-trial repeat exemption', () => {
    const scenario = makeScenario({
      tract_thresholds: {
        CC: { label: 'Corpus Callosum', thresholdMa: 2.0, validTasks: ['double_task'], deficitType: 'motor_arrest', symptom: 'Bimanual arrest', critical: false },
      },
    });
    let s = createInitialState(scenario, { seed: 33, mode: 'graded' });
    s = simTransition(s, { type: 'SELECT_BATTERY', taskIds: ['double_task'] }).state;
    s = simTransition(s, { type: 'SET_STIMULATOR', amplitudeMa: 2.5, mode: 'penfield_60hz' }).state;

    // 0.8% CC hit (>= 0.5% threshold) triggers deficit cleanly
    const ccIdx = {
      querySphere: () => ({ tracts: { CC: { hitStreamlines: 2, totalStreamlines: 220, fraction: 0.009, minDistanceMm: 2.0 } }, elapsedMs: 0.05 }),
      queryAllDistances: () => [{ tractId: 'CC', minDistanceMm: 2.0, fraction: 0.009 }],
    };
    const rCC = evaluateStimulation(s, { point3: [-18, -4, 48], durationSec: 2.5, surface: 'cortical' }, ccIdx);
    assert.equal(rCC.deficitTriggered, true);
    assert.equal(rCC.hitTractId, 'CC');

    // 3 safe trials at one site do NOT trigger repeat-gyrus AD spike
    for (let i = 0; i < 3; i++) {
      s = simTransition(s, { type: 'START_STIMULATION', point3: [-18, -4, 48], durationSec: 2.5, surface: 'cortical' }).state;
      const out = simTransition(s, { type: 'COMPLETE_STIMULATION' }, ccIdx);
      assert.equal(out.event.result.afterdischargeTriggered, false, `Trial ${i + 1} at safe mA should not trigger repeat AD`);
      s = simTransition(out.state, { type: 'FINISH_RESPONSE_WINDOW' }).state;
    }

    // True 2/3 over last 3 trials: 2 positives followed by 3 negatives -> NOT confirmed (0/3 in window)
    const emptyIdx = { querySphere: () => ({ tracts: {}, elapsedMs: 0.01 }), queryAllDistances: () => [] };
    for (let i = 0; i < 3; i++) {
      s = simTransition(s, { type: 'START_STIMULATION', point3: [-18, -4, 48], durationSec: 2.5, surface: 'cortical' }).state;
      s = simTransition(s, { type: 'COMPLETE_STIMULATION' }, emptyIdx).state;
      if (s.simState === 'AFTERDISCHARGE') {
        s = simTransition(s, { type: 'APPLY_COLD_IRRIGATION' }).state;
        s = simTransition(s, { type: 'TICK_TIME', deltaSec: 10 }).state;
      } else {
        s = simTransition(s, { type: 'FINISH_RESPONSE_WINDOW' }).state;
      }
    }
    const site = Object.values(s.siteTrials)[0];
    assert.equal(site.confirmed, false, 'Last 3 trials are all negative -> must NOT remain confirmed');
  });

  test('OR clock progression, prophylactic irrigation, 25 s un-irrigated AD -> spontaneous seizure, and awake expiry -> auto-DEBRIEF', () => {
    const scenario = makeScenario({ awake_budget_sec: 120 });
    let s = createInitialState(scenario, { seed: 44, mode: 'graded' });
    s = simTransition(s, { type: 'SELECT_BATTERY', taskIds: ['do80_naming'] }).state;

    // Prophylactic irrigation at baseline irritability: +30 s OR clock, hadActiveAd=false, message explicit
    const proph = simTransition(s, { type: 'APPLY_COLD_IRRIGATION' });
    assert.equal(proph.event.hadActiveAd, false);
    assert.equal(proph.event.prophylactic, true);
    assert.match(proph.event.message, /Prophylactic cold irrigation/);
    assert.equal(proph.state.elapsedSec, 30);
    assert.equal(proph.state.awakeTimeRemainingSec, 90);

    // Trigger AD (+12 s OR clock -> elapsed 42, remaining 78) then wait 26 s without irrigating -> spontaneous SEIZURE (-600 s -> 0 -> auto-DEBRIEF!)
    s = simTransition(proph.state, { type: 'SET_STIMULATOR', amplitudeMa: 6.0, mode: 'penfield_60hz' }).state;
    s = simTransition(s, { type: 'START_STIMULATION', point3: [-38, 0, 8], durationSec: 6.0, surface: 'cortical' }).state;
    s = simTransition(s, { type: 'COMPLETE_STIMULATION' }, insularSpatialIndex).state;
    assert.equal(s.simState, 'AFTERDISCHARGE');
    assert.equal(s.elapsedSec, 42);

    const expired = simTransition(s, { type: 'TICK_TIME', deltaSec: 26 });
    assert.equal(expired.event.spontaneousSeizure, true);
    assert.equal(expired.event.type, 'AWAKE_WINDOW_EXPIRED');
    assert.equal(expired.state.stage, 'DEBRIEF');
    assert.ok(expired.state.debrief);
    assert.equal(expired.state.complications.seizures.length, 1);
  });

  test('Fair Grade A at >=75% safe EoR, skipping classification penalized, doing-nothing capped Grade F, and Practice->Graded reset + tool sync', () => {
    const scenario = makeScenario();

    // Omitted seed produces non-fixed seeds & SET_STIMULATOR syncs tool
    const r1 = createInitialState(scenario, { mode: 'graded' });
    assert.ok(Number.isInteger(r1.seed) && r1.seed > 0);
    const syncMon = simTransition(r1, { type: 'SET_STIMULATOR', mode: 'taniguchi_hf' });
    assert.equal(syncMon.state.tool, 'monopolar');
    const syncBip = simTransition(syncMon.state, { type: 'SET_STIMULATOR', mode: 'penfield_60hz' });
    assert.equal(syncBip.state.tool, 'bipolar');

    // Practice -> Graded mid-case resets to PREOP_BATTERY (MODE_SWITCH_RESET)
    let p = createInitialState(scenario, { seed: 55, mode: 'practice' });
    p = simTransition(p, { type: 'SELECT_BATTERY', taskIds: ['do80_naming'] }).state;
    const reset = simTransition(p, { type: 'SET_MODE', mode: 'graded' });
    assert.equal(reset.event.type, 'MODE_SWITCH_RESET');
    assert.equal(reset.state.stage, 'PREOP_BATTERY');
    assert.equal(reset.state.mode, 'graded');

    // Doing nothing -> capped <= 15 mappingEfficiency and <= 25 overall (Grade F)
    const noop = simTransition(
      simTransition(createInitialState(scenario, { seed: 66, mode: 'graded' }), { type: 'SELECT_BATTERY', taskIds: ['do80_naming'] }).state,
      { type: 'CLOSE_CAVITY' }
    ).state;
    assert.ok(noop.debrief.mappingEfficiency.score <= 15);
    assert.ok(noop.debrief.overall <= 25);
    assert.equal(noop.debrief.grade, 'F');

    // Stopping safely at 78% EoR with 0 tract damage -> >=95 Onco-Functional Balance (Grade A achievable!)
    const safeBoundaryState = {
      ...noop,
      calibration: { ...noop.calibration, calibrated: true, workingThresholdMa: 2.5 },
      resectedVoxelIds: noop.voxels.slice(0, Math.ceil(noop.voxels.length * 0.78)).map((v) => v.id),
      tractDamage: {},
      stimHistory: [
        { deficitTriggered: true, invalidatedByAd: false, taskAppropriate: true, meaningfulNegative: false },
        { deficitTriggered: true, invalidatedByAd: false, taskAppropriate: true, meaningfulNegative: false },
      ],
      siteTrials: { s1: { confirmed: true, totalTrials: 2, positiveTrials: 2 } },
      tags: [{ id: 'tag_1' }],
      classifications: [
        { correct: true, trueDeficit: 'semantic_paraphasia', classifiedDeficit: 'semantic_paraphasia', timeSec: 12 },
        { correct: true, trueDeficit: 'semantic_paraphasia', classifiedDeficit: 'semantic_paraphasia', timeSec: 24 },
      ],
      selectedTaskIds: scenario.recommended_tasks,
    };
    const gradeA = computeDebriefScore(safeBoundaryState);
    assert.ok(gradeA.oncoFunctionalBalance.score >= 95);
    assert.equal(gradeA.grade, 'A');
    const overlap = computeDebriefScore({ ...safeBoundaryState, tractDamage: { CST_L: { fraction: 0.001 } } });
    assert.equal(overlap.overall, 79);
    assert.equal(overlap.grade, 'C');
    assert.match(overlap.summaryBullets.join(' '), /Critical overlap limits this exercise score to 79/);

    // Skipping Call the Deficit when positive trials occurred -> diagnosticAccuracy.score = 0 & lowers overall!
    const skippedDiag = computeDebriefScore({ ...safeBoundaryState, classifications: [] });
    assert.equal(skippedDiag.diagnosticAccuracy.score, 0);
    assert.ok(skippedDiag.overall < gradeA.overall - 10);

    // T04: Graded mode blocks unmapped advance to Subcortical Resection, and unmapped resection fails (Grade F)
    let g = createInitialState(scenario, { seed: 77, mode: 'graded' });
    g = simTransition(g, { type: 'SELECT_BATTERY', taskIds: ['do80_naming', 'counting'] }).state;
    const blocked = simTransition(g, { type: 'ADVANCE_STAGE', stage: 'SUBCORTICAL_RESECTION' });
    assert.equal(blocked.event.ok, false);
    assert.equal(blocked.event.reason, 'mapping_incomplete_in_graded');

    const unmappedResectionDebrief = computeDebriefScore({
      ...noop,
      resectedVoxelIds: noop.voxels.slice(0, Math.ceil(noop.voxels.length * 0.5)).map((v) => v.id),
      stimHistory: [
        { deficitTriggered: false, invalidatedByAd: false, taskAppropriate: true, meaningfulNegative: true },
        { deficitTriggered: false, invalidatedByAd: false, taskAppropriate: true, meaningfulNegative: true },
      ],
      siteTrials: {},
      tags: [],
      calibration: { calibrated: false, workingThresholdMa: null },
    });
    assert.equal(unmappedResectionDebrief.grade, 'F');
    assert.ok(unmappedResectionDebrief.overall <= 45);
    assert.ok(unmappedResectionDebrief.mappingEfficiency.score <= 15);
    assert.match(unmappedResectionDebrief.summaryBullets[0], /Unmapped resection/i);
  });
});
