// The OR rehearsal observes the surgical FSM. It never evaluates a stimulation,
// consumes the case RNG, edits a score, or infers the cause of a signal change.
import { createTrialPrompt, generatePatientResponse, getDulipTaskById } from './sim_dulip.js';
import { gradedMappingBlock } from './sim_fsm_state.js';
import { isExcludedTrial } from './sim_dulip_responses.js';

export const REHEARSAL_PHASES = Object.freeze([
  'off', 'timeout', 'awake', 'contact', 'waiting', 'response', 'reference',
  'field', 'check', 'handoff', 'signout', 'debrief',
]);

export const STOP_REASONS = Object.freeze([
  'Planned endpoint', 'Functional boundary', 'Monitoring concern', 'Awake time or fatigue', 'Mapping only',
]);

export function createRehearsal() {
  return {
    phase: 'off', taskIds: [], samples: [], notes: [], attempt: 0,
    heard: false, feedback: '', reference: null, observation: null, compared: false, speechChecked: false, reason: '', expired: false,
  };
}

export function sampleTrial(flow, sim) {
  const taskId = flow.taskIds[flow.samples.length];
  const trial = createTrialPrompt(taskId, flow.attempt, {
    targetQuadrant: sim.scenario.visual_field_target_quadrant,
    caseSeed: sim.seed,
  });
  // An independent, scripted familiar item. Keep the right-parietal vignette's
  // history separate from this one performance on a single item.
  const observed = generatePatientResponse({ taskId, trial, rng: () => 0.5 });
  const spoken = {
    finger_tapping: '', line_bisection: 'Right here.', pptt_semantic: '',
    double_task: trial.expectedResponse,
  };
  return {
    trial, taskId, attempts: flow.attempt + 1,
    observation: flow.phase === 'response' && flow.heard ? {
      lineBisectionOffsetPct: observed.neglectOffsetPct,
      pointedChoice: trial.correctChoice,
    } : null,
    response: !flow.heard ? '“I missed that. Can you say it again?”'
      : taskId === 'double_task' ? `Steady arm movement. “${spoken.double_task}.”` : observed.blindDisplayText,
    speech: flow.heard ? (spoken[taskId] ?? observed.speechText) : 'I missed that. Can you say it again?',
    quadrant: trial.quadrantKey,
  };
}

export function readback(sim) {
  return {
    timeSec: sim.elapsedSec, mepPct: Math.round(sim.monitoring.mepAmplitudePct),
    mepStatus: sim.monitoring.mepStatus, speech: sim.monitoring.continuousSpeechStatus,
    ecog: sim.simState, calls: sim.classifications.length, tags: sim.tags.length,
    eor: sim.eorPercent, taskId: sim.activeTaskId,
    lastCall: sim.lastStimulation?.classifiedDeficit || null,
  };
}

// Match handleClassifyResponse. An AD-contaminated trial must never block closure.
export function needsCall(sim) {
  const last = sim.lastStimulation;
  return Boolean(last && !last.classified && !isExcludedTrial(last));
}

export function teamCall(sim) {
  const activeAd = sim.complications.activeAdStartedAtSec != null && sim.simState === 'RESPONSE_WINDOW';
  const urgent = {
    AFTERDISCHARGE: ['IOM', 'Afterdischarges on the strip. Check ECoG.', 'ecogBox'],
    SEIZURE: ['IOM', 'Ictal activity on the strip. The team is waiting for your response.', 'ecogBox'],
    RECOVERY: ['Anaesthesia', 'Recovery in progress. Watch the strip and listen for the patient.', 'ecogBox'],
    STIMULATING: ['Neuropsychology', 'Stimulus on. Listen for a change in the response.', 'patientPanel'],
  }[activeAd ? 'AFTERDISCHARGE' : sim.simState];
  if (urgent) return { role: urgent[0], message: urgent[1], target: urgent[2], urgent: true };
  if (sim.hemostasis.active) {
    return { role: 'Assistant', message: 'Active bleeding in the field. Review the operative alert.', target: 'hemostasisBanner', urgent: true };
  }
  const { mepPct, mepStatus, speech, calls } = readback(sim);
  if (mepStatus !== 'stable' || sim.monitoring.ischemiaAlarm) {
    return { role: 'IOM', message: `Motor response at ${mepPct}% of reference. Speech is ${speech}. Can you read that back?`, target: 'mepBox' };
  }
  if (sim.calibration.postAdStepDownPending) {
    return { role: 'IOM', message: 'The discharge has cleared. Review the current setting.', target: 'adStepDownBanner' };
  }
  if (needsCall(sim)) {
    return { role: 'Neuropsychology', message: 'What did you observe during that train? Record your call.', target: 'deficitClassifier' };
  }
  if (speech !== 'fluent') {
    return { role: 'Neuropsychology', message: `Continuous speech is ${speech}. Compare with the awake baseline.`, target: 'patientPanel' };
  }
  if (sim.stage === 'SUBCORTICAL_RESECTION') {
    return { role: 'Assistant', message: `${sim.eorPercent}% removed. Which function are we checking at this margin?`, target: 'activeTaskSelect' };
  }
  if (calls) {
    return { role: 'Surgeon', message: `${calls} classified · ${sim.tags.length} tagged. Repeat the site, mark it or review the map.`, target: 'tagsHint' };
  }
  return { role: 'Neuropsychology', message: `${getDulipTaskById(sim.activeTaskId)?.shortName} ready. Tell me when the stimulus starts.`, target: 'patientPanel' };
}

