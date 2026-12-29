import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialState, simTransition, exportSessionLog } from '../../viewer/sim/sim_fsm.js';
import { triggerPerforatorIschemia } from '../../viewer/sim/sim_neurophys_resect.js';
import { createTrialPrompt } from '../../viewer/sim/sim_dulip.js';
import { createLiveUtterance, previewLiveInterruption } from '../../viewer/sim/sim_dulip_responses.js';
import { EMG_CHANNELS, generateEmgSweep, getEmgRecruitment } from '../../viewer/sim/sim_emg.js';

const scenario = {
  id: 'sensory-loop',
  awake_budget_sec: 2700,
  tract_thresholds: {
    FAT_L: { deficitType: 'speech_arrest', thresholdMa: 2, validTasks: ['do80_naming'] },
    CST_L: { label: 'CST', monopolarMotor: true },
  },
  tumor_mesh: {
    voxels: [{ id: 'a', x: 0, y: 0, z: 0 }, { id: 'b', x: 5, y: 0, z: 0 }],
  },
};

const horse = {
  ...createTrialPrompt('do80_naming', 0),
  target: 'Horse', expectedResponse: 'This is a horse.', semanticFoil: 'Dog', phonologicalFoil: 'Torse',
};

const speechIndex = {
  queryAllDistances: () => [],
  querySphere: () => ({ tracts: { FAT_L: { fraction: 1, minDistanceMm: 0 } } }),
};

test('a matched stimulation interrupts the in-flight utterance and preserves the blind classification', () => {
  const start = { ...createInitialState(scenario, { seed: 1 }), stage: 'CORTICAL_MAPPING', activeTaskId: 'do80_naming' };
  const action = { type: 'START_STIMULATION', point3: [0, 0, 0], amplitudeMa: 2 };
  const { state, event } = simTransition(start, action, speechIndex);
  assert.equal(event.preview.deficitType, 'speech_arrest');
  assert.equal(state.rngState, start.rngState);
  assert.equal(state.stimHistory.length, 0);

  const trial = horse;
  const utterance = createLiveUtterance(trial);
  assert.equal(utterance.textAt(1), 'This is a…');
  assert.match(utterance.textAt(3.95), new RegExp(trial.target, 'i'));
  assert.equal(utterance.textAt(2.06), 'This is a h');
  const interruption = previewLiveInterruption(trial, event.preview, utterance.textAt(2.06));
  assert.match(interruption.text, /^This is a h—.*silent/);
  assert.match(interruption.recovery, /…horse.*Sorry/i);
  assert.doesNotMatch(interruption.text + interruption.recovery, /FAT_L|tract|speech arrest/i);

  const duringPulse = simTransition(state, { type: 'TICK_TIME', deltaSec: 2 }, speechIndex).state;
  const complete = simTransition(duringPulse, { type: 'COMPLETE_STIMULATION' }, speechIndex);
  assert.equal(complete.state.elapsedSec - start.elapsedSec, 12);
  assert.equal(start.awakeTimeRemainingSec - complete.state.awakeTimeRemainingSec, 12);
  assert.equal(complete.event.trueDeficit, 'speech_arrest');
  const call = simTransition(complete.state, { type: 'CLASSIFY_RESPONSE', classifiedDeficit: 'speech_arrest' });
  assert.equal(call.event.classification.correct, true);

  const mismatched = simTransition(start, { ...action, activeTaskId: 'finger_tapping' }, speechIndex);
  assert.equal(previewLiveInterruption(trial, mismatched.event.preview, 'This is a h'), null);
});

