import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, simTransition } from '../../viewer/sim/sim_fsm.js';
import { SCENARIOS } from '../../viewer/sim/sim_scenarios.js';
import { tasksForScenario } from '../../viewer/sim/sim_dulip.js';
import {
  createRehearsal, rehearsalTransition, sampleTrial, teamCall, readback, REHEARSAL_PHASES,
} from '../../viewer/sim/sim_rehearsal.js';

const initial = (sc = SCENARIOS[0]) => createInitialState(sc, { seed: 417, mode: 'practice' });
function run(sim, taskIds = sim.scenario.optimal_loadout) {
  let flow = createRehearsal();
  const send = (type, value, current = sim) => {
    flow = rehearsalTransition(flow, { type, value }, current);
    assert.ok(REHEARSAL_PHASES.includes(flow.phase));
    return flow;
  };
  send('START', taskIds);
  return { send, get: () => flow };
}
function ready(sim) {
  const { send, get } = run(sim, ['counting']);
  send('SIDE', sim.scenario.hemisphere);
  send('CHECK_IN');
  send('PRESENT');
  send('ANSWER');
  send('ACCEPT');
  assert.equal(get().phase, 'reference');
  send('FIELD', null, simTransition(sim, { type: 'SELECT_BATTERY', taskIds: ['counting'] }).state);
  return { send, get };
}

test('The time-out catches a wrong side. An unheard instruction cannot become a baseline.', () => {
  const sim = initial(SCENARIOS[1]);
  const { send, get } = run(sim);
  assert.equal(send('SIDE', 'L').phase, 'timeout');
  assert.match(get().feedback, /side/i);
  assert.equal(send('SIDE', 'R').phase, 'awake');
  assert.equal(send('PRESENT').phase, 'waiting');
  assert.equal(send('ACCEPT').phase, 'waiting');
  assert.equal(send('ANSWER').phase, 'response');
  assert.equal(send('ACCEPT').phase, 'response');
  assert.equal(get().samples.length, 0);
  assert.equal(send('CHECK_IN').phase, 'contact');
  assert.equal(send('PRESENT').phase, 'waiting');
  send('ANSWER');
  assert.equal(send('ACCEPT').samples[0].taskId, 'line_bisection');
  assert.equal(get().phase, 'waiting');
  assert.equal(sim.elapsedSec, 0);
  assert.equal(sim.rngState, 417);
  assert.deepEqual(send('BACK'), createRehearsal());
  assert.deepEqual(send('ANSWER'), createRehearsal());
});

test('only a heard, answered rehearsal cue supplies the baseline mark or picture choice', () => {
  const sim = initial(SCENARIOS[1]);
  const { send, get } = run(sim, ['line_bisection', 'pptt_semantic']);
  const sample = () => sampleTrial(get(), sim);
  send('SIDE', sim.scenario.hemisphere);
  send('PRESENT');
  send('ANSWER');
  assert.equal(sample().observation, null);
  send('CHECK_IN');
  send('PRESENT');
  assert.equal(sample().observation, null);
  send('ANSWER');
  assert.equal(sample().observation.lineBisectionOffsetPct, 0);
  send('ACCEPT');
  assert.equal(sample().observation, null);
  send('ANSWER');
  assert.equal(sample().observation.pointedChoice, 'Palm tree');
  send('REPEAT');
  assert.equal(sample().observation, null);
  send('ANSWER');
  assert.equal(sample().observation.pointedChoice, 'Eye');
});