export function rehearsalTransition(flow, event, sim) {
  const { phase } = flow;
  const { type, value } = event;
  const next = (phase, changes) => ({ ...flow, phase, feedback: '', ...changes });
  const review = ['check', 'handoff', 'signout'].includes(phase);
  if (type === 'RESET') return createRehearsal();
  if (type === 'EXPIRED' && phase !== 'off' && sim.stage === 'DEBRIEF') {
    return next('debrief', { expired: true, reason: '' });
  }
  if (type === 'BACK') {
    if (review) return next('field', { compared: false, speechChecked: false, observation: null, reason: '' });
    if (sim.stage === 'PREOP_BATTERY') return createRehearsal();
  }
  switch (phase) {
    case 'off':
      if (type === 'START' && sim.stage === 'PREOP_BATTERY' && value?.length && value.every(getDulipTaskById)) {
        return next('timeout', { taskIds: [...value] });
      }
      break;
    case 'timeout':
      if (type === 'SIDE') return value === sim.scenario.hemisphere
        ? next('awake') : next(phase, { feedback: 'The side does not match the booked case. Review the imaging and repeat the time-out.' });
      break;
    case 'awake':
      if (type === 'CHECK_IN') return next('contact', { heard: true });
      if (type === 'PRESENT') return next('waiting');
      break;
    case 'contact':
      if (type === 'PRESENT') return next('waiting');
      break;
    case 'waiting':
      if (type === 'ANSWER') return next('response');
      break;
    case 'response':
      if (type === 'CHECK_IN' || type === 'REPEAT') {
        return next(type === 'CHECK_IN' ? 'contact' : 'waiting', { heard: flow.heard || type === 'CHECK_IN', attempt: flow.attempt + 1 });
      }
      if (type === 'ACCEPT') {
        if (!flow.heard) return next(phase, { feedback: 'The patient missed the cue. Check communication and repeat the task.' });
        const { taskId, attempts, response, quadrant } = sampleTrial(flow, sim);
        const samples = [...flow.samples, { taskId, attempts, response, quadrant }];
        return samples.length === flow.taskIds.length
          ? next('reference', { samples, reference: readback(sim).mepPct })
          : next('waiting', { samples, attempt: 0 });
      }
      break;
    case 'reference':
      if (type === 'FIELD' && sim.stage === 'CORTICAL_MAPPING') return next('field');
      break;
    case 'field':
      if (type === 'REVIEW' && ['check', 'handoff', 'signout'].includes(value) && !teamCall(sim).urgent) {
        if (value === 'handoff' && (sim.stage !== 'CORTICAL_MAPPING' || gradedMappingBlock(sim))) break;
        if (value === 'signout' && needsCall(sim)) break;
        return next(value, { compared: false, speechChecked: false, reason: '', observation: readback(sim) });
      }
      break;
    case 'check':
    case 'handoff':
    case 'signout': {
      const summary = flow.observation;
      if (type === 'COMPARE' && !flow.compared) {
        const actual = summary.mepPct === flow.reference ? 'same' : summary.mepPct < flow.reference ? 'lower' : 'higher';
        const compared = value === actual;
        return next(phase, { compared, feedback: compared ? '' : 'Compare the current amplitude with the recorded reference and read it back again.' });
      }
      if (!flow.compared) break;
      if (type === 'SPEECH' && !flow.speechChecked) {
        const speechChecked = value === (summary.speech === 'fluent' ? 'unchanged' : 'changed');
        return next(phase, { speechChecked, feedback: speechChecked ? '' : 'Listen again. Compare the pauses and fluency of the patient’s speech with the awake baseline.' });
      }
      if (!flow.speechChecked) break;
      if (type === 'REASON' && phase === 'signout') {
        const valid = STOP_REASONS.includes(value) && !(value === 'Mapping only' && sim.resectedVoxelIds.length);
        return next(phase, { reason: valid ? value : '' });
      }
      const close = type === 'CLOSED' && phase === 'signout' && flow.reason && sim.stage === 'DEBRIEF';
      const handoff = type === 'FIELD' && phase === 'handoff' && sim.stage === 'SUBCORTICAL_RESECTION';
      if (close || handoff || (type === 'FIELD' && phase === 'check')) {
        return next(close ? 'debrief' : 'field', {
          notes: [...flow.notes, { ...summary, phase, reason: flow.reason }],
          compared: false, speechChecked: false, observation: null,
        });
      }
      break;
    }
  }
  return flow;
}
