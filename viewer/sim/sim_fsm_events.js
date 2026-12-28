// FSM handlers for manual threshold locking, blind deficit classification,
// cold Ringer's irrigation, and physiological time stepping. Zero DOM deps.

import { advancePerfusion } from './sim_neurophys_resect.js';
import { advanceAnesthesia, CONFOUND_MESSAGES } from './sim_anesthesia.js';
import { isExcludedTrial } from './sim_dulip_responses.js';
import {
  DEFICIT_TYPES,
  SEIZURE_TIME_PENALTY_SEC,
  SEIZURE_FATIGUE_JUMP,
  computeDebriefScore,
} from './sim_neurophys.js';
import {
  clamp,
  snapAmplitudeMa,
  appendTimeline,
  upsertClassification,
  reject,
  autoCloseIfExpired,
} from './sim_fsm_state.js';

const IRRIGATION_OR_TIME_SEC = 30;
const AD_SPONTANEOUS_SEIZURE_SEC = 25;
const SEIZURE_DURATION_SEC = 15;
const RECOVERY_AFTER_SEIZURE_SEC = 15;
const RECOVERY_AFTER_IRRIGATION_SEC = 5;
const IRRIGATION_IRRITABILITY_DROP = 40;
const PREVENTIVE_IRRIGATION_DROP = 20;
const DEBRIEF_CLOSED_MSG = 'Case closed in Debrief — start a new case or retry to map.';

export function handleLockThreshold(state, action) {
  if (state.stage !== 'CORTICAL_MAPPING' && state.stage !== 'SUBCORTICAL_RESECTION') {
    return reject(state, 'THRESHOLD_LOCK_REJECTED', 'not_in_active_surgical_stage', {
      stage: state.stage,
      message: state.stage === 'DEBRIEF' ? DEBRIEF_CLOSED_MSG : 'Complete Pre-Op Battery before locking threshold.',
    });
  }
  const lockedMa = action.amplitudeMa !== undefined
    ? snapAmplitudeMa(action.amplitudeMa, state.stimulator.mode)
    : state.stimulator.amplitudeMa;
  const prevCal = state.calibration ?? {
    calibrated: false,
    workingThresholdMa: null,
    calibrationMethod: null,
    calibratedAtSec: null,
    rampHistory: [],
    skippedRampPenalty: false,
  };
  const nextCalibration = {
    ...prevCal,
    calibrated: true,
    workingThresholdMa: lockedMa,
    calibrationMethod: 'manual_lock',
    calibratedAtSec: state.elapsedSec,
  };
  const nextStimulator = { ...state.stimulator, amplitudeMa: lockedMa };
  const nextTimeline = appendTimeline(state.timeline, {
    timeSec: state.elapsedSec,
    stage: state.stage,
    simState: state.simState,
    action: 'LOCK_THRESHOLD',
    summary: `Locked cortical working threshold at ${lockedMa.toFixed(1)} mA.`,
    detail: {
      amplitudeMa: lockedMa,
      tool: state.tool,
      brainShiftMm: state.brainShift?.magnitudeMm ?? 0,
      mepPct: state.monitoring?.mepAmplitudePct ?? 100,
    },
  });
  const nextState = {
    ...state,
    stimulator: nextStimulator,
    calibration: nextCalibration,
    timeline: nextTimeline,
    lastError: null,
  };
  return {
    state: nextState,
    event: {
      type: 'THRESHOLD_LOCKED',
      ok: true,
      workingThresholdMa: lockedMa,
      calibration: nextCalibration,
    },
  };
}