test('live DuLIP interruptions preserve the carrier and distinguish the observed errors', () => {
  const trial = horse;
  const interrupt = (deficitType) => previewLiveInterruption(
    trial, { deficitTriggered: true, activeTaskId: trial.taskId, deficitType }, 'This is a…'
  );
  assert.match(interrupt('articulatory_slur').text, /This is a… h-h-hor…/);
  assert.match(interrupt('semantic_paraphasia').text, /This is a… dog/);
  assert.match(interrupt('phonological_paraphasia').text, /This is a… torse/);
  assert.match(interrupt('anomia').text, /This is a… .*I know it/);
  assert.match(interrupt('motor_arrest').text, /silent/);
  const count = createLiveUtterance(createTrialPrompt('counting', 0));
  assert.equal(count.textAt(1.3), '1, 2…');
  assert.equal(count.textAt(3.95), '1, 2, 3, 4, 5');
});

test('three EMG channels synthesize a deterministic 50 ms sweep with scaled polyphasic recruitment', () => {
  assert.deepEqual(EMG_CHANNELS.map((channel) => channel.latencyMs), [15.2, 21.4, 38.6]);
  const quiet = generateEmgSweep();
  const low = generateEmgSweep({ triggered: true, recruitment: { hand: { amplitudeUv: 200 } } });
  const high = generateEmgSweep({ triggered: true, recruitment: { hand: { amplitudeUv: 800 } } });
  assert.equal(quiet.sweepMs, 50);
  assert.equal(quiet.artifactMs, null);
  assert.equal(high.artifactMs, 0);
  assert.deepEqual(quiet, generateEmgSweep());

  const [face, hand, leg] = high.channels;
  assert.deepEqual([face.amplitudeUv, hand.amplitudeUv, leg.amplitudeUv], [0, 800, 0]);
  assert.equal(hand.latencyMs, 21.4);
  const peak = (sweep) => Math.max(...sweep.channels[1].samples);
  assert.ok(peak(high) > 3.8 * peak(low));
  const delta = hand.samples.map((sample, i) => sample - quiet.channels[1].samples[i]);
  assert.equal(delta.findIndex((sample) => sample !== 0) / (delta.length - 1) * 50, 21.4);
  assert.ok(Math.min(...delta) < 0);
  assert.equal(getEmgRecruitment({ mepReadout: { mepTriggered: true, muscle: 'Tibialis anterior (Leg)', amplitudeUv: 300, latencyMs: 38.7 } }).leg.amplitudeUv, 300);
});

const motorIndex = {
  querySphere: () => ({ tracts: {} }),
  queryAllDistances: () => [{ tractId: 'CST_L', minDistanceMm: 2 }],
};

function resect(state, x) {
  return simTransition(state, { type: 'RESECT_VOXELS', point3: [x, 0, 0], radiusMm: 1 }, motorIndex);
}

test('raising MAP pauses aspiration and progressively recovers dMEP while untreated resection worsens it', () => {
  const initial = { ...createInitialState(scenario, { mode: 'practice' }), stage: 'SUBCORTICAL_RESECTION' };
  assert.equal(initial.perforatorIschemia.mapMmHg, 75);
  assert.equal(simTransition(initial, { type: 'RAISE_MAP' }).event.ok, false);
  const near = resect(initial, 0).state;
  assert.equal(near.monitoring.mepAmplitudePct, 100);
  const alarm = { ...near, ...triggerPerforatorIschemia(near) };
  const nadir = alarm.monitoring.mepAmplitudePct;
  assert.ok(nadir <= 50 && alarm.perforatorIschemia.active);

  const worsened = resect(alarm, 5).state;
  assert.ok(worsened.monitoring.mepAmplitudePct < nadir);
  assert.equal(worsened.perforatorIschemia.unaddressedSteps, 1);
  const untreated = simTransition(worsened, { type: 'TICK_TIME', deltaSec: 2 }).state;
  assert.ok(untreated.monitoring.mepAmplitudePct < worsened.monitoring.mepAmplitudePct);
  const closed = simTransition(untreated, { type: 'CLOSE_CAVITY' }).state;
  assert.match(closed.debrief.summaryBullets.join(' '), /dMEP nadir.*continued during/i);

  const raised = simTransition(alarm, { type: 'RAISE_MAP' });
  assert.equal(raised.event.ok, true);
  assert.equal(raised.state.perforatorIschemia.mapMmHg, 95);
  assert.equal(raised.state.timeline.at(-1).action, 'RAISE_MAP');
  assert.equal(resect(raised.state, 5).event.ok, false);
  assert.equal(raised.state.monitoring.mepAmplitudePct, nadir);

  const tick = (state, deltaSec) => simTransition(state, { type: 'TICK_TIME', deltaSec }).state;
  const first = tick(raised.state, 1);
  const second = tick(first, 1);
  assert.ok(nadir < first.monitoring.mepAmplitudePct && first.monitoring.mepAmplitudePct < second.monitoring.mepAmplitudePct);
  const recovered = tick(second, 30);
  assert.equal(recovered.monitoring.mepAmplitudePct, 80);
  assert.equal(recovered.perforatorIschemia.active, false);
  assert.equal(recovered.perforatorIschemia.resectionPaused, false);
  assert.equal(recovered.perforatorIschemia.nadirPct, nadir);
  assert.equal("perforatorIschemia" in exportSessionLog(recovered), false);
});

