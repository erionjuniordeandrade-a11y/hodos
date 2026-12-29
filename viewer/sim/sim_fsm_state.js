// Closed FSM state lists, deterministic initial state factory, pure state helpers,
// and JSON-serializable residency audit log exporter. Zero DOM dependencies.

import {
  DEFAULT_TASK_TIME_COSTS,
  DEFICIT_TYPES,
  normalizeSeed,
  computeDebriefScore,
} from './sim_neurophys.js';
import { createHemostasis } from './sim_hemostasis.js';
import { createAnesthesia, exportAnesthesia } from './sim_anesthesia.js';
import { STIM_CURRENT_LIMITS_MA } from './sim_neurophys_core.js';

import { BASELINE_PERFORATOR_ISCHEMIA, getPerforatorIschemia } from './sim_neurophys_resect.js';

export { DEFICIT_TYPES };

export const CLINICAL_STAGES = Object.freeze([
  'PREOP_BATTERY',
  'CORTICAL_MAPPING',
  'SUBCORTICAL_RESECTION',
  'DEBRIEF',
]);

export const SIM_STATES = Object.freeze([
  'IDLE',
  'STIMULATING',
  'RESPONSE_WINDOW',
  'AFTERDISCHARGE',
  'SEIZURE',
  'RECOVERY',
]);

export const TOOLS = Object.freeze([
  'bipolar',
  'monopolar',
  'aspirator',
  'tag',
  'cautery',

]);

export const STIM_MODES = Object.freeze([
  'penfield_60hz',
  'taniguchi_hf',
]);

export const STIM_POLARITIES = Object.freeze([
  'biphasic',
  'anodal',
  'cathodal',
]);

export const SIM_MODES = Object.freeze([
  'graded',
  'practice',
]);

