// FSM handlers for sterile tags on the mapped cortex. Zero DOM deps.

import { UNCHANGED_TASK_LABEL } from './sim_dulip.js';
import { isExcludedTrial } from './sim_dulip_responses.js';
import { normalizePoint3 } from './sim_spatial.js';
import { excludedTrialMessage } from './sim_anesthesia.js';
import { DEFICIT_TYPES } from './sim_neurophys.js';
import { isCorrectCall } from './sim_baseline.js';
import { dist3, appendTimeline, upsertClassification, reject } from './sim_fsm_state.js';

export function handlePlaceTag(state, action) {
  if (state.stage === 'PREOP_BATTERY' || state.stage === 'DEBRIEF') {
    const message = state.stage === 'DEBRIEF'
      ? 'Case closed in Debrief — start a new case or retry to map.'
      : 'Complete Pre-Op Battery before placing sterile tags.';
    return reject(state, 'TAG_REJECTED', 'not_in_active_surgical_stage', { stage: state.stage, message });
  }
  if (state.simState === 'AFTERDISCHARGE' || isExcludedTrial(state.lastStimulation)) {
    return reject(state, 'TAG_BLOCKED_AD', 'invalid_during_afterdischarge', {
      message: excludedTrialMessage(state.lastStimulation, 'logged as a sterile tag'),
    });
  }
  let point3;
  try {
    point3 = normalizePoint3(action.point3);
  } catch {
    return reject(state, 'TAG_REJECTED', 'invalid_point3');
  }
  const label = typeof action.label === 'string' && action.label.trim().length > 0
    ? action.label.trim()
    : `Site ${state.nextTagNumber}`;

  let nearestSite = null;
  let nearestDist = 6.5;
  for (const site of Object.values(state.siteTrials)) {
    if (!site?.center) continue;
    const d = dist3(site.center, point3);
    if (d <= nearestDist) {
      nearestDist = d;
      nearestSite = site;
    }
  }

  const number = state.nextTagNumber;
  const classifiedDeficit =
    typeof action.classifiedDeficit === 'string' && DEFICIT_TYPES.includes(action.classifiedDeficit)
      ? action.classifiedDeficit
      : null;
  const unchanged = classifiedDeficit === 'normal' || label === UNCHANGED_TASK_LABEL;
  const trial = state.stimHistory.at(-1);
  const sameSite = trial?.point3 && dist3(trial.point3, point3) <= 6.5;
  const tag = {
    id: `tag_${number}`,
    number,
    point3,
    label,
    tractId: unchanged ? null : action.tractId ?? nearestSite?.tractId ?? null,
    confirmed: !unchanged && (action.confirmed !== undefined ? Boolean(action.confirmed) : Boolean(nearestSite?.confirmed)),
    ...(unchanged ? { observationOnly:true, taskId:sameSite ? trial.activeTaskId : null,
      stimIndex:sameSite ? state.stimHistory.length - 1 : null } : {}),
    classifiedDeficit,
    stage: state.stage,
    timeSec: state.elapsedSec,
  };

  let nextClassifications = state.classifications ?? [];
  let nextLastStimulation = state.lastStimulation;
  if (classifiedDeficit && state.stimHistory.length > 0) {
    const stimIndex = state.stimHistory.length - 1;
    const target = state.stimHistory[stimIndex];
    const trueDeficit = target.trueDeficit ?? (target.deficitTriggered ? (target.deficitType ?? 'speech_arrest') : 'normal');
    const record = {
      id: `cls_${stimIndex + 1}`,
      stimIndex,
      timeSec: target.timeSec,
      trueDeficit,
      classifiedDeficit,
      correct: isCorrectCall(target, classifiedDeficit, trueDeficit),
      tractId: target.hitTractId ?? null,
      wasFalseNegative: Boolean(target.falseNegative),
    };
    nextClassifications = upsertClassification(nextClassifications, record);
    if (nextLastStimulation && nextLastStimulation.stimIndex === stimIndex) {
      nextLastStimulation = { ...nextLastStimulation, classified: true, classifiedDeficit };
    }
  }

  const nextTimeline = appendTimeline(state.timeline, {
    timeSec: state.elapsedSec,
    stage: state.stage,
    simState: state.simState,
    action: 'PLACE_TAG',
    summary: `Placed sterile tag #${number}: "${label}"${tag.confirmed ? ' (confirmed)' : ''}.`,
    detail: {
      ...tag,
      tool: 'tag',
      brainShiftMm: state.brainShift?.magnitudeMm ?? 0,
      mepPct: state.monitoring?.mepAmplitudePct ?? 100,
    },
  });

  const nextState = {
    ...state,
    tags: [...state.tags, tag],
    nextTagNumber: number + 1,
    classifications: nextClassifications,
    lastStimulation: nextLastStimulation,
    timeline: nextTimeline,
    lastError: null,
  };
  return {
    state: nextState,
    event: { type: 'TAG_PLACED', ok: true, tag },
  };
}

export function handleRemoveTag(state, action) {
  const tagId = action.tagId;
  const existing = state.tags.find((t) => t.id === tagId);
  if (!existing) {
    return reject(state, 'TAG_REMOVE_REJECTED', 'tag_not_found', { tagId });
  }
  const nextTags = state.tags.filter((t) => t.id !== tagId);
  const nextTimeline = appendTimeline(state.timeline, {
    timeSec: state.elapsedSec,
    stage: state.stage,
    simState: state.simState,
    action: 'REMOVE_TAG',
    summary: `Removed sterile tag #${existing.number}: "${existing.label}".`,
    detail: {
      tagId,
      point3: existing.point3,
      tool: 'tag',
      brainShiftMm: state.brainShift?.magnitudeMm ?? 0,
      mepPct: state.monitoring?.mepAmplitudePct ?? 100,
    },
  });
  const nextState = { ...state, tags: nextTags, timeline: nextTimeline, lastError: null };
  return {
    state: nextState,
    event: { type: 'TAG_REMOVED', ok: true, tagId, removed: existing },
  };
}