test('Every chosen task gets its own unstimulated reference, including the correct visual field', () => {
  for (const sc of SCENARIOS) {
    const sim = initial(sc);
    const ids = tasksForScenario(sc).map(task => task.id);
    const { send, get } = run(sim, ids);
    send('SIDE', sc.hemisphere);
    send('CHECK_IN');
    send('PRESENT');
    for (const id of ids) {
      assert.equal(get().phase, 'waiting');
      const original = sampleTrial(get(), sim);
      assert.equal(original.trial.taskId, id);
      if (id === 'visual_field_naming' && sc.visual_field_target_quadrant === 'right_field') {
        assert.equal(original.quadrant, 'upper_right');
        assert.equal(original.trial.comparisonKey, 'lower_left');
      }
      send('ANSWER');
      send('REPEAT');
      assert.equal(sampleTrial(get(), sim).trial.trialIndex, original.trial.trialIndex + 1);
      send('ANSWER');
      send('ACCEPT');
    }
    const flow = get();
    assert.equal(flow.phase, 'reference');
    assert.deepEqual(flow.samples.map(s => s.taskId), ids);
    assert.ok(flow.samples.every(s => s.response && s.attempts === 2));
    assert.equal(flow.reference, sim.monitoring.mepAmplitudePct);
    const visual = flow.samples.find(s => s.taskId === 'visual_field_naming');
    if (sc.visual_field_target_quadrant === 'right_field') {
      assert.equal(visual.quadrant, 'lower_right', 'repeat samples the other quadrant on the same side');
    } else if (sc.visual_field_target_quadrant) {
      assert.equal(visual.quadrant, sc.visual_field_target_quadrant);
    }
    assert.equal(send('FIELD').phase, 'reference', 'no field until clinical stage accepts battery');
  }
});

test('A graded handoff and the operative stage require the same calibration and mapping evidence', () => {
  const { get } = ready(initial());
  const field = get();
  const cortex = { ...initial(), stage: 'CORTICAL_MAPPING', mode: 'graded', classifications: [{}] };
  for (const [calibrated, tagged, confirmed, allowed] of [
    [false, false, false, false], [false, true, false, false], [true, false, false, false],
    [true, true, false, true], [true, false, true, true],
  ]) {
    const sim = { ...cortex, calibration: { calibrated }, tags: tagged ? [{}] : [], siteTrials: { a: { confirmed } } };
    const review = rehearsalTransition(field, { type: 'REVIEW', value: 'handoff' }, sim);
    assert.equal(review.phase, allowed ? 'handoff' : 'field');
    const { event } = simTransition(sim, { type: 'ADVANCE_STAGE', stage: 'SUBCORTICAL_RESECTION' });
    assert.equal(event.ok, allowed);
    if (!allowed) assert.equal(event.reason, 'mapping_incomplete_in_graded');
  }
  const practice = { ...cortex, mode: 'practice' };
  assert.equal(rehearsalTransition(field, { type: 'REVIEW', value: 'handoff' }, practice).phase, 'handoff');
});

test('A readback uses current displayed amplitude. A wrong comparison, a return or a failed advance never commits a handoff.', () => {
  const sim = initial();
  const { send, get } = ready(sim);
  const cortex = { ...sim, stage: 'CORTICAL_MAPPING', elapsedSec: 27, classifications: [{}] };
  const changed = { ...cortex, monitoring: { ...sim.monitoring, mepAmplitudePct: 64, mepStatus: 'warning' } };
  assert.equal(send('REVIEW', 'handoff', changed).phase, 'handoff');
  assert.equal(send('COMPARE', 'same', changed).compared, false);
  assert.equal(send('COMPARE', 'lower', changed).compared, true);
  assert.equal(send('FIELD', null, changed).phase, 'handoff');
  assert.equal(send('BACK', null, changed).phase, 'field');
  assert.equal(get().notes.length, 0);
  send('REVIEW', 'handoff', changed);
  send('COMPARE', 'lower', changed);
  send('SPEECH', 'unchanged', changed);
  const deep = { ...changed, stage: 'SUBCORTICAL_RESECTION' };
  assert.equal(send('FIELD', null, deep).notes[0].mepPct, 64);
  send('REVIEW', 'check', deep);
  send('COMPARE', 'lower', deep);
  send('SPEECH', 'unchanged', deep);
  assert.equal(send('FIELD', null, deep).notes[1].timeSec, 27);
  send('REVIEW', 'signout', deep);
  send('COMPARE', 'lower', deep);
  send('SPEECH', 'unchanged', deep);
  send('REASON', 'Functional boundary', deep);
  assert.equal(send('CLOSED', null, { ...deep, stage: 'DEBRIEF' }).phase, 'debrief');
  assert.equal(get().notes.at(-1).reason, 'Functional boundary');
  assert.deepEqual(send('RESET'), createRehearsal());
});

