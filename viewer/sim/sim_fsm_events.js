// FSM handlers for manual threshold locking, blind deficit classification,
// cold Ringer's irrigation, and physiological time stepping. Zero DOM deps.

import { DEFICIT_TYPES } from './sim_neurophys.js';
import {
  clamp,
  snapAmplitudeMa,
  appendTimeline,
  upsertClassification,
  reject,
} from './sim_fsm_state.js';

const RECOVERY_AFTER_SEIZURE_SEC = 15;
const RECOVERY_AFTER_IRRIGATION_SEC = 5;
const IRRIGATION_IRRITABILITY_DROP = 40;
const PREVENTIVE_IRRIGATION_DROP = 20;

export function handleLockThreshold(state, action) {
  if (state.stage !== 'CORTICAL_MAPPING' && state.stage !== 'SUBCORTICAL_RESECTION') {
    return reject(state, 'THRESHOLD_LOCK_REJECTED', 'not_in_active_surgical_stage', { stage: state.stage });
  }
  const lockedMa = action.amplitudeMa !== undefined
    ? snapAmplitudeMa(action.amplitudeMa)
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
    return reject(state, 'IRRIGATION_REJECTED', 'not_in_active_surgical_stage', { stage: state.stage });
  }

  const hadAd = state.simState === 'AFTERDISCHARGE' || state.complications.activeAdStartedAtSec != null;
  const hadSeizure = state.simState === 'SEIZURE';
  const adRecognitionSec = hadAd && state.complications.activeAdStartedAtSec != null
    ? Number(Math.max(0, state.elapsedSec - state.complications.activeAdStartedAtSec).toFixed(2))
    : null;

  const drop = hadAd ? IRRIGATION_IRRITABILITY_DROP : hadSeizure ? 25 : PREVENTIVE_IRRIGATION_DROP;
  const nextIrritability = Number(clamp(state.corticalIrritability - drop, 0, 100).toFixed(2));
  const nextSimState = hadAd || hadSeizure ? 'RECOVERY' : 'IDLE';
  const nextRecoveryTimer = hadAd
    ? RECOVERY_AFTER_IRRIGATION_SEC
    : hadSeizure
      ? RECOVERY_AFTER_SEIZURE_SEC
      : 0;

  const nextComp = {
    ...state.complications,
    irrigations: [
      ...state.complications.irrigations,
      {
        timeSec: state.elapsedSec,
        clearedAfterdischarge: hadAd,
        abortedSeizure: hadSeizure,
        adRecognitionSec,
        irritabilityAfter: nextIrritability,
      },
    ],
    activeAdStartedAtSec: null,
  };

  const nextTimeline = appendTimeline(state.timeline, {
    timeSec: state.elapsedSec,
    stage: state.stage,
    simState: nextSimState,
    action: 'APPLY_COLD_IRRIGATION',
    summary: hadAd
      ? `Applied Cold Ringer's Irrigation — afterdischarges cleared in ${adRecognitionSec}s (irritability -> ${Math.round(nextIrritability)}%).`
      : `Applied Cold Ringer's Irrigation (irritability -> ${Math.round(nextIrritability)}%).`,
    detail: {
      hadAd,
      hadSeizure,
      adRecognitionSec,
      irritabilityAfter: nextIrritability,
      point3: state.lastStimResult?.point3 ?? null,
      brainShiftMm: state.brainShift?.magnitudeMm ?? 0,
      mepPct: state.monitoring?.mepAmplitudePct ?? 100,
    },
  });

  const nextState = {
    ...state,
    simState: nextSimState,
    corticalIrritability: nextIrritability,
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

  return {
    state: nextState,
    event: {
      type: 'COLD_IRRIGATION_APPLIED',
      ok: true,
      clearedAfterdischarge: hadAd,
      adRecognitionSec,
      simState: nextSimState,
      corticalIrritability: nextIrritability,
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
  const nextAwakeRemaining = Math.max(0, Number((state.awakeTimeRemainingSec - deltaSec).toFixed(2)));
  const fatigueRate = Number(state.scenario?.patient_profile?.fatigueRate ?? 0.015);
  const nextFatigue = Number(clamp(state.fatigue + deltaSec * fatigueRate, 0, 100).toFixed(2));

  let nextSimState = state.simState;
  let responseWindowTimerSec = state.responseWindowTimerSec;
  let seizureTimerSec = state.seizureTimerSec;
  let recoveryTimerSec = state.recoveryTimerSec;
  let irritability = state.corticalIrritability;

  if (nextSimState === 'RESPONSE_WINDOW') {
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

  irritability = Number(irritability.toFixed(2));

  const nextState = {
    ...state,
    simState: nextSimState,
    elapsedSec: nextElapsedSec,
    awakeTimeRemainingSec: nextAwakeRemaining,
    fatigue: nextFatigue,
    corticalIrritability: irritability,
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

  return {
    state: nextState,
    event: {
      type: 'TIME_TICKED',
      ok: true,
      deltaSec,
      elapsedSec: nextElapsedSec,
      awakeTimeRemainingSec: nextAwakeRemaining,
      simState: nextSimState,
      awakeBudgetExhausted: nextAwakeRemaining === 0,
    },
  };
}
