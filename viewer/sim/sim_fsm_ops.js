// FSM handlers for battery selection, clinical stage transitions, tool/stimulator
// configuration, sterile tag placement, voxel resection, X-ray gates, and closure.

import { normalizePoint3 } from './sim_spatial.js';
import {
  DEFICIT_TYPES,
  evaluateResectionStep,
  computeDebriefScore,
} from './sim_neurophys.js';
import {
  CLINICAL_STAGES,
  TOOLS,
  STIM_MODES,
  SIM_MODES,
  clamp,
  snapAmplitudeMa,
  dist3,
  appendTimeline,
  upsertClassification,
  reject,
} from './sim_fsm_state.js';

export function handleSelectBattery(state, action) {
  if (state.stage !== 'PREOP_BATTERY') {
    return reject(state, 'BATTERY_REJECTED', 'not_in_preop_battery', { stage: state.stage });
  }
  const rawIds = Array.isArray(action.taskIds) ? action.taskIds : [];
  const taskIds = [...new Set(rawIds.filter((id) => typeof id === 'string' && id.length > 0))];
  if (taskIds.length === 0) {
    return reject(state, 'BATTERY_REJECTED', 'empty_battery');
  }
  const costs = action.taskCosts && typeof action.taskCosts === 'object'
    ? { ...state.batteryTaskCosts, ...action.taskCosts }
    : state.batteryTaskCosts;
  const budgetSec = Number(action.budgetSec) > 0 ? Number(action.budgetSec) : state.batteryBudgetSec;
  const totalCostSec = taskIds.reduce((sum, id) => sum + (Number(costs[id]) || 180), 0);

  if (totalCostSec > budgetSec) {
    return reject(state, 'BATTERY_REJECTED', 'budget_exceeded', {
      taskIds,
      totalCostSec,
      budgetSec,
    });
  }

  const nextTimeline = appendTimeline(state.timeline, {
    timeSec: state.elapsedSec,
    stage: 'CORTICAL_MAPPING',
    simState: state.simState,
    action: 'SELECT_BATTERY',
    summary: `Selected pre-op battery (${taskIds.length} tasks, ${totalCostSec}s / ${budgetSec}s budget).`,
    detail: {
      taskIds,
      totalCostSec,
      budgetSec,
      brainShiftMm: state.brainShift?.magnitudeMm ?? 0,
      mepPct: state.monitoring?.mepAmplitudePct ?? 100,
    },
  });

  const nextState = {
    ...state,
    stage: 'CORTICAL_MAPPING',
    stimulator: { ...state.stimulator, amplitudeMa: 1.5, mode: 'penfield_60hz' },
    selectedTaskIds: taskIds,
    activeTaskId: taskIds[0],
    batteryTaskCosts: costs,
    timeline: nextTimeline,
    lastError: null,
  };
  return {
    state: nextState,
    event: { type: 'BATTERY_SELECTED', ok: true, taskIds, totalCostSec, budgetSec },
  };
}

export function handleAdvanceStage(state, action) {
  const target = action.stage;
  if (!CLINICAL_STAGES.includes(target)) {
    return reject(state, 'STAGE_REJECTED', 'invalid_stage', { stage: target });
  }
  const curIdx = CLINICAL_STAGES.indexOf(state.stage);
  const nextIdx = CLINICAL_STAGES.indexOf(target);
  if (state.stage === 'DEBRIEF' && target !== 'DEBRIEF') {
    return reject(state, 'STAGE_REJECTED', 'case_already_closed', { from: state.stage, to: target });
  }
  if (state.mode === 'graded' && nextIdx < curIdx) {
    return reject(state, 'STAGE_REJECTED', 'backward_stage_blocked_in_graded', { from: state.stage, to: target });
  }
  if (state.stage === 'PREOP_BATTERY' && target !== 'PREOP_BATTERY' && state.selectedTaskIds.length === 0) {
    if (state.mode === 'graded' && target !== 'DEBRIEF') {
      return reject(state, 'STAGE_REJECTED', 'battery_not_selected');
    }
  }

  const enteringDebrief = target === 'DEBRIEF';
  const enteringCortical = state.stage === 'PREOP_BATTERY' && target === 'CORTICAL_MAPPING';
  const baseNext = {
    ...state,
    stage: target,
    stimulator: enteringCortical
      ? { ...state.stimulator, amplitudeMa: 1.5, mode: 'penfield_60hz' }
      : state.stimulator,
    simState: enteringDebrief ? 'IDLE' : state.simState,
    pendingStimulation: enteringDebrief ? null : state.pendingStimulation,
    xrayVisible: enteringDebrief ? true : state.xrayVisible,
    ecog: enteringDebrief
      ? { state: 'IDLE', afterdischargeActive: false, irritability: state.corticalIrritability }
      : state.ecog,
    lastError: null,
  };
  const debrief = enteringDebrief ? computeDebriefScore(baseNext) : state.debrief;
  const nextTimeline = appendTimeline(state.timeline, {
    timeSec: state.elapsedSec,
    stage: target,
    simState: baseNext.simState,
    action: 'ADVANCE_STAGE',
    summary: `Advanced clinical stage from ${state.stage} to ${target}.`,
    detail: {
      from: state.stage,
      to: target,
      brainShiftMm: state.brainShift?.magnitudeMm ?? 0,
      mepPct: state.monitoring?.mepAmplitudePct ?? 100,
    },
  });

  const nextState = { ...baseNext, debrief, timeline: nextTimeline };
  return {
    state: nextState,
    event: { type: 'STAGE_ADVANCED', ok: true, from: state.stage, to: target, debrief },
  };
}