test('cortical LF motor recruitment uses the same EMG channels while subcortical arrest does not trigger them', () => {
  const lf = {
    mode: 'penfield_60hz',
    surface: 'cortical',
    deficitTriggered: true,
    hitTractId: 'CST_L',
    point3: [0, 0, 44],
    amplitudeMa: 3.5,
  };
  const recruitment = getEmgRecruitment(lf, scenario);
  assert.deepEqual(Object.keys(recruitment), ['hand']);
  assert.ok(recruitment.hand.amplitudeUv > 0);
  assert.ok(Math.abs(recruitment.hand.latencyMs - 21.4) <= 0.4);
  assert.deepEqual(getEmgRecruitment({ ...lf, surface: 'subcortical' }, scenario), {});
  assert.deepEqual(getEmgRecruitment({ ...lf, hitTractId: 'FAT_L' }, scenario), {});
});

test('pausing alone buys time and MAP recovery respects the ceiling from accumulated CST damage', () => {
  const initial = { ...createInitialState(scenario), stage: 'SUBCORTICAL_RESECTION' };
  const structuralIndex = {
    ...motorIndex,
    querySphere: () => ({ tracts: { CST_L: { fraction: 0.2, minDistanceMm: 2 } } }),
  };
  const alarm = simTransition(initial, { type: 'RESECT_VOXELS', point3: [0, 0, 0], radiusMm: 1 }, structuralIndex).state;
  const paused = simTransition(alarm, { type: 'PAUSE_RESECTION' });
  assert.equal(paused.state.perforatorIschemia.mapMmHg, 75);
  assert.equal(paused.state.timeline.at(-1).action, 'PAUSE_RESECTION');

  const slow = simTransition(paused.state, { type: 'TICK_TIME', deltaSec: 1 }).state;
  const raised = simTransition(paused.state, { type: 'RAISE_MAP' }).state;
  const fast = simTransition(raised, { type: 'TICK_TIME', deltaSec: 1 }).state;
  assert.ok(slow.monitoring.mepAmplitudePct < fast.monitoring.mepAmplitudePct);
  const repeat = simTransition(fast, { type: 'RAISE_MAP' });
  assert.equal(repeat.event.ok, false);
  const recovered = simTransition(fast, { type: 'TICK_TIME', deltaSec: 30 }).state;
  assert.equal(recovered.monitoring.mepAmplitudePct, 64);
  assert.equal(recovered.tractDamage.CST_L.fraction, 0.2);
  assert.equal(recovered.timeline.at(-1).action, 'DMEP_STABILIZED');
  const farIndex = { querySphere: () => ({ tracts: {} }), queryAllDistances: () => [] };
  const remoteResection = simTransition(recovered, { type: 'RESECT_VOXELS', point3: [5, 0, 0], radiusMm: 1 }, farIndex).state;
  assert.equal(remoteResection.monitoring.mepAmplitudePct, 64);
  assert.equal(remoteResection.perforatorIschemia.active, false);
});
