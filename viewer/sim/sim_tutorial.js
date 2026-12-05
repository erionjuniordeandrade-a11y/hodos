// Pure six-step walkthrough state machine for the Awake Mapping Simulator.

export const TUTORIAL_STATUSES = Object.freeze(['welcome', 'active', 'completed', 'exited']);
export const TUTORIAL_WELCOME_STATES = TUTORIAL_STATUSES;
export const TUTORIAL_STEP_IDS = Object.freeze([
  'battery', 'calibrate', 'classify_tag', 'ecog_ad', 'subcortical', 'debrief',
]);

const freezePoint = (point) => Object.freeze([...point]);

export const TUTORIAL_STEPS = Object.freeze([
  Object.freeze({
    id: 'battery', title: 'Build the mapping battery',
    explanation: 'Choose a short set of awake tasks that fits the six-minute window.',
    actionCue: 'Load Optimal, then start cortical mapping.',
    targetSelector: '#preopPanel', hintWorldPoint3: null,
  }),
  Object.freeze({
    id: 'calibrate', title: 'Find the cortical threshold',
    explanation: 'Begin at 1.5 mA and increase in 0.5 mA steps while watching the patient response.',
    actionCue: 'Stimulate exposed cortex, then lock the working threshold.',
    targetSelector: '#stimAmplitude', hintWorldPoint3: freezePoint([-48.8, -7.3, 24.3]),
  }),
  Object.freeze({
    id: 'classify_tag', title: 'Call the response and mark the site',
    explanation: 'Compare the raw response with the task, call the deficit, then tag that cortical site.',
    actionCue: 'Choose a deficit group, then drop a sterile tag at the last site.',
    targetSelector: '#deficitClassifier', hintWorldPoint3: null,
  }),
  Object.freeze({
    id: 'ecog_ad', title: 'Recognize and clear an afterdischarge',
    explanation: 'A longer train can provoke a 3 Hz ECoG afterdischarge. Stop stimulation and wait for the trace to return to baseline.',
    actionCue: 'When an afterdischarge appears, use Cold Ringer’s Irrigation.',
    targetSelector: '#stimDurationSelect', hintWorldPoint3: null,
  }),
  Object.freeze({
    id: 'subcortical', title: 'Resect to a functional boundary',
    explanation: 'Remove lesion in small steps and alternate aspiration with subcortical mapping.',
    actionCue: 'Enter the subcortical stage, then aspirate the lesion center.',
    targetSelector: '#simToolPalette', hintWorldPoint3: freezePoint([-38, 0, 8]),
  }),
  Object.freeze({
    id: 'debrief', title: 'Close and review the case',
    explanation: 'The debrief reveals reference tracts and the session replay for review.',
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

export function getTutorialStep(state, clinicalStage, simState = null) {
  const step = state?.status === 'active' ? STEP_BY_ID.get(state.stepId) : null;
  if (!step || !clinicalStage) return step ?? null;
  if (state.stepId === 'ecog_ad' && state.phase === 'step_down') {
    return { ...step, targetSelector: '#stepDownBtn',
      actionCue: 'ECoG is quiet. Step the current down by 0.5 mA before mapping again.' };
  }
  if (state.stepId === 'subcortical' && simState?.calibration?.postAdStepDownPending) {
    return { ...step, targetSelector: '#stepDownBtn', hintWorldPoint3: null,
      actionCue: 'Step current down by 0.5 mA before returning to mapping.' };
  }
  if (step.id === 'battery' && clinicalStage !== 'PREOP_BATTERY') {
    return { ...step, targetSelector: null, actionCue: 'Choose Next to return to the cortical instructions.' };
  }
  if (clinicalStage === 'PREOP_BATTERY' && step.id !== 'battery') {
    return { ...step, targetSelector: '#preopPanel', hintWorldPoint3: null,
      actionCue: 'Select your battery and start cortical mapping to continue.' };
  }
  if (['calibrate', 'classify_tag', 'ecog_ad'].includes(step.id) && clinicalStage === 'SUBCORTICAL_RESECTION') {
    return { ...step, targetSelector: null, hintWorldPoint3: null,
      actionCue: 'Choose Next to continue with the subcortical steps.' };
  }
  if (step.id === 'subcortical' && clinicalStage === 'SUBCORTICAL_RESECTION') {
    return { ...step, actionCue: 'Select Aspirator, then remove a small amount from the lesion.' };
  }
  return step;
}
