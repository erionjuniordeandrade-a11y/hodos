// FSM handlers for stimulation delivery and response window completion. Zero DOM deps.

import { createTrialPrompt } from './sim_dulip.js';
import { normalizeHfIsiMs } from './sim_neurophys_core.js';
import { normalizePoint3 } from './sim_spatial.js';
import {
  SEIZURE_TIME_PENALTY_SEC,
  evaluateStimulation,
} from './sim_neurophys.js';
import {
  clamp,
  snapAmplitudeMa,
  appendTimeline,
  reject,
  autoCloseIfExpired,
} from './sim_fsm_state.js';

const STIM_OR_TIME_SEC = 12;
const RESPONSE_WINDOW_SEC = 4;
const SEIZURE_DURATION_SEC = 15;
const RECOVERY_AFTER_SEIZURE_SEC = 15;

export function handleStartStimulation(state, action, spatialIndex) {
  if (state.stage !== 'CORTICAL_MAPPING' && state.stage !== 'SUBCORTICAL_RESECTION') {
    const message = state.stage === 'DEBRIEF'
      ? 'Case closed in Debrief — start a new case or retry to map.'
      : 'Complete Pre-Op Battery before cortical mapping.';
    return reject(state, 'STIMULATION_REJECTED', 'not_in_active_surgical_stage', {
      stage: state.stage,
      message,
    });
  }
  if (state.simState === 'SEIZURE' || state.simState === 'RECOVERY') {
    return reject(state, 'STIMULATION_REJECTED', 'patient_in_ictal_or_recovery_state', {
      simState: state.simState,
    });
  }
  if (state.simState === 'STIMULATING') {
    return reject(state, 'STIMULATION_REJECTED', 'already_stimulating');
  }

  let point3;
  try {
    point3 = normalizePoint3(action.point3);
  } catch {
    return reject(state, 'STIMULATION_REJECTED', 'invalid_point3');
  }
  const durationSec = Number.isFinite(Number(action.durationSec))
    ? Math.max(0.5, Number(action.durationSec))
    : 3.0;
  const surface = action.surface === 'subcortical' ||
    (action.surface == null && state.stage === 'SUBCORTICAL_RESECTION')
    ? 'subcortical'
    : 'cortical';
  const startedFromAfterdischarge =
    state.simState === 'AFTERDISCHARGE' || state.complications.activeAdStartedAtSec != null;

  const pendingMode = action.mode ?? state.stimulator.mode;
  const isHf = pendingMode === 'taniguchi_hf';
  const settings = pendingMode === state.stimulator.mode ? state.stimulator : null;
  const amplitudeMa = snapAmplitudeMa(action.amplitudeMa ?? state.stimulator.amplitudeMa, pendingMode);
  if (startedFromAfterdischarge && amplitudeMa === 0) {
    return reject(state, 'STIMULATION_REJECTED', 'blocked_during_afterdischarge', { simState: state.simState });
  }
  const activeTaskId = action.activeTaskId !== undefined ? action.activeTaskId : state.activeTaskId;
  const reading = activeTaskId === 'reading_aloud' ? createTrialPrompt(activeTaskId, action.readingIndex) : null;
  const pendingStimulation = {
    point3,
    corticalContact: action.corticalContact !== false,
    durationSec,
    surface,
    gyrusId: action.gyrusId ?? null,
    mode: pendingMode,
    pulseWidthUs: action.pulseWidthUs ?? settings?.pulseWidthUs ?? (isHf ? 500 : 1000),
    polarity: action.polarity ?? settings?.polarity ??
      (isHf ? (surface === 'subcortical' ? 'cathodal' : 'anodal') : 'biphasic'),
    isiMs: isHf ? normalizeHfIsiMs(action.isiMs ?? settings?.isiMs) : null,
    amplitudeMa,
    activeTaskId,
    ...(reading && { readingItem: reading.targetWord, readingKind: reading.readingKind }),
    startedFromAfterdischarge,
    startedAtSec: state.elapsedSec,
  };

  // Preview the seeded response without advancing RNG, trials, or the classification window.
  const preview = evaluateStimulation(state, pendingStimulation, spatialIndex);
  const nextState = {
    ...state,
    simState: 'STIMULATING',
    pendingStimulation,
    ecog: {
      state: 'STIMULATING',
      afterdischargeActive: startedFromAfterdischarge,
      irritability: state.corticalIrritability,
    },
    lastError: null,
  };
  return {
    state: nextState,
    event: {
      type: 'STIMULATION_STARTED',
      preview,
      ok: true,
      point3,
      durationSec,
      surface,
      amplitudeMa: pendingStimulation.amplitudeMa,
      mode: pendingStimulation.mode,
      isiMs: pendingStimulation.isiMs,
      startedFromAfterdischarge,
    },
  };
}

