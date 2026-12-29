// Pure six-step walkthrough state machine for the Awake Mapping Simulator.

export const TUTORIAL_STATUSES = Object.freeze(['welcome', 'active', 'completed', 'exited']);
export const TUTORIAL_WELCOME_STATES = TUTORIAL_STATUSES;
export const TUTORIAL_STEP_IDS = Object.freeze([
  'battery', 'calibrate', 'classify_tag', 'ecog_ad', 'subcortical', 'debrief',
]);

import { getPerforatorIschemia } from './sim_neurophys_resect.js';
import { isExcludedTrial } from './sim_dulip_responses.js';
import { vitalsAdvice } from './sim_anesthesia.js';

const freezePoint = (point) => Object.freeze([...point]);
const toolSelector = (tool) => `#simToolPalette [data-tool="${tool}"]`;

export const TUTORIAL_STEPS = Object.freeze([
  Object.freeze({
    id: 'battery', title: 'Build the mapping battery',
    where: 'Right panel',
    explanation: 'Fit the tasks to the six-minute awake testing budget. During mapping, switch Audio: Off to Audio: On at the top right to hear the patient and OR monitor.',
    actionCue: 'Load Optimal, then start cortical mapping.',
    targetSelector: '#preopPanel', hintWorldPoint3: null,
  }),
  Object.freeze({
    id: 'calibrate', title: 'Find the cortical threshold',
    where: 'Bottom bar + 3D brain',
    explanation: 'Start at 1.5 mA to find the lowest current that produces a clear response. A clear response locks the threshold automatically in this case.',
    actionCue: 'Stimulate exposed cortex, then lock the working threshold.',
    targetSelector: '#stimAmplitude', hintWorldPoint3: freezePoint([-48.8, -7.3, 24.3]),
  }),
  Object.freeze({
    id: 'classify_tag', title: 'Call the response and mark the site',
    where: 'Right panel + 3D brain',
    explanation: 'Match the patient response to the task. A sterile tag marks where that response occurred.',
    actionCue: 'Choose a deficit group, then drop a sterile tag at the last site.',
    targetSelector: '#deficitClassifier', hintWorldPoint3: null,
  }),
  Object.freeze({
    id: 'ecog_ad', title: 'Recognize and clear an afterdischarge',
    where: 'Bottom bar + right panel · ECoG',
    explanation: 'A longer train can trigger an afterdischarge (AD) in this exercise. Recognize the rhythmic 3 Hz spikes and clear them before stimulating again.',
    actionCue: 'When an afterdischarge appears, use Cold Ringer’s Irrigation.',
    targetSelector: '#stimDurationSelect', hintWorldPoint3: null,
  }),
  Object.freeze({
    id: 'subcortical', title: 'Resect to a functional boundary',
    where: 'Right panel + bottom bar + 3D brain',
    explanation: 'Map between small aspirations to find the functional boundary of the cavity.',
    actionCue: 'Enter the subcortical stage, then aspirate the lesion center.',
    targetSelector: '#simToolPalette', hintWorldPoint3: freezePoint([-38, 0, 8]),
  }),
  Object.freeze({
    id: 'debrief', title: 'Close and review the case',
    where: 'Right panel',
    explanation: 'Map the CST with Monopolar HF and language with 60 Hz Bipolar. The subcortical HF threshold helps estimate proximity. The dMEP trace monitors motor function and cannot measure distance.',
    actionCue: 'Confirm cavity closure, then inspect the 3D replay and scorecard.',
    targetSelector: '#closeCavityBtn', hintWorldPoint3: null,
  }),
]);

const STEP_BY_ID = new Map(TUTORIAL_STEPS.map((step) => [step.id, step]));

export function createTutorialState() {
  return { status: 'welcome', stepId: null };
}

function adjacentStep(stepId, direction) {
  const index = TUTORIAL_STEP_IDS.indexOf(stepId);
  return TUTORIAL_STEP_IDS[index + direction] || TUTORIAL_STEP_IDS[0];
}

function advance(state) {
  const index = TUTORIAL_STEP_IDS.indexOf(state.stepId);
  return index < 0 || index === TUTORIAL_STEP_IDS.length - 1
    ? { status: 'exited', stepId: null }
    : { status: 'active', stepId: TUTORIAL_STEP_IDS[index + 1] };
}