export function handleSetMode(state, action) {
  const nextMode = action.mode;
  if (!SIM_MODES.includes(nextMode)) {
    return reject(state, 'MODE_REJECTED', 'invalid_mode', { mode: nextMode });
  }
  const lockXray = nextMode === 'graded' && state.stage !== 'DEBRIEF';
  const nextState = {
    ...state,
    mode: nextMode,
    xrayVisible: lockXray ? false : state.xrayVisible,
    lastError: null,
  };
  return {
    state: nextState,
    event: { type: 'MODE_CHANGED', ok: true, mode: nextMode, xrayVisible: nextState.xrayVisible },
  };
}

export function handleSetTool(state, action) {
  const tool = action.tool;
  if (!TOOLS.includes(tool)) {
    return reject(state, 'TOOL_REJECTED', 'invalid_tool', { tool });
  }
  let stimulator = state.stimulator;
  if (tool === 'monopolar' && stimulator.mode !== 'taniguchi_hf') {
    stimulator = { ...stimulator, mode: 'taniguchi_hf', pulseWidthUs: 500 };
  } else if (tool === 'bipolar' && stimulator.mode !== 'penfield_60hz') {
    stimulator = { ...stimulator, mode: 'penfield_60hz', pulseWidthUs: 1000 };
  }
  const nextState = { ...state, tool, stimulator, lastError: null };
  return {
    state: nextState,
    event: { type: 'TOOL_CHANGED', ok: true, tool, stimulator },
  };
}

export function handleSetStimulator(state, action) {
  const nextAmp = action.amplitudeMa !== undefined
    ? snapAmplitudeMa(action.amplitudeMa)
    : state.stimulator.amplitudeMa;
  const nextPw = action.pulseWidthUs !== undefined
    ? Math.round(clamp(Number(action.pulseWidthUs) || 1000, 100, 2000))
    : state.stimulator.pulseWidthUs;
  const nextMode = action.mode !== undefined ? action.mode : state.stimulator.mode;
  if (!STIM_MODES.includes(nextMode)) {
    return reject(state, 'STIMULATOR_REJECTED', 'invalid_stim_mode', { mode: nextMode });
  }
  const stimulator = {
    amplitudeMa: nextAmp,
    pulseWidthUs: nextPw,
    mode: nextMode,
  };
  const nextState = { ...state, stimulator, lastError: null };
  return {
    state: nextState,
    event: { type: 'STIMULATOR_UPDATED', ok: true, stimulator },
  };
}

export function handleSetActiveTask(state, action) {
  const taskId = action.taskId;
  if (typeof taskId !== 'string' || taskId.length === 0) {
    return reject(state, 'TASK_REJECTED', 'invalid_task_id');
  }
  if (
    state.mode === 'graded' &&
    state.selectedTaskIds.length > 0 &&
    !state.selectedTaskIds.includes(taskId)
  ) {
    return reject(state, 'TASK_REJECTED', 'task_not_in_selected_battery', {
      taskId,
      selectedTaskIds: state.selectedTaskIds,
    });
  }
  const nextState = { ...state, activeTaskId: taskId, lastError: null };
  return {
    state: nextState,
    event: { type: 'TASK_CHANGED', ok: true, taskId },
  };
}