// Keep the stage transition, the console and the OR handoff on one rule.
export function gradedMappingBlock(state) {
  if (state.mode !== 'graded' || state.stage !== 'CORTICAL_MAPPING') return null;
  const calibrated = Boolean(state.calibration?.calibrated);
  const confirmedSites = Object.values(state.siteTrials ?? {}).filter(site => site.confirmed).length;
  const tagsPlaced = state.tags?.length ?? 0;
  return calibrated && (confirmedSites || tagsPlaced) ? null : { calibrated, confirmedSites, tagsPlaced };
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function snapAmplitudeMa(raw, mode = 'penfield_60hz') {
  const num = Number(raw);
  const { min, max } = STIM_CURRENT_LIMITS_MA[mode] ?? STIM_CURRENT_LIMITS_MA.penfield_60hz;
  if (!Number.isFinite(num)) return 1.5;
  const clamped = clamp(num, min, max);
  return Math.round(clamped * 2) / 2;
}

export function dist3(a, b) {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function appendTimeline(timeline, entry) {
  return [...timeline, { seq: timeline.length + 1, ...entry }];
}

export function upsertClassification(classifications, entry) {
  const idx = classifications.findIndex((c) => c.stimIndex === entry.stimIndex);
  if (idx === -1) return [...classifications, entry];
  const copy = [...classifications];
  copy[idx] = entry;
  return copy;
}

export function reject(state, type, reason, extra = {}) {
  const event = { type, ok: false, reason, ...extra };
  return {
    state: { ...state, lastError: { type, reason, ...extra } },
    event,
  };
}

export function generateRandomSeed() {
  return ((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0) || 1337;
}

/**
 * If awake window has reached 0 during an active surgical stage, auto-transition to DEBRIEF
 * and compute the final debrief scorecard.
 */
export function autoCloseIfExpired(state, causeAction = 'TICK_TIME') {
  if (
    state.awakeTimeRemainingSec > 0 ||
    (state.stage !== 'CORTICAL_MAPPING' && state.stage !== 'SUBCORTICAL_RESECTION')
  ) {
    return { state, expired: false, debrief: null };
  }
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
    action: 'AWAKE_WINDOW_EXPIRED',
    summary: `Awake surgical window expired (00:00 remaining) — case auto-closed to Debrief (Overall ${debrief.overall}/100, Grade ${debrief.grade}).`,
    detail: {
      causeAction,
      overall: debrief.overall,
      grade: debrief.grade,
      eorPercent: debrief.oncoFunctionalBalance.breakdown.eorPercent,
      brainShiftMm: state.brainShift?.magnitudeMm ?? 0,
      mepPct: state.monitoring?.mepAmplitudePct ?? 100,
    },
  });
  return {
    state: { ...preClose, debrief, timeline: nextTimeline },
    expired: true,
    debrief,
  };
}

function normalizeVoxels(scenario) {
  const rawVoxels = scenario?.tumor_mesh?.voxels ?? [];
  return rawVoxels.map((v, idx) => {
    if (Array.isArray(v)) {
      return {
        id: `v_${idx}`,
        x: Number(v[0]),
        y: Number(v[1]),
        z: Number(v[2]),
        zone: 'core',
      };
    }
    return {
      id: v.id ?? `v_${idx}`,
      x: Number(v.x),
      y: Number(v.y),
      z: Number(v.z),
      zone: v.zone === 'infiltration' ? 'infiltration' : 'core',
    };
  });
}

/**
 * Create the deterministic initial FSM state for a scenario.
 */
export function createInitialState(scenario, options = {}) {
  if (!scenario || typeof scenario !== 'object' || !scenario.id) {
    throw new TypeError('createInitialState requires a scenario object with an id');
  }
  const seed = options.seed !== undefined && options.seed !== null
    ? normalizeSeed(options.seed)
    : generateRandomSeed();
  const mode = SIM_MODES.includes(options.mode) ? options.mode : 'graded';
  const batteryTaskCosts = options.batteryTaskCosts && typeof options.batteryTaskCosts === 'object'
    ? { ...DEFAULT_TASK_TIME_COSTS, ...options.batteryTaskCosts }
    : { ...DEFAULT_TASK_TIME_COSTS };
  let selectedTaskIds = Array.isArray(options.selectedTaskIds)
    ? [...new Set(options.selectedTaskIds)]
    : [];
  if (mode === 'practice' && selectedTaskIds.length === 0) {
    const fallback = Array.isArray(scenario.optimal_loadout) && scenario.optimal_loadout.length > 0
      ? scenario.optimal_loadout
      : Array.isArray(scenario.recommended_tasks) && scenario.recommended_tasks.length > 0
        ? scenario.recommended_tasks
        : Object.keys(batteryTaskCosts);
    selectedTaskIds = [...new Set(fallback)];
  }

  const awakeBudgetSec = Number(scenario.awake_budget_sec) > 0
    ? Number(scenario.awake_budget_sec)
    : 2700;
  const batteryBudgetSec = Number(scenario.battery_budget_sec) > 0
    ? Number(scenario.battery_budget_sec)
    : 360;
  const voxels = normalizeVoxels(scenario);

  return {
    schemaVersion: 1,
    seed,
    rngState: seed,
    mode,
    scenario,
    stage: 'PREOP_BATTERY',
    simState: 'IDLE',
    tool: 'bipolar',
    stimulator: {
      amplitudeMa: 1.5,
      pulseWidthUs: 1000,
      mode: 'penfield_60hz',
      polarity: 'biphasic',
      isiMs: null,
    },
    calibration: {
      calibrated: false,
      workingThresholdMa: null,
      calibrationMethod: null,
      calibratedAtSec: null,
      rampHistory: [],
      skippedRampPenalty: false,
      postAdStepDownPending: false,
      recommendedStepDownMa: null,
    },
    xrayVisible: false,
    awakeBudgetSec,
    awakeTimeRemainingSec: awakeBudgetSec,
    batteryBudgetSec,
    batteryTaskCosts,
    elapsedSec: 0,
    fatigue: 0,
    corticalIrritability: 0,
    selectedTaskIds,
    activeTaskId: selectedTaskIds[0] ?? scenario.optimal_loadout?.[0] ?? scenario.recommended_tasks?.[0] ?? null,
    voxels,
    resectedVoxelIds: [],
    hemostasis: createHemostasis(scenario, voxels),
    eorPercent: 0,
    brainShift: {
      magnitudeMm: 0,
      vectorMm: [0, 0, 0],
    },
    perforatorIschemia: { ...BASELINE_PERFORATOR_ISCHEMIA },
    anesthesia: createAnesthesia(),
    monitoring: {
      modality: 'dMEP_strip',
      mepAmplitudePct: 100,
      mepStatus: 'stable',
      ischemiaAlarm: false,
      continuousSpeechStatus: 'fluent',
      mepHistory: [{ timeSec: 0, pct: 100 }],
    },
    tags: [],
    nextTagNumber: 1,
    siteTrials: {},
    tractDamage: {},
    falseNegatives: [],
    classifications: [],
    stimHistory: [],
    resectionHistory: [],
    complications: {
      afterdischarges: [],
      seizures: [],
      irrigations: [],
      peakIrritability: 0,
      activeAdStartedAtSec: null,
    },
    ecog: {
      state: 'IDLE',
      afterdischargeActive: false,
      irritability: 0,
    },
    pendingStimulation: null,
    lastStimResult: null,
    lastStimulation: null,
    responseWindowTimerSec: 0,
    seizureTimerSec: 0,
    recoveryTimerSec: 0,
    timeline: [],
    debrief: null,
    lastError: null,
  };
}

/**
 * Export a 100% JSON-serializable structured audit log for residency program directors.
 */
export function exportSessionLog(state) {
  const debrief = state.debrief ?? computeDebriefScore(state);
  const totalVoxelCount = state.voxels.length;
  const resectedVoxelCount = state.resectedVoxelIds.length;
  const eorPercent = totalVoxelCount > 0
    ? Number(((resectedVoxelCount / totalVoxelCount) * 100).toFixed(1))
    : 0;

  const tractDamage = {};
  for (const [id, entry] of Object.entries(state.tractDamage ?? {})) {
    tractDamage[id] = {
      tractId: id,
      label: entry.label ?? id,
      critical: entry.critical !== false,
      cutCount: entry.cutCount ?? entry.cutStreamlines?.length ?? 0,
      totalStreamlines: entry.totalStreamlines ?? 0,
      fraction: entry.fraction ?? 0,
      percent: entry.percent ?? 0,
      breached20Pct: Boolean(entry.breached20Pct),
    };
  }

  return {
    schemaVersion: state.schemaVersion ?? 1,
    educationalNotice: 'Hodos Awake Mapping Simulator — Educational draft, not a clinical tool.',
    seed: state.seed,
    scenarioId: state.scenario?.id ?? 'unknown',
    scenarioTitle: state.scenario?.title ?? state.scenario?.id ?? 'unknown',
    caseVariant: state.scenario?.variant ?? 'primary_lgg',
    mode: state.mode,
    stage: state.stage,
    selectedTaskIds: [...state.selectedTaskIds],
    awakeBudgetSec: state.awakeBudgetSec,
    awakeTimeRemainingSec: state.awakeTimeRemainingSec,
    elapsedSec: state.elapsedSec,
    fatigue: state.fatigue,
    corticalIrritability: state.corticalIrritability,
    calibration: state.calibration
      ? {
          calibrated: Boolean(state.calibration.calibrated),
          workingThresholdMa: state.calibration.workingThresholdMa,
          calibrationMethod: state.calibration.calibrationMethod,
          calibratedAtSec: state.calibration.calibratedAtSec,
          skippedRampPenalty: Boolean(state.calibration.skippedRampPenalty),
          postAdStepDownPending: Boolean(state.calibration.postAdStepDownPending),
          recommendedStepDownMa: state.calibration.recommendedStepDownMa ?? null,
          rampHistory: (state.calibration.rampHistory ?? []).map((r) => ({ ...r })),
        }
      : null,
    brainShift: state.brainShift
      ? {
          magnitudeMm: state.brainShift.magnitudeMm,
          vectorMm: [...state.brainShift.vectorMm],
        }
      : { magnitudeMm: 0, vectorMm: [0, 0, 0] },
    perforatorIschemia: { ...getPerforatorIschemia(state) },
    anesthesia: exportAnesthesia(state),
    monitoring: state.monitoring
      ? {
          modality: state.monitoring.modality ?? 'dMEP_strip',
          mepAmplitudePct: state.monitoring.mepAmplitudePct,
          mepStatus: state.monitoring.mepStatus,
          ischemiaAlarm: Boolean(state.monitoring.ischemiaAlarm),
          continuousSpeechStatus: state.monitoring.continuousSpeechStatus,
          mepHistory: (state.monitoring.mepHistory ?? []).map((m) => ({ ...m })),
        }
      : null,
    resectedVoxelCount,
    totalVoxelCount,
    eorPercent,
    tags: state.tags.map((t) => ({
      id: t.id,
      number: t.number,
      point3: [...t.point3],
      label: t.label,
      tractId: t.tractId,
      confirmed: t.confirmed,
      classifiedDeficit: t.classifiedDeficit ?? null,
      stage: t.stage,
      timeSec: t.timeSec,
    })),
    classifications: (state.classifications ?? []).map((c) => ({ ...c })),
    falseNegatives: state.falseNegatives.map((fn) => ({ ...fn })),
    complications: {
      afterdischarges: state.complications.afterdischarges.map((a) => ({ ...a })),
      seizures: state.complications.seizures.map((s) => ({ ...s })),
      irrigations: state.complications.irrigations.map((i) => ({ ...i })),
      peakIrritability: state.complications.peakIrritability,
    },
    tractDamage,
    timeline: state.timeline.map((ev) => ({ ...ev })),
    debrief,
  };
}
