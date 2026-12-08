// FSM handlers for battery selection, clinical stage transitions, tool/stimulator
// configuration, sterile tag placement, voxel resection, X-ray gates, and closure.

import { checkResectionBleed } from './sim_hemostasis.js';
import { normalizeHfIsiMs } from './sim_neurophys_core.js';
import { getPerforatorIschemia } from './sim_neurophys_resect.js';
import { normalizePoint3 } from './sim_spatial.js';
import {
  computeEffectiveBatteryCost,
  evaluateResectionStep,
  computeDebriefScore,
} from './sim_neurophys.js';
import {
  CLINICAL_STAGES,
  TOOLS,
  STIM_MODES,
  STIM_POLARITIES,
  SIM_MODES,
  clamp,
  snapAmplitudeMa,
  appendTimeline,
  reject,
  createInitialState,
  autoCloseIfExpired,
} from './sim_fsm_state.js';

const RESECT_OR_TIME_SEC = 20;
const DEBRIEF_CLOSED_MSG = 'Case closed in Debrief — start a new case or retry to map.';

export function handleSelectBattery(state, action) {
  if (state.stage !== 'PREOP_BATTERY') {
    return reject(state, 'BATTERY_REJECTED', 'not_in_preop_battery', {
      stage: state.stage,
      message: state.stage === 'DEBRIEF' ? DEBRIEF_CLOSED_MSG : 'Battery already locked for this case.',
    });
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
  const { rawCostSec, mergeSavingsSec, effectiveCostSec } = computeEffectiveBatteryCost(taskIds, costs);
  const totalCostSec = effectiveCostSec;
  const budgetBypassed = state.mode === 'practice';

  if (!budgetBypassed && effectiveCostSec > budgetSec) {
    return reject(state, 'BATTERY_REJECTED', 'budget_exceeded', {
      taskIds,
      totalCostSec,
      rawCostSec,
      mergeSavingsSec,
      budgetSec,
    });
  }

  const synergyText = mergeSavingsSec > 0 ? `, −${mergeSavingsSec}s Double-Task merge` : '';
  const nextTimeline = appendTimeline(state.timeline, {
    timeSec: state.elapsedSec,
    stage: 'CORTICAL_MAPPING',
    simState: state.simState,
    action: 'SELECT_BATTERY',
    summary: budgetBypassed
      ? `Selected practice battery (${taskIds.length} tasks, ${totalCostSec}s${synergyText} — budget unlocked).`
      : `Selected intraoperative battery (${taskIds.length} tasks, ${totalCostSec}s / ${budgetSec}s budget${synergyText}).`,
    detail: {
      taskIds,
      totalCostSec,
      rawCostSec,
      mergeSavingsSec,
      budgetSec,
      budgetBypassed,
      brainShiftMm: state.brainShift?.magnitudeMm ?? 0,
      mepPct: state.monitoring?.mepAmplitudePct ?? 100,
    },
  });

  const nextState = {
    ...state,
    stage: 'CORTICAL_MAPPING',
    stimulator: {
      amplitudeMa: 1.5,
      pulseWidthUs: 1000,
      mode: 'penfield_60hz',
      polarity: 'biphasic',
      isiMs: null,
    },
    selectedTaskIds: taskIds,
    activeTaskId: taskIds[0],
    batteryTaskCosts: costs,
    timeline: nextTimeline,
    lastError: null,
  };
  return {
    state: nextState,
    event: {
      type: 'BATTERY_SELECTED',
      ok: true,
      taskIds,
      totalCostSec,
      rawCostSec,
      mergeSavingsSec,
      budgetSec,
      budgetBypassed,
    },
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
  if (state.mode === 'graded' && state.stage === 'CORTICAL_MAPPING' && target === 'SUBCORTICAL_RESECTION') {
    const confirmedSites = Object.values(state.siteTrials ?? {}).filter((s) => s.confirmed).length;
    const mapped = confirmedSites > 0 || (state.tags?.length ?? 0) > 0;
    if (!state.calibration?.calibrated || !mapped) {
      return reject(state, 'STAGE_REJECTED', 'mapping_incomplete_in_graded', {
        calibrated: Boolean(state.calibration?.calibrated),
        confirmedSites,
        tagsPlaced: (state.tags ?? []).length,
      });
    }
  }

  const enteringDebrief = target === 'DEBRIEF';
  const enteringCortical = state.stage === 'PREOP_BATTERY' && target === 'CORTICAL_MAPPING';
  const enteringSubcortical = target === 'SUBCORTICAL_RESECTION';
  let nextStimulator = state.stimulator;
  if (enteringCortical) {
    nextStimulator = {
      amplitudeMa: 1.5,
      pulseWidthUs: 1000,
      mode: 'penfield_60hz',
      polarity: 'biphasic',
      isiMs: null,
    };
  } else if (enteringSubcortical && state.stimulator.mode === 'taniguchi_hf') {
    nextStimulator = { ...state.stimulator, polarity: 'cathodal' };
  }
  const baseNext = {
    ...state,
    stage: target,
    stimulator: nextStimulator,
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
  // Switching Practice -> Graded mid-case resets cleanly to PREOP_BATTERY with a fresh seed
  if (state.mode === 'practice' && nextMode === 'graded' && state.stage !== 'PREOP_BATTERY') {
    const fresh = createInitialState(state.scenario, {
      mode: 'graded',
      batteryTaskCosts: state.batteryTaskCosts,
    });
    return {
      state: fresh,
      event: {
        type: 'MODE_SWITCH_RESET',
        ok: true,
        mode: 'graded',
        reason: 'practice_to_graded_reset',
        xrayVisible: false,
        selectedTaskIds: fresh.selectedTaskIds,
      },
    };
  }
  const lockXray = nextMode === 'graded' && state.stage !== 'DEBRIEF';
  let selectedTaskIds = state.selectedTaskIds;
  let activeTaskId = state.activeTaskId;
  if (nextMode === 'practice' && state.stage === 'PREOP_BATTERY' && selectedTaskIds.length === 0) {
    const opt = state.scenario?.optimal_loadout;
    const rec = state.scenario?.recommended_tasks;
    const fallback = Array.isArray(opt) && opt.length > 0
      ? opt
      : Array.isArray(rec) && rec.length > 0
        ? rec
        : Object.keys(state.batteryTaskCosts ?? {});
    selectedTaskIds = [...new Set(fallback)];
    if (!activeTaskId && selectedTaskIds.length > 0) {
      activeTaskId = selectedTaskIds[0];
    }
  }
  const nextState = {
    ...state,
    mode: nextMode,
    selectedTaskIds,
    activeTaskId,
    xrayVisible: lockXray ? false : state.xrayVisible,
    lastError: null,
  };
  return {
    state: nextState,
    event: {
      type: 'MODE_CHANGED',
      ok: true,
      mode: nextMode,
      xrayVisible: nextState.xrayVisible,
      selectedTaskIds: nextState.selectedTaskIds,
    },
  };
}

export function handleSetTool(state, action) {
  const tool = action.tool;
  if (!TOOLS.includes(tool)) {
    return reject(state, 'TOOL_REJECTED', 'invalid_tool', { tool });
  }
  if (tool === 'cautery' && state.stage !== 'SUBCORTICAL_RESECTION') {
    return reject(state, 'TOOL_REJECTED', 'cautery_requires_stage_3');
  }
  let stimulator = state.stimulator;
  if (tool === 'monopolar' && stimulator.mode !== 'taniguchi_hf') {
    stimulator = {
      amplitudeMa: snapAmplitudeMa(stimulator.amplitudeMa, 'taniguchi_hf'),
      pulseWidthUs: 500,
      mode: 'taniguchi_hf',
      polarity: state.stage === 'SUBCORTICAL_RESECTION' ? 'cathodal' : 'anodal',
      isiMs: 4,
    };
  } else if (tool === 'bipolar' && stimulator.mode !== 'penfield_60hz') {
    stimulator = {
      amplitudeMa: snapAmplitudeMa(stimulator.amplitudeMa, 'penfield_60hz'),
      pulseWidthUs: 1000,
      mode: 'penfield_60hz',
      polarity: 'biphasic',
      isiMs: null,
    };
  }
  const nextState = { ...state, tool, stimulator, lastError: null };
  return {
    state: nextState,
    event: { type: 'TOOL_CHANGED', ok: true, tool, stimulator },
  };
}

export function handleSetStimulator(state, action) {
  const nextMode = action.mode !== undefined ? action.mode : state.stimulator.mode;
  if (!STIM_MODES.includes(nextMode)) {
    return reject(state, 'STIMULATOR_REJECTED', 'invalid_stim_mode', { mode: nextMode });
  }
  const modeChanged = nextMode !== state.stimulator.mode;
  const nextAmp = snapAmplitudeMa(
    action.amplitudeMa !== undefined ? action.amplitudeMa : state.stimulator.amplitudeMa,
    nextMode
  );
  const defaultPw = nextMode === 'taniguchi_hf' ? 500 : 1000;
  const nextPw = action.pulseWidthUs !== undefined
    ? Math.round(clamp(Number(action.pulseWidthUs) || defaultPw, 100, 2000))
    : modeChanged
      ? defaultPw
      : state.stimulator.pulseWidthUs;
  const defaultPolarity = nextMode === 'taniguchi_hf'
    ? (state.stage === 'SUBCORTICAL_RESECTION' ? 'cathodal' : 'anodal')
    : 'biphasic';
  const nextPolarity = action.polarity !== undefined
    ? action.polarity
    : modeChanged
      ? defaultPolarity
      : (state.stimulator.polarity ?? defaultPolarity);
  if (!STIM_POLARITIES.includes(nextPolarity)) {
    return reject(state, 'STIMULATOR_REJECTED', 'invalid_polarity', { polarity: nextPolarity });
  }
  const nextIsiMs = nextMode === 'taniguchi_hf'
    ? normalizeHfIsiMs(action.isiMs ?? (modeChanged ? 4 : state.stimulator.isiMs))
    : null;

  const stimulator = {
    amplitudeMa: nextAmp,
    pulseWidthUs: nextPw,
    mode: nextMode,
    polarity: nextPolarity,
    isiMs: nextIsiMs,
  };
  let nextTool = state.tool;
  if (action.mode !== undefined) {
    nextTool = nextMode === 'taniguchi_hf' ? 'monopolar' : 'bipolar';
  }
  let nextCalibration = state.calibration;
  if (state.calibration?.postAdStepDownPending && nextAmp <= state.stimulator.amplitudeMa - 0.5) {
    nextCalibration = { ...state.calibration, postAdStepDownPending: false };
  }
  const nextState = { ...state, tool: nextTool, stimulator, calibration: nextCalibration, lastError: null };
  return {
    state: nextState,
    event: { type: 'STIMULATOR_UPDATED', ok: true, tool: nextTool, stimulator },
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

export function handlePerfusionIntervention(state, action) {
  const ischemia = getPerforatorIschemia(state);
  if (state.stage !== 'SUBCORTICAL_RESECTION' || !ischemia.active) {
    return reject(state, 'PERFUSION_INTERVENTION_REJECTED', 'no_active_ischemia');
  }
  const raiseMap = action.type === 'RAISE_MAP';
  if (ischemia.resectionPaused && (!raiseMap || ischemia.mapBoostActive)) {
    return reject(state, 'PERFUSION_INTERVENTION_REJECTED', 'resection_already_paused');
  }
  const perfusion = {
    ...ischemia,
    resectionPaused: true,
    mapBoostActive: raiseMap || ischemia.mapBoostActive,
    mapMmHg: raiseMap ? 95 : ischemia.mapMmHg,
  };
  const summary = raiseMap
    ? `MAP ${ischemia.mapMmHg} → ${perfusion.mapMmHg} mmHg. Resection paused for dMEP recovery.`
    : 'Resection paused for dMEP recovery.';
  const timeline = appendTimeline(state.timeline, {
    timeSec: state.elapsedSec,
    stage: state.stage,
    simState: state.simState,
    action: action.type,
    summary,
    detail: { mapMmHg: perfusion.mapMmHg, mepPct: state.monitoring.mepAmplitudePct },
  });
  return {
    state: { ...state, perforatorIschemia: perfusion, timeline, lastError: null },
    event: { type: 'PERFUSION_INTERVENTION', ok: true, message: summary },
  };
}

export function handleResectVoxels(state, action, spatialIndex) {
  if (state.stage !== 'SUBCORTICAL_RESECTION') {
    const msg = state.stage === 'CORTICAL_MAPPING'
      ? 'Advance to Subcortical Resection (Stage 3) before aspirating tumor voxels.'
      : state.stage === 'DEBRIEF'
        ? DEBRIEF_CLOSED_MSG
        : 'Complete Pre-Op Battery and Cortical Mapping before subcortical resection.';
    return reject(state, 'RESECTION_REJECTED', 'not_in_subcortical_resection', {
      stage: state.stage,
      message: msg,
    });
  }
  if (state.hemostasis?.active) {
    return reject(state, 'RESECTION_REJECTED', 'active_surgical_bleed');
  }
  if (state.perforatorIschemia?.resectionPaused) {
    return reject(state, 'RESECTION_REJECTED', 'resection_paused_for_perfusion', {
      message: 'Resection paused while dMEP recovers.',
    });
  }
  if (state.simState !== 'IDLE' && state.simState !== 'RESPONSE_WINDOW') {
    const reason = state.simState === 'SEIZURE'
      ? 'blocked_during_seizure'
      : state.simState === 'AFTERDISCHARGE'
        ? 'blocked_during_afterdischarge'
        : 'blocked_during_active_state';
    const msg = state.simState === 'AFTERDISCHARGE'
      ? "Resection blocked during active ECoG afterdischarges — apply Cold Ringer's Irrigation first."
      : state.simState === 'SEIZURE'
        ? 'Resection blocked during active focal seizure.'
        : 'Wait until stimulation or recovery completes before resecting.';
    return reject(state, 'RESECTION_REJECTED', reason, { simState: state.simState, message: msg });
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

  if (step.noTumorHit) {
    return {
      state: { ...state, lastError: null },
      event: {
        type: 'VOXELS_RESECTED',
        ok: true,
        noTumorHit: true,
        message: step.message,
        removedIds: [],
        removedCount: 0,
        eorPercent: state.eorPercent,
        brainShift: state.brainShift,
        monitoring: state.monitoring,
        tractExposures: [],
        criticalBreaches: [],
        taskAppropriate: true,
      },
    };
  }

  const nextElapsedSec = Number((state.elapsedSec + RESECT_OR_TIME_SEC).toFixed(2));
  const nextAwakeRemaining = Math.max(0, Number((state.awakeTimeRemainingSec - RESECT_OR_TIME_SEC).toFixed(2)));
  const fatigueRate = Number(state.scenario?.patient_profile?.fatigueRate ?? 0.015);
  const nextFatigue = Number(clamp(state.fatigue + RESECT_OR_TIME_SEC * fatigueRate, 0, 100).toFixed(2));

  const hemostasis = checkResectionBleed(state, step);
  const bleedStarted = hemostasis !== state.hemostasis;
  const nextResectionHistory = [
    ...state.resectionHistory,
    {
      timeSec: nextElapsedSec,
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

  const breachNote = step.criticalBreaches.length > 0
    ? ` — WARNING: >20% transection of ${step.criticalBreaches.map((b) => b.label).join(', ')}`
    : '';
  const nextTimeline = appendTimeline(state.timeline, {
    timeSec: nextElapsedSec,
    stage: state.stage,
    simState: state.simState,
    action: 'RESECT_VOXELS',
    summary: `Aspirated ${step.removedCount} tumor voxel${step.removedCount === 1 ? '' : 's'} (EoR ${step.eorPercent}%, dMEP ${step.nextMonitoring.mepAmplitudePct}%)${breachNote}.${bleedStarted ? ` Active ${hemostasis.kind} bleed.` : ''}`,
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

  const built = {
    ...state,
    elapsedSec: nextElapsedSec,
    awakeTimeRemainingSec: nextAwakeRemaining,
    fatigue: nextFatigue,
    resectedVoxelIds: step.nextResectedVoxelIds,
    hemostasis,
    eorPercent: step.eorPercent,
    brainShift: step.nextBrainShift,
    monitoring: step.nextMonitoring,
    perforatorIschemia: step.nextIschemia,
    tractDamage: step.nextTractDamage,
    resectionHistory: nextResectionHistory,
    timeline: nextTimeline,
    lastError: null,
  };
  const exp = autoCloseIfExpired(built, 'RESECT_VOXELS');

  return {
    state: exp.state,
    event: {
      type: exp.expired ? 'AWAKE_WINDOW_EXPIRED' : 'VOXELS_RESECTED',
      ok: true,
      noTumorHit: false,
      removedIds: step.removedIds,
      removedCount: step.removedCount,
      eorPercent: step.eorPercent,
      brainShift: step.nextBrainShift,
      monitoring: step.nextMonitoring,
      tractExposures: step.tractExposures,
      criticalBreaches: step.criticalBreaches,
      taskAppropriate: step.taskAppropriate,
      awakeWindowExpired: exp.expired,
      debrief: exp.debrief,
    },
  };
}
