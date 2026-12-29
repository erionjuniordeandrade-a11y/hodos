// Pure, deterministic Explicit Finite State Machine for the Hodos Awake Mapping Simulator.
// Follows docs/adr/0001-explicit-state-machines.md:
//   - Closed frozen state lists
//   - Single pure transition function: simTransition(state, action, spatialIndex) -> { state, event }
//   - Seeded PRNG state stored inside state for 100% deterministic JSON-exportable replays
// Zero DOM dependencies; runs identically in Node 22+ and browser ESM.

import {
  CLINICAL_STAGES,
  SIM_STATES,
  TOOLS,
  STIM_MODES,
  STIM_POLARITIES,
  SIM_MODES,
  DEFICIT_TYPES,
  createInitialState,
  exportSessionLog,
  appendTimeline,
  reject,
} from './sim_fsm_state.js';
import {
  handleSelectBattery,
  handleAdvanceStage,
  handleSetMode,
  handleSetTool,
  handleSetStimulator,
  handleSetActiveTask,
  handleResectVoxels,
  handlePerfusionIntervention,
} from './sim_fsm_ops.js';
import {
  handleStartStimulation,
  handleCompleteStimulation,
  handleFinishResponseWindow,
} from './sim_fsm_stim.js';
import { handlePlaceTag, handleRemoveTag } from './sim_fsm_tags.js';
import {
  handleLockThreshold,
  handleClassifyResponse,
  handleApplyColdIrrigation,
  handleTickTime,
  handleToggleXray,
  handleCloseCavity,
} from './sim_fsm_events.js';
import { applyHemostasis } from './sim_hemostasis.js';
import { advanceAnesthesia, applyAnesthesiaRequest } from './sim_anesthesia.js';
import { autoCloseIfExpired } from './sim_fsm_state.js';
import { buildReplayFrames } from './sim_fsm_replay.js';

export {
  CLINICAL_STAGES,
  SIM_STATES,
  TOOLS,
  STIM_MODES,
  STIM_POLARITIES,
  SIM_MODES,
  DEFICIT_TYPES,
  createInitialState,
  buildReplayFrames,
  exportSessionLog,
};

function handleHemostasis(state, { method }) {
  const result = applyHemostasis(state, method);
  if (!result) return reject(state, 'HEMOSTASIS_REJECTED', 'invalid_hemostasis_intervention');

  const { detail, message } = result;
  const timeline = appendTimeline(state.timeline, {
    timeSec: state.elapsedSec,
    stage: state.stage,
    simState: state.simState,
    action: 'APPLY_HEMOSTASIS',
    summary: message,
    detail: { ...detail, mepPct: result.state.monitoring.mepAmplitudePct, tool: method },
  });
  return {
    state: { ...result.state, timeline, lastError: null },
    event: { type: 'HEMOSTASIS_APPLIED', ok: true, ...detail, message },
  };
}

function handleAnesthesiaRequest(state, { request }) {
  if (state.stage !== 'CORTICAL_MAPPING' && state.stage !== 'SUBCORTICAL_RESECTION') {
    return reject(state, 'ANESTHESIA_REQUEST_REJECTED', 'not_in_active_surgical_stage');
  }
  if (state.simState === 'STIMULATING') {
    return reject(state, 'ANESTHESIA_REQUEST_REJECTED', 'stimulation_in_progress', {
      request, message: 'Wait for the stimulation train to end.',
    });
  }
  const outcome = applyAnesthesiaRequest(state, request);
  if (!outcome.anesthesia) {
    return reject(state, 'ANESTHESIA_REQUEST_REJECTED', outcome.reason, { request, message: outcome.message });
  }
  const { anesthesia, costSec, message } = outcome;
  const elapsedSec = Number((state.elapsedSec + costSec).toFixed(2));
  const timeline = appendTimeline(state.timeline, {
    timeSec: elapsedSec,
    stage: state.stage,
    simState: state.simState,
    action: 'ANESTHESIA_REQUEST',
    summary: message,
    detail: { request, mepPct: state.monitoring.mepAmplitudePct },
  });
  const exp = autoCloseIfExpired({
    ...state,
    anesthesia,
    elapsedSec,
    awakeTimeRemainingSec: Math.max(0, Number((state.awakeTimeRemainingSec - costSec).toFixed(2))),
    timeline,
    lastError: null,
  }, 'ANESTHESIA_REQUEST');
  return {
    state: exp.state,
    event: {
      type: exp.expired ? 'AWAKE_WINDOW_EXPIRED' : 'ANESTHESIA_REQUESTED',
      ok: true, request, message, awakeWindowExpired: exp.expired, debrief: exp.debrief,
    },
  };
}