export function handleClassifyResponse(state, action) {
  const classifiedDeficit = action.classifiedDeficit;
  if (typeof classifiedDeficit !== 'string' || !DEFICIT_TYPES.includes(classifiedDeficit)) {
    return reject(state, 'CLASSIFY_REJECTED', 'invalid_deficit_type', { classifiedDeficit });
  }
  if (!Array.isArray(state.stimHistory) || state.stimHistory.length === 0) {
    return reject(state, 'CLASSIFY_REJECTED', 'no_stimulation_to_classify');
  }
  const stimIndex = Number.isInteger(action.stimIndex)
    ? action.stimIndex
    : state.stimHistory.length - 1;
  const target = state.stimHistory[stimIndex];
  if (!target) {
    return reject(state, 'CLASSIFY_REJECTED', 'invalid_stim_index', { stimIndex });
  }
  if (isExcludedTrial(target)) {
    return reject(state, 'CLASSIFY_BLOCKED_AD', 'invalid_during_afterdischarge', {
      stimIndex,
      message: CONFOUND_MESSAGES[target.stateConfound]
        ?? 'Afterdischarges can spread beyond the stimulation site. This response cannot be classified.',
    });
  }

  const trueDeficit = target.trueDeficit ?? (target.deficitTriggered ? (target.deficitType ?? 'speech_arrest') : 'normal');
  const correct = classifiedDeficit === trueDeficit;
  const record = {
    id: `cls_${stimIndex + 1}`,
    stimIndex,
    timeSec: target.timeSec,
    trueDeficit,
    classifiedDeficit,
    correct,
    tractId: target.hitTractId ?? null,
    wasFalseNegative: Boolean(target.falseNegative),
  };

  const nextClassifications = upsertClassification(state.classifications ?? [], record);
  const nextLastStimulation = state.lastStimulation && state.lastStimulation.stimIndex === stimIndex
    ? { ...state.lastStimulation, classified: true, classifiedDeficit }
    : state.lastStimulation;

  const nextTimeline = appendTimeline(state.timeline, {
    timeSec: state.elapsedSec,
    stage: state.stage,
    simState: state.simState,
    action: 'CLASSIFY_RESPONSE',
    summary: `Called response #${stimIndex + 1} as "${classifiedDeficit}" (${correct ? 'accurate' : `expected "${trueDeficit}"`}).`,
    detail: {
      ...record,
      point3: target.point3,
      tool: target.mode === 'taniguchi_hf' ? 'monopolar' : 'bipolar',
      amplitudeMa: target.amplitudeMa,
      brainShiftMm: state.brainShift?.magnitudeMm ?? 0,
      mepPct: state.monitoring?.mepAmplitudePct ?? 100,
    },
  });

  const nextState = {
    ...state,
    classifications: nextClassifications,
    lastStimulation: nextLastStimulation,
    timeline: nextTimeline,
    lastError: null,
  };
  return {
    state: nextState,
    event: {
      type: 'RESPONSE_CLASSIFIED',
      ok: true,
      classification: record,
    },
  };
}