test('Acute events supersede routine dialogue. No hidden truth is read or announced. Expiry has no invented sign-out.', () => {
  const sim = { ...initial(), stage: 'SUBCORTICAL_RESECTION', lastStimulation: { trueDeficit: 'secret' } };
  const { send } = ready(initial());
  for (const simState of ['AFTERDISCHARGE', 'SEIZURE', 'STIMULATING', 'RECOVERY']) {
    const busy = { ...sim, simState };
    assert.equal(send('REVIEW', 'check', busy).phase, 'field');
    assert.equal(teamCall(busy).urgent, true);
  }
  const bleed = { ...sim, hemostasis: { active: true, kind: 'pial' } };
  assert.match(teamCall(bleed).message, /bleed/i);
  assert.equal(send('REVIEW', 'signout', bleed).phase, 'field');
  assert.doesNotMatch(JSON.stringify([readback(sim), teamCall(sim)]), /secret/);
  const expired = send('EXPIRED', null, { ...sim, stage: 'DEBRIEF' });
  assert.equal(expired.phase, 'debrief');
  assert.equal(expired.expired, true);
  assert.equal(expired.notes.length, 0);
});

test('Stable dMEP does not stand in for speech. Readback retains the pre-closure observations.', () => {
  const { send, get } = ready(initial());
  const sim = initial();
  const deep = { ...sim, stage: 'SUBCORTICAL_RESECTION', simState: 'RESPONSE_WINDOW',
    monitoring: { ...sim.monitoring, continuousSpeechStatus: 'degrading' }, eorPercent: 5.3 };
  send('REVIEW', 'signout', deep);
  send('COMPARE', 'same', deep);
  send('SPEECH', 'unchanged', deep);
  assert.match(get().feedback, /speech/i);
  assert.equal(send('REASON', 'Monitoring concern', deep).reason, '');
  send('SPEECH', 'changed', deep);
  send('REASON', 'Monitoring concern', deep);
  const closed = send('CLOSED', null, { ...deep, stage: 'DEBRIEF', simState: 'IDLE' });
  assert.equal(closed.notes[0].ecog, 'RESPONSE_WINDOW');
  assert.equal(closed.notes[0].eor, 5.3);
  assert.equal(closed.notes[0].speech, 'degrading');
});

test('An afterdischarge in a response window preempts a team review', () => {
  const { send } = ready(initial());
  const sim = initial();
  const cortex = { ...sim, stage: 'CORTICAL_MAPPING', simState: 'RESPONSE_WINDOW',
    complications: { ...sim.complications, activeAdStartedAtSec: 0 } };
  assert.equal(send('REVIEW', 'signout', cortex).phase, 'field');
});

test('A pending valid response needs a call before sign-out. An excluded AD trial cannot be classified.', () => {
  const { send } = ready(initial());
  const stim = { classified: false };
  const cortex = { ...initial(), stage: 'CORTICAL_MAPPING', lastStimulation: stim };
  assert.equal(send('REVIEW', 'signout', cortex).phase, 'field');
  assert.equal(send('REVIEW', 'check', cortex).phase, 'check');
  send('BACK', null, cortex);
  const after = { ...cortex, lastStimulation: { ...stim, invalidatedByAd: true } };
  assert.doesNotMatch(teamCall(after).message, /Record your call/);
  assert.equal(send('REVIEW', 'signout', after).phase, 'signout');
});