/**
 * Pure FSM transition function: (state, action, spatialIndex) -> { state, event }.
 * Never mutates input state. Operating time spent by an action also moves the vitals.
 */
export function simTransition(state, action, spatialIndex = null) {
  const out = route(state, action, spatialIndex);
  const spentSec = out.state.elapsedSec - state.elapsedSec;
  const inSurgery = out.state.stage === 'CORTICAL_MAPPING' || out.state.stage === 'SUBCORTICAL_RESECTION';
  const closed = out.event.type === 'AWAKE_WINDOW_EXPIRED';
  if (action?.type === 'TICK_TIME' || !(spentSec > 0) || !(inSurgery || closed)) return out;
  const vitals = advanceAnesthesia(out.state, spentSec);
  const next = { ...out.state, anesthesia: vitals.anesthesia, monitoring: vitals.monitoring ?? out.state.monitoring };
  if (!closed) return { ...out, state: next };
  // The action that ran out the awake window: close again so the debrief counts its time.
  const closeEntry = next.timeline.at(-1);
  const again = autoCloseIfExpired(
    { ...next, stage: state.stage, timeline: next.timeline.slice(0, -1) }, closeEntry.detail.causeAction,
  );
  return { state: again.state, event: { ...out.event, debrief: again.debrief } };
}

function route(state, action, spatialIndex) {
  if (!state || typeof state !== 'object') {
    throw new TypeError('simTransition requires a valid state object');
  }
  if (!action || typeof action.type !== 'string') {
    return reject(state, 'INVALID_ACTION', 'action.type is required');
  }

  switch (action.type) {
    case 'SELECT_BATTERY': return handleSelectBattery(state, action);
    case 'ADVANCE_STAGE': return handleAdvanceStage(state, action);
    case 'SET_MODE': return handleSetMode(state, action);
    case 'SET_TOOL': return handleSetTool(state, action);
    case 'SET_STIMULATOR': return handleSetStimulator(state, action);
    case 'SET_ACTIVE_TASK': return handleSetActiveTask(state, action);
    case 'START_STIMULATION': return handleStartStimulation(state, action, spatialIndex);
    case 'COMPLETE_STIMULATION': return handleCompleteStimulation(state, action, spatialIndex);
    case 'LOCK_THRESHOLD': return handleLockThreshold(state, action);
    case 'CLASSIFY_RESPONSE': return handleClassifyResponse(state, action);
    case 'FINISH_RESPONSE_WINDOW': return handleFinishResponseWindow(state);
    case 'APPLY_COLD_IRRIGATION': return handleApplyColdIrrigation(state);
    case 'TICK_TIME': return handleTickTime(state, action);
    case 'PLACE_TAG': return handlePlaceTag(state, action);
    case 'REMOVE_TAG': return handleRemoveTag(state, action);
    case 'RESECT_VOXELS': return handleResectVoxels(state, action, spatialIndex);
    case 'APPLY_HEMOSTASIS': return handleHemostasis(state, action);
    case 'ANESTHESIA_REQUEST': return handleAnesthesiaRequest(state, action);
    case 'RAISE_MAP':
    case 'PAUSE_RESECTION': return handlePerfusionIntervention(state, action);
    case 'TOGGLE_XRAY': return handleToggleXray(state, action);
    case 'CLOSE_CAVITY': return handleCloseCavity(state);
    default:
      return reject(state, 'UNKNOWN_ACTION', `unrecognized action "${action.type}"`);
  }
}