export function handleApplyColdIrrigation(state) {
  if (state.stage !== 'CORTICAL_MAPPING' && state.stage !== 'SUBCORTICAL_RESECTION') {
    return reject(state, 'IRRIGATION_REJECTED', 'not_in_active_surgical_stage', {
      stage: state.stage,
      message: state.stage === 'DEBRIEF' ? DEBRIEF_CLOSED_MSG : 'Complete Pre-Op Battery before cold irrigation.',
    });
  }

  const hadAd = state.simState === 'AFTERDISCHARGE' || state.complications.activeAdStartedAtSec != null;
  const hadSeizure = state.simState === 'SEIZURE';
  const adRecognitionSec = hadAd && state.complications.activeAdStartedAtSec != null
    ? Number(Math.max(0, state.elapsedSec - state.complications.activeAdStartedAtSec).toFixed(2))
    : null;

  const atBaseline = (state.corticalIrritability ?? 0) <= 5;
  const drop = hadAd ? IRRIGATION_IRRITABILITY_DROP : hadSeizure ? 25 : atBaseline ? 0 : PREVENTIVE_IRRIGATION_DROP;
  const nextIrritability = Number(clamp(state.corticalIrritability - drop, 0, 100).toFixed(2));
  const nextSimState = hadAd || hadSeizure ? 'RECOVERY' : 'IDLE';
  const nextRecoveryTimer = hadAd
    ? RECOVERY_AFTER_IRRIGATION_SEC
    : hadSeizure
      ? RECOVERY_AFTER_SEIZURE_SEC
      : 0;

  const nextElapsedSec = Number((state.elapsedSec + IRRIGATION_OR_TIME_SEC).toFixed(2));
  const nextAwakeRemaining = Math.max(0, Number((state.awakeTimeRemainingSec - IRRIGATION_OR_TIME_SEC).toFixed(2)));
  const message = hadAd
    ? `Cold Ringer's Irrigation cleared afterdischarges in ${adRecognitionSec}s (irritability → ${Math.round(nextIrritability)}%).`
    : hadSeizure
      ? `Cold Ringer's Irrigation applied during seizure (irritability → ${Math.round(nextIrritability)}%).`
      : 'Prophylactic cold irrigation (no active AD)';

  const nextComp = {
    ...state.complications,
    irrigations: [
      ...state.complications.irrigations,
      {
        timeSec: nextElapsedSec,
        clearedAfterdischarge: hadAd,
        abortedSeizure: hadSeizure,
        prophylactic: !hadAd && !hadSeizure,
        adRecognitionSec,
        irritabilityAfter: nextIrritability,
      },
    ],
    activeAdStartedAtSec: null,
  };

  const nextTimeline = appendTimeline(state.timeline, {
    timeSec: nextElapsedSec,
    stage: state.stage,
    simState: nextSimState,
    action: 'APPLY_COLD_IRRIGATION',
    summary: message,
    detail: {
      hadAd,
      hadActiveAd: hadAd,
      hadSeizure,
      prophylactic: !hadAd && !hadSeizure,
      adRecognitionSec,
      irritabilityAfter: nextIrritability,
      point3: state.lastStimResult?.point3 ?? null,
      brainShiftMm: state.brainShift?.magnitudeMm ?? 0,
      mepPct: state.monitoring?.mepAmplitudePct ?? 100,
    },
  });

  const recommendedStepDownMa = Math.max(
    1.0,
    Math.round((state.stimulator.amplitudeMa - 0.5) * 2) / 2
  );
  const triggerStepDown = hadAd || hadSeizure;
  const nextCalibration = {
    ...(state.calibration ?? {
      calibrated: false,
      workingThresholdMa: null,
      calibrationMethod: null,
      calibratedAtSec: null,
      rampHistory: [],
      skippedRampPenalty: false,
    }),
    postAdStepDownPending: triggerStepDown ? true : Boolean(state.calibration?.postAdStepDownPending),
    recommendedStepDownMa: triggerStepDown ? recommendedStepDownMa : (state.calibration?.recommendedStepDownMa ?? null),
  };

  const built = {
    ...state,
    elapsedSec: nextElapsedSec,
    awakeTimeRemainingSec: nextAwakeRemaining,
    simState: nextSimState,
    corticalIrritability: nextIrritability,
    calibration: nextCalibration,
    complications: nextComp,
    seizureTimerSec: 0,
    recoveryTimerSec: nextRecoveryTimer,
    responseWindowTimerSec: 0,
    ecog: {
      state: nextSimState,
      afterdischargeActive: false,
      irritability: nextIrritability,
    },
    timeline: nextTimeline,
    lastError: null,
  };
  const exp = autoCloseIfExpired(built, 'APPLY_COLD_IRRIGATION');

  return {
    state: exp.state,
    event: {
      type: exp.expired ? 'AWAKE_WINDOW_EXPIRED' : 'COLD_IRRIGATION_APPLIED',
      ok: true,
      clearedAfterdischarge: hadAd,
      hadActiveAd: hadAd,
      prophylactic: !hadAd && !hadSeizure,
      message,
      adRecognitionSec,
      simState: exp.state.simState,
      corticalIrritability: nextIrritability,
      postAdStepDownPending: nextCalibration.postAdStepDownPending,
      recommendedStepDownMa: nextCalibration.recommendedStepDownMa,
      awakeWindowExpired: exp.expired,
      debrief: exp.debrief,
    },
  };
}