export function handleCompleteStimulation(state, action, spatialIndex) {
  if (state.simState !== 'STIMULATING' || !state.pendingStimulation) {
    return reject(state, 'STIMULATION_COMPLETE_REJECTED', 'not_stimulating', { simState: state.simState });
  }
  const pending = state.pendingStimulation;
  const effectiveDuration = Number.isFinite(Number(action.durationSec))
    ? Math.max(0.5, Number(action.durationSec))
    : pending.durationSec;

  const stimEvent = {
    ...pending,
    durationSec: effectiveDuration,
  };

  const result = evaluateStimulation(state, stimEvent, spatialIndex);
  const orCycleSec = Math.max(STIM_OR_TIME_SEC, effectiveDuration);
  const timedDeliverySec = Math.max(0, state.elapsedSec - (pending.startedAtSec ?? state.elapsedSec));
  const remainingCycleSec = Math.max(0, orCycleSec - timedDeliverySec);
  const nextElapsedSec = Number((state.elapsedSec + remainingCycleSec).toFixed(2));
  const totalTimeDeducted = remainingCycleSec + (result.timePenaltySec ?? 0);
  const nextAwakeRemaining = Math.max(0, Number((state.awakeTimeRemainingSec - totalTimeDeducted).toFixed(2)));
  const nextFatigue = Number(clamp(state.fatigue + (result.fatigueDelta ?? 0), 0, 100).toFixed(2));
  const nextIrritability = result.nextIrritability;

  const nextSiteTrials = result.siteTrialUpdate
    ? { ...state.siteTrials, [result.siteTrialUpdate.siteKey]: result.siteTrialUpdate }
    : state.siteTrials;

  const nextFalseNegatives = result.falseNegative
    ? [...state.falseNegatives, result.falseNegative]
    : state.falseNegatives;

  const stimIndex = state.stimHistory.length;
  const trueDeficit = result.trueDeficit ?? (result.deficitTriggered ? (result.deficitType ?? 'speech_arrest') : 'normal');

  const readingLog = pending.readingItem
    ? { readingItem: pending.readingItem, readingKind: pending.readingKind } : {};
  const nextStimHistory = [
    ...state.stimHistory,
    {
      stimIndex,
      timeSec: nextElapsedSec,
      point3: result.point3,
      surface: result.surface,
      mode: result.mode,
      isiMs: result.isiMs,
      amplitudeMa: result.amplitudeMa,
      durationSec: result.durationSec,
      activeTaskId: result.activeTaskId,
      ...readingLog,
      gyrusId: result.gyrusId,
      deficitTriggered: result.deficitTriggered,
      deficitType: result.deficitType,
      trueDeficit,
      hitTractId: result.hitTractId,
      corticalSiteId: result.corticalSiteId,
      hitFraction: result.hitFraction,
      falseNegative: Boolean(result.falseNegative),
      afterdischargeTriggered: result.afterdischargeTriggered,
      invalidatedByAd: Boolean(result.invalidatedByAd),
      stateConfound: result.stateConfound,
      baselineError: result.baselineError,
      seizureTriggered: result.seizureTriggered,
      taskAppropriate: result.taskAppropriate,
      meaningfulNegative: result.meaningfulNegative,
      siteKey: result.siteKey,
    },
  ];

  // Cortical Threshold Calibration (Duffau/Berger)
  let nextCalibration = state.calibration ?? {
    calibrated: false,
    workingThresholdMa: null,
    calibrationMethod: null,
    calibratedAtSec: null,
    rampHistory: [],
    skippedRampPenalty: false,
  };
  if (result.surface === 'cortical' && !result.stateConfound) {
    const prevRamp = nextCalibration.rampHistory ?? [];
    const hasLowStart = prevRamp.some((r) => r.amplitudeMa <= 2.5);
    const skippedNow =
      !nextCalibration.skippedRampPenalty &&
      result.amplitudeMa >= 5.0 &&
      (prevRamp.length === 0 || !hasLowStart);
    const nextRampHistory = [
      ...prevRamp,
      {
        timeSec: nextElapsedSec,
        amplitudeMa: result.amplitudeMa,
        durationSec: result.durationSec,
        deficitTriggered: result.deficitTriggered,
        afterdischargeTriggered: result.afterdischargeTriggered,
        siteKey: result.siteKey,
      },
    ];

    let calibrated = nextCalibration.calibrated;
    let workingThresholdMa = nextCalibration.workingThresholdMa;
    let calibrationMethod = nextCalibration.calibrationMethod;
    let calibratedAtSec = nextCalibration.calibratedAtSec;

    if (!calibrated) {
      if (result.deficitTriggered && result.siteTrialUpdate?.confirmed) {
        calibrated = true;
        workingThresholdMa = result.amplitudeMa;
        calibrationMethod = 'positive_response';
        calibratedAtSec = nextElapsedSec;
      } else if (result.afterdischargeTriggered) {
        calibrated = true;
        workingThresholdMa = snapAmplitudeMa(Math.max(1.0, result.amplitudeMa - 0.5), result.mode);
        calibrationMethod = 'ad_ceiling';
        calibratedAtSec = nextElapsedSec;
      }
    }

    nextCalibration = {
      ...nextCalibration,
      calibrated,
      workingThresholdMa,
      calibrationMethod,
      calibratedAtSec,
      rampHistory: nextRampHistory,
      skippedRampPenalty: nextCalibration.skippedRampPenalty || skippedNow,
    };
  }

  const prevMonitoring = state.monitoring ?? {
    modality: 'dMEP_strip',
    mepAmplitudePct: 100,
    mepStatus: 'stable',
    ischemiaAlarm: false,
    continuousSpeechStatus: 'fluent',
    mepHistory: [{ timeSec: 0, pct: 100 }],
  };
  const nextMonitoring = result.seizureTriggered
    ? { ...prevMonitoring, continuousSpeechStatus: 'degrading' }
    : prevMonitoring;

  const lastStimulation = {
    stimIndex,
    timeSec: nextElapsedSec,
    point3: result.point3,
    surface: result.surface,
    mode: result.mode,
    polarity: result.polarity ?? state.stimulator?.polarity ?? 'biphasic',
    amplitudeMa: result.amplitudeMa,
    activeTaskId: result.activeTaskId,
    trueDeficit,
    deficitTriggered: result.deficitTriggered,
    afterdischargeTriggered: Boolean(result.afterdischargeTriggered),
    invalidatedByAd: Boolean(result.invalidatedByAd),
    stateConfound: result.stateConfound,
    baselineError: result.baselineError,
    seizureTriggered: Boolean(result.seizureTriggered),
    tractId: result.hitTractId ?? result.falseNegative?.tractId ?? null,
    corticalSiteId: result.corticalSiteId,
    falseNegative: Boolean(result.falseNegative),
    classified: false,
  };

  const prevComp = state.complications;
  const nextComp = {
    afterdischarges: result.afterdischargeTriggered
      ? [
          ...prevComp.afterdischarges,
          {
            timeSec: nextElapsedSec,
            point3: result.point3,
            amplitudeMa: result.amplitudeMa,
            durationSec: result.durationSec,
            irritability: nextIrritability,
          },
        ]
      : prevComp.afterdischarges,
    seizures: result.seizureTriggered
      ? [
          ...prevComp.seizures,
          {
            timeSec: nextElapsedSec,
            point3: result.point3,
            reason: result.seizureReason,
            timePenaltySec: SEIZURE_TIME_PENALTY_SEC,
          },
        ]
      : prevComp.seizures,
    irrigations: prevComp.irrigations,
    peakIrritability: Math.max(prevComp.peakIrritability ?? 0, nextIrritability),
    activeAdStartedAtSec: result.seizureTriggered
      ? null
      : result.afterdischargeTriggered
        ? nextElapsedSec
        : prevComp.activeAdStartedAtSec,
  };

  const nextSimState = result.nextSimState;
  let summary;
  if (result.seizureTriggered) {
    summary = `FOCAL SEIZURE triggered by stimulating through active afterdischarges (−10 min awake time).`;
  } else if (result.afterdischargeTriggered) {
    summary = `ECoG AFTERDISCHARGE detected after ${effectiveDuration.toFixed(1)}s at ${result.amplitudeMa.toFixed(1)} mA (irritability ${Math.round(nextIrritability)}%).`;
  } else if (result.stateConfound) {
    summary = result.timelineSummary;
  } else if (result.baselineError) {
    summary = `Task error from the pre-operative baseline, not a site response: ${result.deficitType} (${result.amplitudeMa.toFixed(1)} mA, task: ${result.activeTaskId}).`;
  } else if (result.deficitTriggered) {
    const source = [result.hitTractId, result.corticalSiteId && `cortical site ${result.corticalSiteId}`]
      .filter(Boolean).join(' + ');
    summary = `Positive ${result.mode === 'taniguchi_hf' ? 'MEP' : 'DES'} response: ${result.deficitType} (${source}, ${result.amplitudeMa.toFixed(1)} mA).`;
  } else {
    const modeLabel = result.mode === 'taniguchi_hf' ? 'High-frequency train' : 'Penfield 60 Hz';
    summary = `Silent stimulation (${modeLabel}, ${result.amplitudeMa.toFixed(1)} mA, ${effectiveDuration.toFixed(1)}s, task: ${result.activeTaskId ?? 'none'}).`;
  }

  if (pending.readingItem) summary += ` Printed ${pending.readingKind} “${pending.readingItem}”.`;
  const stimTool = result.mode === 'taniguchi_hf' ? 'monopolar' : 'bipolar';
  const nextTimeline = appendTimeline(state.timeline, {
    timeSec: nextElapsedSec,
    stage: state.stage,
    simState: nextSimState,
    action: 'COMPLETE_STIMULATION',
    summary,
    detail: {
      stimIndex,
      point3: result.point3,
      tool: stimTool,
      mode: result.mode,
      isiMs: result.isiMs,
      amplitudeMa: result.amplitudeMa,
      durationSec: result.durationSec,
      deficitTriggered: result.deficitTriggered,
      deficitType: result.deficitType,
      ...(result.baselineError && { baselineError: true }),
      trueDeficit,
      stateConfound: result.stateConfound || null,
      hitTractId: result.hitTractId,
      corticalSiteId: result.corticalSiteId,
      activeTaskId: result.activeTaskId,
      ...readingLog,
      falseNegative: Boolean(result.falseNegative),
      afterdischargeTriggered: result.afterdischargeTriggered,
      invalidatedByAd: Boolean(result.invalidatedByAd),
      seizureTriggered: result.seizureTriggered,
      mepReadout: result.mepReadout,
      brainShiftMm: state.brainShift?.magnitudeMm ?? 0,
      mepPct: nextMonitoring.mepAmplitudePct,
    },
  });

  const nextState = {
    ...state,
    rngState: result.rngState,
    simState: nextSimState,
    elapsedSec: nextElapsedSec,
    awakeTimeRemainingSec: nextAwakeRemaining,
    fatigue: nextFatigue,
    corticalIrritability: nextIrritability,
    calibration: nextCalibration,
    monitoring: nextMonitoring,
    siteTrials: nextSiteTrials,
    falseNegatives: nextFalseNegatives,
    stimHistory: nextStimHistory,
    complications: nextComp,
    ecog: {
      state: nextSimState,
      afterdischargeActive: nextSimState === 'AFTERDISCHARGE',
      irritability: nextIrritability,
    },
    pendingStimulation: null,
    lastStimResult: result,
    lastStimulation,
    responseWindowTimerSec: nextSimState === 'RESPONSE_WINDOW' ? RESPONSE_WINDOW_SEC : 0,
    seizureTimerSec: nextSimState === 'SEIZURE' ? SEIZURE_DURATION_SEC : 0,
    recoveryTimerSec: nextSimState === 'SEIZURE' ? RECOVERY_AFTER_SEIZURE_SEC : 0,
    timeline: nextTimeline,
    lastError: null,
  };
  const exp = autoCloseIfExpired(nextState, 'COMPLETE_STIMULATION');

  return {
    state: exp.state,
    event: {
      type: exp.expired ? 'AWAKE_WINDOW_EXPIRED' : 'STIMULATION_COMPLETED',
      ok: true,
      simState: exp.state.simState,
      stimIndex,
      trueDeficit,
      calibration: nextCalibration,
      result,
      awakeWindowExpired: exp.expired,
      debrief: exp.debrief,
    },
  };
}

export function handleFinishResponseWindow(state) {
  if (state.simState === 'AFTERDISCHARGE') {
    return {
      state: { ...state, responseWindowTimerSec: 0, lastError: null },
      event: { type: 'RESPONSE_WINDOW_FINISHED', ok: true, simState: 'AFTERDISCHARGE', afterdischargePersists: true },
    };
  }
  if (state.simState === 'RESPONSE_WINDOW') {
    const nextSimState = state.complications.activeAdStartedAtSec != null ? 'AFTERDISCHARGE' : 'IDLE';
    const nextState = {
      ...state,
      simState: nextSimState,
      responseWindowTimerSec: 0,
      ecog: {
        state: nextSimState,
        afterdischargeActive: nextSimState === 'AFTERDISCHARGE',
        irritability: state.corticalIrritability,
      },
      lastError: null,
    };
    return {
      state: nextState,
      event: { type: 'RESPONSE_WINDOW_FINISHED', ok: true, simState: nextSimState },
    };
  }
  return {
    state: { ...state, lastError: null },
    event: { type: 'RESPONSE_WINDOW_FINISHED', ok: true, simState: state.simState, noop: true },
  };
}
