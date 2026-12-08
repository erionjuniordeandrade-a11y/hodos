import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialState, simTransition } from '../../viewer/sim/sim_fsm.js';
import { computeDebriefScore } from '../../viewer/sim/sim_neurophys_score.js';
import { SCENARIOS } from '../../viewer/sim/sim_scenarios.js';

function startCase() {
  const scenario = SCENARIOS[0];
  const preop = createInitialState(scenario, { seed: 1337, mode: 'practice' });
  const cortical = simTransition(preop, { type: 'SELECT_BATTERY', taskIds: scenario.optimal_loadout }).state;
  assert.equal(cortical.stage, 'CORTICAL_MAPPING');
  assert.equal(simTransition(cortical, { type: 'SET_TOOL', tool: 'cautery' }).event.ok, false);
  const resection = simTransition(cortical, { type: 'ADVANCE_STAGE', stage: 'SUBCORTICAL_RESECTION' }).state;
  assert.equal(resection.stage, 'SUBCORTICAL_RESECTION');
  return resection;
}

function resect(state, point3, radiusMm = 5) {
  return simTransition(state, { type: 'RESECT_VOXELS', point3, radiusMm });
}

function breach(state, kind, radiusMm = 5) {
  const vessel = state.hemostasis.vessels.find((v) => v.kind === kind);
  const result = resect(state, vessel.point3, radiusMm);
  assert.equal(result.event.type, 'VOXELS_RESECTED');
  assert.ok(result.event.removedCount > 0);
  assert.equal(result.state.hemostasis.active, true);
  assert.equal(result.state.hemostasis.kind, kind);
  assert.deepEqual(result.state.hemostasis.point3, vessel.point3);
  assert.equal(result.state.hemostasis.bloodPoolLevel, 1);
  return result.state;
}

function control(state, method) {
  const result = simTransition(state, { type: 'APPLY_HEMOSTASIS', method });
  assert.equal(result.event.type, 'HEMOSTASIS_APPLIED');
  assert.equal(result.event.ok, true);
  assert.equal(result.state.hemostasis.active, false);
  assert.equal(result.state.hemostasis.bloodPoolLevel, 0);
  assert.equal(result.state.hemostasis.bleedsControlled, state.hemostasis.bleedsControlled + 1);
  return result;
}

test('vessel anchors stay peripheral, ordered by depth, and deterministic across case retries', () => {
  for (const scenario of SCENARIOS) {
    const a = createInitialState(scenario, { seed: 1 });
    const b = createInitialState(scenario, { seed: 66 });
    assert.deepEqual(a.hemostasis.vessels, b.hemostasis.vessels);
    assert.equal(a.rngState, 1);
    const vessels = a.hemostasis.vessels;
    assert.ok(vessels.length >= 2 && vessels.length <= 3);
    const [pial, deep] = vessels;
    assert.deepEqual([pial.kind, deep.kind], ['pial', 'perforator']);
    const depth = ({ point3 }) => point3.reduce((sum, x, i) =>
      sum + (x - scenario.tumor_mesh.center[i]) * scenario.craniotomy_window.normal[i], 0);
    assert.ok(depth(pial) > 5);
    assert.ok(depth(deep) < -5);
    for (const vessel of vessels) {
      const voxel = a.voxels.find(({ id }) => id === vessel.voxelId);
      assert.equal(voxel.zone, 'infiltration');
      assert.deepEqual(vessel.point3, [voxel.x, voxel.y, voxel.z]);
    }
  }
});

test('standard resection and empty clicks trigger no bleed and leave complication scoring intact', () => {
  const state = startCase();
  const outside = resect(state, [200, 200, 200]);
  assert.equal(outside.event.noTumorHit, true);
  const normal = resect(outside.state, state.scenario.tumor_mesh.center);
  assert.ok(normal.event.removedCount > 0);
  assert.equal(normal.state.hemostasis.bleedsTriggered, 0);
  const legacy = { ...normal.state, hemostasis: undefined };
  assert.deepEqual(computeDebriefScore(normal.state), computeDebriefScore(legacy));
});