function shouldAdvance(state, simState, simEvent) {
  if (simEvent?.ok !== true) return false;
  switch (state.stepId) {
    case 'battery':
      return simEvent.type === 'BATTERY_SELECTED' && simState.stage === 'CORTICAL_MAPPING';
    case 'calibrate':
      return simEvent.type === 'THRESHOLD_LOCKED'
        ? Boolean(simState.calibration?.calibrated)
        : simEvent.type === 'STIMULATION_COMPLETED' && simState.stage === 'CORTICAL_MAPPING' && Boolean(
          simState.calibration?.calibrated || simEvent.calibration?.calibrated ||
          (simEvent.result?.surface === 'cortical' && simEvent.result?.deficitTriggered),
        );
    case 'classify_tag': {
      const site = simState.lastStimulation?.point3;
      const tag = simEvent.tag;
      const sameSite = Array.isArray(site) && Array.isArray(tag?.point3) &&
        site.every((value, index) => Math.abs(value - tag.point3[index]) < 0.1);
      return simEvent.type === 'TAG_PLACED' && (simState.tags?.length ?? 0) > 0 &&
        Boolean(simState.lastStimulation?.classified) && sameSite;
    }
    case 'ecog_ad':
      return state.phase === 'step_down' && simEvent.type === 'STIMULATOR_UPDATED' &&
        !simState.calibration?.postAdStepDownPending;
    case 'subcortical':
      return simEvent.type === 'VOXELS_RESECTED' && simEvent.removedCount > 0 &&
        (simState.resectedVoxelIds?.length ?? 0) > 0;
    default:
      return false;
  }
}

/** Pure transition function. Observations advance only on successful clinical events. */
export function tutorialTransition(state, event) {
  if (!state || typeof state !== 'object') throw new TypeError('tutorialTransition requires a state object');
  if (!event || typeof event.type !== 'string') {
    return { state, event: { type: 'INVALID_EVENT', ok: false } };
  }

  let next = state;
  switch (event.type) {
    case 'START':
      next = { status: 'active', stepId: TUTORIAL_STEP_IDS[0] };
      break;
    case 'NEXT':
      if (state.status === 'active') next = advance(state);
      break;
    case 'BACK':
      if (state.status === 'active') {
        next = { status: 'active', stepId: adjacentStep(state.stepId, -1) };
      }
      break;
    case 'EXIT':
      next = { status: 'exited', stepId: null };
      break;
    case 'OBSERVE': {
      const observed = event.simState;
      if (state.status !== 'active' || !observed) break;
      if (observed.mode === 'graded') {
        next = { status: 'exited', stepId: null };
      } else if (observed.stage === 'DEBRIEF') {
        next = state.stepId === 'debrief' && event.simEvent?.type === 'CAVITY_CLOSED' && event.simEvent.ok
          ? { status: 'completed', stepId: null }
          : { status: 'exited', stepId: null };
      } else if (state.stepId === 'ecog_ad' && state.phase !== 'step_down' &&
        event.simEvent?.ok && event.simEvent.type === 'COLD_IRRIGATION_APPLIED' &&
        observed.calibration?.postAdStepDownPending) {
        next = { ...state, phase: 'step_down' };
      } else if (shouldAdvance(state, observed, event.simEvent)) {
        next = advance(state);
      }
      break;
    }
    default:
      return { state, event: { type: event.type, ok: false } };
  }
  return { state: next, event: { type: event.type, ok: true } };
}

function item(id, label, done, target) {
  return { id, label, done: Boolean(done), target };
}