export function handleTickTime(state, action) {
  const deltaSec = Number(action.deltaSec);
  if (!Number.isFinite(deltaSec) || deltaSec <= 0) {
    return reject(state, 'TICK_REJECTED', 'invalid_delta_sec');
  }
  if (state.stage !== 'CORTICAL_MAPPING' && state.stage !== 'SUBCORTICAL_RESECTION') {
    return {
      state: { ...state, lastError: null },
      event: { type: 'TIME_TICKED', ok: true, deltaSec: 0, simState: state.simState, paused: true },
    };
  }

  const nextElapsedSec = Number((state.elapsedSec + deltaSec).toFixed(2));
  let nextAwakeRemaining = Math.max(0, Number((state.awakeTimeRemainingSec - deltaSec).toFixed(2)));
  const fatigueRate = Number(state.scenario?.patient_profile?.fatigueRate ?? 0.015);
  let nextFatigue = Number(clamp(state.fatigue + deltaSec * fatigueRate, 0, 100).toFixed(2));

  let nextSimState = state.simState;
  let responseWindowTimerSec = state.responseWindowTimerSec;
  let seizureTimerSec = state.seizureTimerSec;
  let recoveryTimerSec = state.recoveryTimerSec;
  let irritability = state.corticalIrritability;
  let nextComp = state.complications;
  let nextTimeline = state.timeline;
  let nextMonitoring = state.monitoring;
  let spontaneousSeizure = false;

  if (
    nextSimState === 'AFTERDISCHARGE' &&
    state.complications?.activeAdStartedAtSec != null &&
    (nextElapsedSec - state.complications.activeAdStartedAtSec) >= AD_SPONTANEOUS_SEIZURE_SEC
  ) {
    spontaneousSeizure = true;
    nextSimState = 'SEIZURE';
    seizureTimerSec = SEIZURE_DURATION_SEC;
    recoveryTimerSec = RECOVERY_AFTER_SEIZURE_SEC;
    nextAwakeRemaining = Math.max(0, Number((nextAwakeRemaining - SEIZURE_TIME_PENALTY_SEC).toFixed(2)));
    nextFatigue = Number(clamp(nextFatigue + SEIZURE_FATIGUE_JUMP, 0, 100).toFixed(2));
    irritability = clamp(irritability + 20, 0, 100);
    nextComp = {
      ...state.complications,
      seizures: [
        ...state.complications.seizures,
        {
          timeSec: nextElapsedSec,
          point3: state.lastStimResult?.point3 ?? null,
          reason: 'unirrigated_afterdischarge_timeout',
          timePenaltySec: SEIZURE_TIME_PENALTY_SEC,
        },
      ],
      peakIrritability: Math.max(state.complications.peakIrritability ?? 0, irritability),
      activeAdStartedAtSec: null,
    };
    if (nextMonitoring) {
      nextMonitoring = { ...nextMonitoring, continuousSpeechStatus: 'degrading' };
    }
    nextTimeline = appendTimeline(state.timeline, {
      timeSec: nextElapsedSec,
      stage: state.stage,
      simState: 'SEIZURE',
      action: 'SPONTANEOUS_SEIZURE',
      summary: 'Un-irrigated ECoG afterdischarges evolved into spontaneous focal seizure after ≥ 25 s (−10 min awake time).',
      detail: {
        point3: state.lastStimResult?.point3 ?? null,
        seizureTriggered: true,
        reason: 'unirrigated_afterdischarge_timeout',
        brainShiftMm: state.brainShift?.magnitudeMm ?? 0,
        mepPct: nextMonitoring?.mepAmplitudePct ?? 100,
      },
    });
  } else if (nextSimState === 'RESPONSE_WINDOW') {
    responseWindowTimerSec = Math.max(0, Number((responseWindowTimerSec - deltaSec).toFixed(2)));
    if (responseWindowTimerSec <= 0) {
      nextSimState = state.complications.activeAdStartedAtSec != null ? 'AFTERDISCHARGE' : 'IDLE';
    }
  } else if (nextSimState === 'SEIZURE') {
    let remaining = deltaSec;
    if (remaining >= seizureTimerSec) {
      remaining -= seizureTimerSec;
      seizureTimerSec = 0;
      nextSimState = 'RECOVERY';
      if (recoveryTimerSec <= 0) recoveryTimerSec = RECOVERY_AFTER_SEIZURE_SEC;
      if (remaining > 0) {
        recoveryTimerSec = Math.max(0, Number((recoveryTimerSec - remaining).toFixed(2)));
        irritability = clamp(irritability - remaining * 2.0, 0, 100);
        if (recoveryTimerSec <= 0) {
          nextSimState = 'IDLE';
        }
      }
    } else {
      seizureTimerSec = Number((seizureTimerSec - remaining).toFixed(2));
    }
  } else if (nextSimState === 'RECOVERY') {
    recoveryTimerSec = Math.max(0, Number((recoveryTimerSec - deltaSec).toFixed(2)));
    irritability = clamp(irritability - deltaSec * 2.0, 0, 100);
    if (recoveryTimerSec <= 0) {
      nextSimState = 'IDLE';
    }
  } else if (nextSimState === 'IDLE') {
    irritability = clamp(irritability - deltaSec * 0.6, 0, 100);
  }

  const perfusion = advancePerfusion({ ...state, monitoring: nextMonitoring }, deltaSec, nextElapsedSec);
  if (perfusion) nextMonitoring = perfusion.monitoring;
  if (perfusion?.recovered) {
    const pct = nextMonitoring.mepAmplitudePct;
    nextTimeline = appendTimeline(nextTimeline, {
      timeSec: nextElapsedSec,
      stage: state.stage,
      simState: nextSimState,
      action: 'DMEP_STABILIZED',
      summary: `dMEP stabilized at ${pct}%. Resection pause ended.`,
      detail: { mepPct: pct },
    });
  }

  const vitals = advanceAnesthesia({
    ...state,
    monitoring: nextMonitoring,
    perforatorIschemia: perfusion?.perforatorIschemia ?? state.perforatorIschemia,
  }, deltaSec, nextElapsedSec);
  if (vitals.monitoring) nextMonitoring = vitals.monitoring;

  irritability = Number(irritability.toFixed(2));

  const built = {
    ...state,
    simState: nextSimState,
    elapsedSec: nextElapsedSec,
    awakeTimeRemainingSec: nextAwakeRemaining,
    fatigue: nextFatigue,
    corticalIrritability: irritability,
    complications: nextComp,
    monitoring: nextMonitoring,
    anesthesia: vitals.anesthesia,
    perforatorIschemia: perfusion?.perforatorIschemia ?? state.perforatorIschemia,
    timeline: nextTimeline,
    responseWindowTimerSec,
    seizureTimerSec,
    recoveryTimerSec,
    ecog: {
      state: nextSimState,
      afterdischargeActive: nextSimState === 'AFTERDISCHARGE',
      irritability,
    },
    lastError: null,
  };
  const exp = autoCloseIfExpired(built, 'TICK_TIME');

  return {
    state: exp.state,
    event: {
      type: exp.expired ? 'AWAKE_WINDOW_EXPIRED' : 'TIME_TICKED',
      ok: true,
      deltaSec,
      elapsedSec: nextElapsedSec,
      awakeTimeRemainingSec: nextAwakeRemaining,
      simState: exp.state.simState,
      spontaneousSeizure,
      awakeBudgetExhausted: nextAwakeRemaining === 0,
      awakeWindowExpired: exp.expired,
      debrief: exp.debrief,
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