test('pial bipolar cautery clears the field without a dMEP change and pausing protects the active bleed', () => {
  const state = startCase();
  const bleeding = breach(state, 'pial');
  const blocked = resect(bleeding, state.scenario.tumor_mesh.center);
  assert.equal(blocked.event.reason, 'active_surgical_bleed');
  assert.deepEqual(blocked.state.resectedVoxelIds, bleeding.resectedVoxelIds);
  const ready = simTransition(bleeding, { type: 'SET_TOOL', tool: 'cautery' }).state;
  assert.equal(ready.tool, 'cautery');
  const { state: controlled, event } = control(ready, 'cautery');
  assert.match(event.message, /Pial bleeder controlled/);
  assert.equal(controlled.hemostasis.perforatorCauterized, 0);
  assert.equal(controlled.monitoring, bleeding.monitoring);
  assert.equal(controlled.hemostasis.bleedsTriggered, 1);
  assert.equal(simTransition(controlled, { type: 'APPLY_HEMOSTASIS', method: 'cautery' }).event.ok, false);
  assert.equal(resect(controlled, bleeding.hemostasis.point3).state.hemostasis.bleedsTriggered, 1);
});

test('cottonoid controls both vessel types and preserves the exact dMEP state', () => {
  for (const kind of ['pial', 'perforator']) {
    const bleeding = breach(startCase(), kind);
    const { state } = control(bleeding, 'cottonoid');
    assert.equal(state.monitoring, bleeding.monitoring);
    assert.equal(state.perforatorIschemia, bleeding.perforatorIschemia);
    assert.equal(state.hemostasis.cottonoidUsed, 1);
    assert.equal(state.hemostasis.perforatorCauterized, 0);
  }
});

test('deep cautery causes acute dMEP ischemia, responds to MAP and pause, and lowers the debrief score', () => {
  const bleeding = breach(startCase(), 'perforator');
  const safe = control(bleeding, 'cottonoid').state;
  const { state: injured, event } = control(bleeding, 'cautery');
  assert.match(event.message, /acute dMEP drop/);
  assert.equal(injured.hemostasis.perforatorCauterized, 1);
  assert.equal(injured.monitoring.mepAmplitudePct, bleeding.monitoring.mepAmplitudePct * 0.5);
  assert.equal(injured.monitoring.ischemiaAlarm, true);
  assert.equal(injured.monitoring.mepHistory.at(-1).pct, injured.monitoring.mepAmplitudePct);
  assert.equal(injured.perforatorIschemia.active, true);

  const ticking = simTransition(injured, { type: 'TICK_TIME', deltaSec: 2 }).state;
  assert.ok(ticking.monitoring.mepAmplitudePct < injured.monitoring.mepAmplitudePct);
  const paused = simTransition(ticking, { type: 'RAISE_MAP' }).state;
  assert.equal(paused.perforatorIschemia.resectionPaused, true);
  const recovered = simTransition(paused, { type: 'TICK_TIME', deltaSec: 20 }).state;
  assert.equal(recovered.monitoring.ischemiaAlarm, false);
  assert.equal(recovered.monitoring.mepAmplitudePct, 80);
  const resumed = resect(recovered, recovered.scenario.tumor_mesh.center).state;
  assert.ok(resumed.monitoring.mepAmplitudePct <= 80);

  const closure = simTransition(recovered, { type: 'CLOSE_CAVITY' }).state;
  const summary = closure.debrief;
  const score = summary.complicationManagement;
  assert.equal(score.breakdown.bleedsTriggered, 1);
  assert.equal(score.breakdown.bleedsControlled, 1);
  assert.equal(score.breakdown.perforatorCauterized, 1);
  assert.ok(score.score < computeDebriefScore(safe).complicationManagement.score);
  assert.match(summary.summaryBullets.join(' '), /1 of 1 bleeds controlled.*1 deep perforator/);
});

test('fresh aspiration can reopen a packed vessel', () => {
  const pack = control(breach(startCase(), 'pial', 1), 'cottonoid').state;
  const reopened = breach(pack, 'pial');
  assert.equal(reopened.hemostasis.bleedsTriggered, 2);
});