function checklistFor(stepId, phase, stage, sim) {
  const tool = sim?.activeTool ?? sim?.tool;
  switch (stepId) {
    case 'battery':
      return [
        item('select_tasks', 'Right panel → click Load Optimal or pick 2–4 tasks within 6 min.',
          sim?.selectedTaskIds?.length, '#selectRecommendedBtn'),
        item('start_mapping', 'Click Start Cortical Mapping.',
          stage && stage !== 'PREOP_BATTERY', '#startMappingBtn'),
      ];
    case 'calibrate': {
      const tried = sim?.stimHistory?.length > 0;
      const excluded = tried && isExcludedTrial(sim.lastStimulation);
      const ramping = tried && !excluded && sim.lastStimulation?.deficitTriggered === false;
      const current = sim?.stimulator?.amplitudeMa;
      const lastCurrent = sim?.lastStimulation?.amplitudeMa;
      const readyToRetry = ramping && current > lastCurrent;
      const atCeiling = ramping && current >= 6 && !readyToRetry;
      const lockLabel = excluded ? 'The last trial was excluded. Click the cyan ring again.'
        : readyToRetry ? 'Click the cyan ring again at the new current.'
        : atCeiling ? 'Current is at 6 mA. Check the site and task before another trial.'
        : ramping ? 'Right panel → use +0.5 to raise the current, then click the ring again.'
        : 'Right panel → click Lock mA to lock manually once you see a clear response.';
      const lockTarget = excluded || readyToRetry || atCeiling ? '#simViewport' : ramping ? '#stimAmplitudeUp' : '#lockThresholdBtn';
      return [
        item('bipolar', 'Bottom bar → select 60 Hz Bipolar in Click mode.',
          tool === 'bipolar' && sim?.deliveryMode !== 'hold', tool === 'bipolar' ? '#deliveryClickBtn' : toolSelector('bipolar')),
        item('stimulate', 'Click the cyan ring on the 3D brain. Use +0.5 in the right panel to ramp until the patient reacts.',
          tried, '#simViewport'),
        item('lock', lockLabel, sim?.calibration?.calibrated, lockTarget),
      ];
    }
    case 'classify_tag':
      if (isExcludedTrial(sim?.lastStimulation)) {
        return [item('repeat_trial', 'Trial excluded. Repeat the task after recovery to obtain a new response.', false, '#simViewport')];
      }
      return [
        item('classify', 'Right panel → pick a chip under Call the Deficit (e.g. Speech Arrest).',
          sim?.lastStimulation?.classified, '#deficitClassifier'),
        item('tag_tool', 'Bottom bar → select Sterile Tag.', tool === 'tag', toolSelector('tag')),
        item('place_tag', 'Click the same cortical spot on the 3D brain to drop tag #1.',
          sim?.tags?.length, '#simViewport'),
      ];
    case 'ecog_ad': {
      const irrigated = phase === 'step_down';
      const target = tool && tool !== 'bipolar' ? toolSelector('bipolar')
        : sim?.deliveryMode === 'hold' ? '#deliveryClickBtn'
        : sim?.presetDuration === 5.5 ? '#simViewport' : '#stimDurationSelect';
      return [
        item('provoke_ad', 'Bottom bar → select 60 Hz Bipolar and Click. Set Train to 5.5 s (>4 s AD risk) and stimulate cortex until 3 Hz ECoG spikes appear.',
          irrigated || sim?.simState === 'AFTERDISCHARGE' || sim?.simState === 'SEIZURE', target),
        item('irrigate', "Right panel · ECoG → stop stimulating and click Cold Ringer's Irrigation immediately.",
          irrigated, '#coldIrrigationBtn'),
        item('step_down', 'Click Step Down −0.5 mA once ECoG is quiet.',
          irrigated && sim && !sim.calibration?.postAdStepDownPending, '#stepDownBtn'),
      ];
    }
    case 'subcortical':
      return [
        item('enter_resection', 'Right panel → click Subcortical Stage →',
          stage === 'SUBCORTICAL_RESECTION', '#advanceStageBtn'),
        item('aspirate', 'Bottom bar → select Aspirator and click the cyan ring at the lesion center.',
          sim?.resectedVoxelIds?.length, tool === 'aspirator' ? '#simViewport' : toolSelector('aspirator')),
        item('map_boundary', 'Alternate Aspirator with Monopolar HF (CST) or 60 Hz Bipolar (language). Use Cottonoid + Warm Irrigation if a vessel bleeds.',
          false, toolSelector('monopolar')),
      ];
    case 'debrief':
      return [
        item('close', 'Right panel → click Close Cavity, then Confirm Close.',
          stage === 'DEBRIEF', sim?.closeConfirmPending ? '#confirmCloseCavityBtn' : '#closeCavityBtn'),
        item('review', 'Inspect the four-dimension Scorecard, X-Ray tracts, and 3D Timeline Replay.',
          false, '#debriefScorecard'),
      ];
  }
}