export function handlePlaceTag(state, action) {
  if (state.stage === 'PREOP_BATTERY' || state.stage === 'DEBRIEF') {
    return reject(state, 'TAG_REJECTED', 'not_in_active_surgical_stage', { stage: state.stage });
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
  const tag = {
    id: `tag_${number}`,
    number,
    point3,
    label,
    tractId: action.tractId ?? nearestSite?.tractId ?? null,
    confirmed: action.confirmed !== undefined ? Boolean(action.confirmed) : Boolean(nearestSite?.confirmed),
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
      correct: classifiedDeficit === trueDeficit,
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

export function handleResectVoxels(state, action, spatialIndex) {
  if (state.stage !== 'SUBCORTICAL_RESECTION' && state.stage !== 'CORTICAL_MAPPING') {
    return reject(state, 'RESECTION_REJECTED', 'not_in_active_surgical_stage', { stage: state.stage });
  }
  if (state.simState === 'SEIZURE') {
    return reject(state, 'RESECTION_REJECTED', 'blocked_during_seizure');
  }
  let point3;
  try {
    point3 = normalizePoint3(action.point3);
  } catch {
    return reject(state, 'RESECTION_REJECTED', 'invalid_point3');
  }
  const radiusMm = Number.isFinite(Number(action.radiusMm)) && Number(action.radiusMm) > 0
    ? Number(action.radiusMm)
    : 5;

  const step = evaluateResectionStep(state, point3, radiusMm, spatialIndex);

  const nextResectionHistory = [
    ...state.resectionHistory,
    {
      timeSec: state.elapsedSec,
      point3: step.point3,
      radiusMm: step.radiusMm,
      removedCount: step.removedCount,
      eorPercent: step.eorPercent,
      brainShiftMm: step.nextBrainShift.magnitudeMm,
      mepAmplitudePct: step.nextMonitoring.mepAmplitudePct,
      mepStatus: step.nextMonitoring.mepStatus,
      taskAppropriate: step.taskAppropriate,
      activeTaskId: state.activeTaskId,
      nearbyTractIds: step.nearbyTractIds,
      tractExposures: step.tractExposures,
    },
  ];

  let nextTimeline = state.timeline;
  const mepAlerted = step.nextMonitoring.mepStatus !== 'stable' &&
    step.nextMonitoring.mepStatus !== (state.monitoring?.mepStatus ?? 'stable');
  if (step.removedCount > 0 || step.criticalBreaches.length > 0 || mepAlerted) {
    const breachNote = step.criticalBreaches.length > 0
      ? ` — WARNING: >20% transection of ${step.criticalBreaches.map((b) => b.label).join(', ')}`
      : '';
    nextTimeline = appendTimeline(state.timeline, {
      timeSec: state.elapsedSec,
      stage: state.stage,
      simState: state.simState,
      action: 'RESECT_VOXELS',
      summary: `Aspirated ${step.removedCount} tumor voxel${step.removedCount === 1 ? '' : 's'} (EoR ${step.eorPercent}%, MEP ${step.nextMonitoring.mepAmplitudePct}%)${breachNote}.`,
      detail: {
        point3: step.point3,
        tool: 'aspirator',
        radiusMm: step.radiusMm,
        removedIds: step.removedIds,
        eorPercent: step.eorPercent,
        brainShiftMm: step.nextBrainShift.magnitudeMm,
        mepPct: step.nextMonitoring.mepAmplitudePct,
        mepStatus: step.nextMonitoring.mepStatus,
        criticalBreaches: step.criticalBreaches,
      },
    });
  }

  const nextState = {
    ...state,
    resectedVoxelIds: step.nextResectedVoxelIds,
    eorPercent: step.eorPercent,
    brainShift: step.nextBrainShift,
    monitoring: step.nextMonitoring,
    tractDamage: step.nextTractDamage,
    resectionHistory: nextResectionHistory,
    timeline: nextTimeline,
    lastError: null,
  };

  return {
    state: nextState,
    event: {
      type: 'VOXELS_RESECTED',
      ok: true,
      removedIds: step.removedIds,
      removedCount: step.removedCount,
      eorPercent: step.eorPercent,
      brainShift: step.nextBrainShift,
      monitoring: step.nextMonitoring,
      tractExposures: step.tractExposures,
      criticalBreaches: step.criticalBreaches,
      taskAppropriate: step.taskAppropriate,
    },
  };
}

export function handleToggleXray(state, action) {
  const enabled = Boolean(action.enabled);
  if (enabled && state.mode === 'graded' && state.stage !== 'DEBRIEF') {
    return reject(state, 'XRAY_BLOCKED', 'locked_in_graded_mode', {
      mode: state.mode,
      stage: state.stage,
    });
  }
  const nextState = { ...state, xrayVisible: enabled, lastError: null };
  return {
    state: nextState,
    event: { type: 'XRAY_TOGGLED', ok: true, enabled },
  };
}

export function handleCloseCavity(state) {
  const preClose = {
    ...state,
    stage: 'DEBRIEF',
    simState: 'IDLE',
    pendingStimulation: null,
    responseWindowTimerSec: 0,
    seizureTimerSec: 0,
    recoveryTimerSec: 0,
    xrayVisible: true,
    ecog: {
      state: 'IDLE',
      afterdischargeActive: false,
      irritability: state.corticalIrritability,
    },
    lastError: null,
  };
  const debrief = computeDebriefScore(preClose);
  const nextTimeline = appendTimeline(state.timeline, {
    timeSec: state.elapsedSec,
    stage: 'DEBRIEF',
    simState: 'IDLE',
    action: 'CLOSE_CAVITY',
    summary: `Closed cavity and entered Debrief (Overall ${debrief.overall}/100, Grade ${debrief.grade}, EoR ${debrief.oncoFunctionalBalance.breakdown.eorPercent}%).`,
    detail: {
      overall: debrief.overall,
      grade: debrief.grade,
      eorPercent: debrief.oncoFunctionalBalance.breakdown.eorPercent,
      brainShiftMm: state.brainShift?.magnitudeMm ?? 0,
      mepPct: state.monitoring?.mepAmplitudePct ?? 100,
    },
  });

  const nextState = { ...preClose, debrief, timeline: nextTimeline };
  return {
    state: nextState,
    event: { type: 'CAVITY_CLOSED', ok: true, debrief },
  };
}