function nextSafetyAction(sim) {
  if (sim?.hemostasis?.active) {
    return item('control_bleed',
      'Active bleed! Above the 3D brain, click Cottonoid + Warm Irrigation. It works for all simulated bleeds. Never cauterize a deep perforator.',
      false, '#applyCottonoidBtn');
  }
  if (sim?.simState === 'AFTERDISCHARGE' || sim?.simState === 'SEIZURE') {
    return item('irrigate', "Right panel · ECoG → stop stimulating and click Cold Ringer's Irrigation immediately.",
      false, '#coldIrrigationBtn');
  }
  if (sim?.calibration?.postAdStepDownPending) {
    return item('step_down', 'Right panel · ECoG → click Step Down −0.5 mA before mapping again.', false, '#stepDownBtn');
  }
  if (sim && getPerforatorIschemia(sim).active) {
    if (sim.perforatorIschemia?.mapBoostActive) {
      return item('wait_for_mep', 'Resection paused. Reassess the dMEP trace. Recovery may be incomplete.', false, '#mapStatus');
    }
    return item('raise_map', 'dMEP alarm! Right panel · Direct Cortical MEP → click Raise MAP + Pause. Reassess the trace and review possible causes.',
      false, '#raiseMapBtn');
  }
  const advice = sim?.stage === 'CORTICAL_MAPPING' || sim?.stage === 'SUBCORTICAL_RESECTION' ? vitalsAdvice(sim) : null;
  if (advice) return item(advice.id, advice.text, false, advice.target);
  return null;
}

export function getTutorialStep(state, clinicalStage, simState = null) {
  const step = state?.status === 'active' ? STEP_BY_ID.get(state.stepId) : null;
  if (!step) return null;
  const stage = clinicalStage ?? simState?.stage;
  const items = checklistFor(step.id, state.phase, stage, simState);
  let active = items.findIndex((entry) => !entry.done);
  let { actionCue, targetSelector, hintWorldPoint3, where } = step;

  const safety = nextSafetyAction(simState);
  if (safety) {
    const matchingItem = items.findIndex((entry) => entry.id === safety.id);
    active = matchingItem >= 0 ? matchingItem : step.id === 'subcortical' ? 2 : Math.max(0, active);
    items[active] = safety;
    targetSelector = safety.target;
    hintWorldPoint3 = null;
    where = safety.id === 'control_bleed' ? 'Above the 3D brain' : 'Right panel';
    actionCue = safety.label;
  } else if (step.id === 'ecog_ad' && state.phase === 'step_down' && !simState) {
    targetSelector = '#stepDownBtn';
    actionCue = items[2].label;
  } else if (stage === 'PREOP_BATTERY' && step.id !== 'battery') {
    active = -1;
    where = 'Right panel';
    targetSelector = '#preopPanel';
    hintWorldPoint3 = null;
    actionCue = 'Finish the mapping battery and click Start Cortical Mapping to continue.';
  } else if (stage === 'SUBCORTICAL_RESECTION' && ['calibrate', 'classify_tag', 'ecog_ad'].includes(step.id)) {
    active = -1;
    targetSelector = null;
    hintWorldPoint3 = null;
    actionCue = 'Choose Next to return to the subcortical steps.';
  } else {
    if (simState) targetSelector = items[active]?.target ?? null;
    if (items[active]?.id === 'repeat_trial') {
      where = '3D brain';
      actionCue = items[active].label;
    }
    if (step.id === 'classify_tag') hintWorldPoint3 = simState?.lastStimulation?.point3 ?? null;
    if (step.id === 'ecog_ad' && targetSelector === '#simViewport') {
      hintWorldPoint3 = simState?.lastStimulation?.point3 ?? STEP_BY_ID.get('calibrate').hintWorldPoint3;
    }
    if (step.id === 'subcortical' && stage && stage !== 'SUBCORTICAL_RESECTION') hintWorldPoint3 = null;
    if (step.id === 'battery' && stage && stage !== 'PREOP_BATTERY') {
      actionCue = 'Choose Next to return to the cortical instructions.';
      targetSelector = null;
    }
    if (step.id === 'battery' && simState?.batteryOverBudget) {
      items[active] = item('adjust_budget', 'Deselect tasks in the right panel until the battery fits within 6 min.',
        false, '#batteryTaskList');
      targetSelector = items[active].target;
    }
  }
  const checklist = items.map(({ id, label, done }, index) => ({ id, label, done, active: index === active }));
  return { ...step, where, checklist, actionCue, targetSelector, hintWorldPoint3, urgent: Boolean(safety) };
}
