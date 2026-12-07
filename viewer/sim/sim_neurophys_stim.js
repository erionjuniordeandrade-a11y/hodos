// Stimulation neurophysiology: Current-Distance CST rule, bipolar Ojemann DES,
// false negatives, afterdischarge probability, and focal seizure provocation.
// Pure browser-native ESM; zero DOM dependencies.

import { normalizePoint3 } from './sim_spatial.js';
import { DULIP_TASKS } from './sim_dulip.js';

const TASK_DISPLAY_NAMES = new Map(DULIP_TASKS.map((t) => [t.id, t.shortName || t.name]));
const taskLabel = (id) => (id ? (TASK_DISPLAY_NAMES.get(id) ?? id) : 'none');
import {
  BIPOLAR_SPHERE_RADIUS_MM,
  SEIZURE_TIME_PENALTY_SEC,
  SEIZURE_FATIGUE_JUMP,
  CONFIRMATION_POSITIVE_TRIALS,
  DEFICIT_TYPES,
  normalizeSeed,
  nextRandom,
  dist3,
  clamp,
  applyBrainShiftToQueryPoint,
  isMotorCstTract,
  minFractionForTract,
  isTaskValidForTract,
  findMatchingSiteKey,
  countRecentRepeatHits,
  resolveGyrusId,
} from './sim_neurophys_core.js';

/**
 * Evaluate a single cortical or subcortical stimulation event against HCP1065 tract geometry
 * and neurophysiological rules. Pure function: returns updated RNG state and full audit result.
 */
export function evaluateStimulation(state, stimEvent, spatialIndex = null) {
  const scenario = state.scenario ?? {};
  const tractThresholds = scenario.tract_thresholds ?? {};
  const point3 = normalizePoint3(stimEvent.point3);
  const durationSec = Number.isFinite(Number(stimEvent.durationSec))
    ? Math.max(0.5, Number(stimEvent.durationSec))
    : 3.0;
  const surface = stimEvent.surface === 'subcortical' ? 'subcortical' : 'cortical';
  const spatialQueryPoint = surface === 'subcortical'
    ? applyBrainShiftToQueryPoint(point3, state.brainShift)
    : point3;
  const mode = stimEvent.mode ?? state.stimulator?.mode ?? 'penfield_60hz';
  const polarity = stimEvent.polarity ?? state.stimulator?.polarity ??
    (mode === 'taniguchi_hf' ? (surface === 'subcortical' ? 'cathodal' : 'anodal') : 'biphasic');
  const defaultPw = mode === 'taniguchi_hf' ? 500 : 1000;
  const pulseWidthUs = Number.isFinite(Number(stimEvent.pulseWidthUs ?? state.stimulator?.pulseWidthUs))
    ? Number(stimEvent.pulseWidthUs ?? state.stimulator?.pulseWidthUs)
    : defaultPw;
  const chargeFactor = pulseWidthUs / defaultPw;
  const amplitudeMa = Number.isFinite(Number(stimEvent.amplitudeMa))
    ? Number(stimEvent.amplitudeMa)
    : Number(state.stimulator?.amplitudeMa ?? 1.5);
  const effectiveAmpMa = mode === 'taniguchi_hf'
    ? amplitudeMa * (0.6 + 0.4 * chargeFactor)
    : amplitudeMa * (0.5 + 0.5 * chargeFactor);
  const activeTaskId = stimEvent.activeTaskId !== undefined ? stimEvent.activeTaskId : state.activeTaskId;
  const gyrusId = resolveGyrusId(scenario, point3, stimEvent.gyrusId ?? null);
  const currentTimeSec = Number(state.elapsedSec ?? 0);
  let rngState = normalizeSeed(state.rngState ?? state.seed ?? 1337);

  const wasAfterdischargeActive =
    state.simState === 'AFTERDISCHARGE' ||
    Boolean(stimEvent.startedFromAfterdischarge) ||
    state.complications?.activeAdStartedAtSec != null;

  // 1. Stimulating during active AFTERDISCHARGE without cold Ringer's irrigation -> Focal SEIZURE
  if (wasAfterdischargeActive) {
    const nextIrritability = clamp((state.corticalIrritability ?? 0) + 25, 0, 100);
    return {
      point3,
      durationSec,
      surface,
      mode,
      amplitudeMa,
      activeTaskId,
      gyrusId,
      rngState,
      nextSimState: 'SEIZURE',
      seizureTriggered: true,
      preventableSeizure: true,
      seizureReason: 'stimulated_during_afterdischarge',
      afterdischargeTriggered: false,
      invalidatedByAd: false,
      adProbability: 1.0,
      irritabilityDelta: nextIrritability - (state.corticalIrritability ?? 0),
      nextIrritability,
      timePenaltySec: SEIZURE_TIME_PENALTY_SEC,
      fatigueDelta: SEIZURE_FATIGUE_JUMP,
      deficitTriggered: false,
      deficitType: null,
      trueDeficit: 'normal',
      symptom: 'Focal motor/language seizure triggered by stimulating through active afterdischarges!',
      responseStatus: 'seizure',
      hitTractId: null,
      hitFraction: 0,
      hitMinDistanceMm: Infinity,
      mepReadout: null,
      falseNegative: null,
      probabilisticMiss: false,
      siteKey: findMatchingSiteKey(state.siteTrials, point3),
      siteTrialUpdate: null,
      taskAppropriate: true,
      meaningfulNegative: false,
      spatialElapsedMs: 0,
      spatialQueryPoint,
      intersectedTracts: {},
    };
  }

  let spatialElapsedMs = 0;
  let intersectedTracts = {};
  let mepReadout = null;
  let hitTractId = null;
  let hitFraction = 0;
  let hitMinDistanceMm = Infinity;
  let deficitTriggered = false;
  let deficitType = null;
  let symptom = null;
  let responseStatus = 'normal';
  let falseNegative = null;
  let probabilisticMiss = false;
  let reproducibilityProb = 0;
  let matchedTractThresholdMa = null;

  // 2a. Monopolar High-Frequency (Taniguchi train-of-5) CST Current-Distance Rule: 1 mA ≈ 1 mm
  if (mode === 'taniguchi_hf') {
    const motorIds = Object.entries(tractThresholds)
      .filter(([id, cfg]) => isMotorCstTract(id, cfg))
      .map(([id]) => id);
    if (motorIds.length === 0) {
      const fallbackCst = scenario.hemisphere === 'R' ? 'CST_R' : 'CST_L';
      if (spatialIndex?.hasTract?.(fallbackCst)) motorIds.push(fallbackCst);
    }

    let bestMotor = null;
    if (spatialIndex && motorIds.length > 0) {
      for (const cstId of motorIds) {
        const res = spatialIndex.queryNearestTract(spatialQueryPoint, cstId, Infinity);
        spatialElapsedMs += res.elapsedMs ?? 0;
        if (!bestMotor || res.minDistanceMm < bestMotor.minDistanceMm) {
          bestMotor = { tractId: cstId, ...res };
        }
      }
    }

    if (bestMotor && Number.isFinite(bestMotor.minDistanceMm)) {
      const minDistanceMm = bestMotor.minDistanceMm;
      const subcorticalAnodalPenalty = surface === 'subcortical' && polarity === 'anodal' ? 2.0 : 0;
      const effectiveThresholdMa = minDistanceMm + subcorticalAnodalPenalty;
      const estimatedThresholdMa = Math.max(0.5, Number(effectiveThresholdMa.toFixed(1)));
      const mepTriggered = effectiveThresholdMa <= effectiveAmpMa;
      const cfg = tractThresholds[bestMotor.tractId] ?? {};
      matchedTractThresholdMa = estimatedThresholdMa;
      const polarityCaution = subcorticalAnodalPenalty > 0
        ? 'Anodal (+) polarity subcortically raises CST threshold (+2 mA); use Cathodal (−) for 1 mA ≈ 1 mm subcortical PLIC mapping.'
        : null;
      const gradedSummary = mepTriggered
        ? `dMEP/MEP + at ${amplitudeMa.toFixed(1)} mA (est. <= ${amplitudeMa.toFixed(1)} mm to PLIC)`
        : `No MEP at ${amplitudeMa.toFixed(1)} mA`;

      mepReadout = {
        tractId: bestMotor.tractId,
        label: cfg.label ?? bestMotor.tractId,
        minDistanceMm: Number(minDistanceMm.toFixed(2)),
        estimatedThresholdMa,
        amplitudeMa,
        polarity,
        polarityCaution,
        gradedSummary,
        mepTriggered,
        safetyMarginMm: Number(minDistanceMm.toFixed(2)),
        rule: '1 mA ≈ 1 mm (cathodal subcortical CST)',
      };
      intersectedTracts = {
        [bestMotor.tractId]: {
          hitStreamlines: bestMotor.hitStreamlines,
          totalStreamlines: bestMotor.totalStreamlines,
          fraction: bestMotor.fraction,
          minDistanceMm,
        },
      };

      if (mepTriggered) {
        hitTractId = bestMotor.tractId;
        hitFraction = bestMotor.fraction;
        hitMinDistanceMm = minDistanceMm;
        deficitTriggered = true;
        deficitType = cfg.deficitType ?? 'mep_twitch';
        symptom = cfg.symptom ?? `Positive MEP response at ${amplitudeMa.toFixed(1)} mA (~${minDistanceMm.toFixed(1)} mm to ${bestMotor.tractId})`;
        responseStatus = 'mep_twitch';
      }
    }
  } else {
    // 2b. Bipolar Ojemann DES (5 mm sphere of functional disruption, >=15% streamline intersection)
    if (spatialIndex) {
      const q = spatialIndex.querySphere(spatialQueryPoint, BIPOLAR_SPHERE_RADIUS_MM);
      spatialElapsedMs = q.elapsedMs ?? 0;
      intersectedTracts = q.tracts ?? {};
    }

    const trackedIds = Object.keys(tractThresholds);
    const candidateEntries = [];

    for (const [tractId, hit] of Object.entries(intersectedTracts)) {
      if (trackedIds.length > 0 && !(tractId in tractThresholds)) continue;
      const cfg = tractThresholds[tractId] ?? {
        label: tractId,
        thresholdMa: 2.0,
        validTasks: [],
        deficitType: 'speech_arrest',
        symptom: `Functional disruption of ${tractId}`,
        critical: true,
      };
      const minFrac = minFractionForTract(tractId, cfg);
      const thresholdMa = Number(cfg.thresholdMa ?? 2.0);
      if (hit.fraction >= minFrac && effectiveAmpMa >= thresholdMa) {
        candidateEntries.push({
          tractId,
          cfg,
          hit,
          minFrac,
          thresholdMa,
          taskValid: isTaskValidForTract(cfg, activeTaskId),
        });
      }
    }

    candidateEntries.sort((a, b) => {
      if (a.taskValid !== b.taskValid) return a.taskValid ? -1 : 1;
      if (b.hit.fraction !== a.hit.fraction) return b.hit.fraction - a.hit.fraction;
      return a.hit.minDistanceMm - b.hit.minDistanceMm;
    });

    const chosen = candidateEntries[0] ?? null;
    if (chosen) {
      hitTractId = chosen.tractId;
      hitFraction = chosen.hit.fraction;
      hitMinDistanceMm = chosen.hit.minDistanceMm;
      matchedTractThresholdMa = chosen.thresholdMa;

      if (!chosen.taskValid) {
        // Rule (d): Wrong DuLIP task -> Silent clinical response + False Negative audit record
        deficitTriggered = false;
        deficitType = null;
        symptom = null;
        responseStatus = 'normal';
        falseNegative = {
          timeSec: currentTimeSec,
          point3,
          surface,
          amplitudeMa,
          tractId: chosen.tractId,
          tractLabel: chosen.cfg.label ?? chosen.tractId,
          fraction: Number(chosen.hit.fraction.toFixed(3)),
          minDistanceMm: Number(chosen.hit.minDistanceMm.toFixed(2)),
          activeTaskId,
          validTasks: [...(chosen.cfg.validTasks ?? [])],
          expectedDeficitType: chosen.cfg.deficitType ?? 'functional_deficit',
          expectedSymptom: chosen.cfg.symptom ?? `Disruption of ${chosen.tractId}`,
          reason: `Stimulated ${chosen.cfg.label ?? chosen.tractId} (${Math.round(chosen.hit.fraction * 100)}% streamlines) during incompatible task "${taskLabel(activeTaskId)}"; requires ${(chosen.cfg.validTasks ?? []).map(taskLabel).join(' or ')}.`,
        };
      } else {
        // Rule (b): 80-90% deterministic probabilistic reproducibility via seeded Mulberry32 PRNG
        reproducibilityProb = clamp(
          0.80 + Math.max(0, (chosen.hit.fraction - chosen.minFrac) * 0.25),
          0.80,
          0.90
        );
        const roll = nextRandom(rngState);
        rngState = roll.rngState;
        if (roll.value < reproducibilityProb) {
          deficitTriggered = true;
          const rawDeficit = chosen.cfg.deficitType ?? 'speech_arrest';
          const bipolarOnCst = isMotorCstTract(chosen.tractId, chosen.cfg) || rawDeficit === 'mep_twitch';
          deficitType = bipolarOnCst ? 'motor_arrest' : rawDeficit;
          symptom = bipolarOnCst
            ? 'Involuntary rhythmic clonic twitching / motor arrest of contralateral hand (60 Hz bipolar CST)'
            : (chosen.cfg.symptom ?? `Disruption of ${chosen.cfg.label ?? chosen.tractId}`);
          responseStatus = deficitType;
        } else {
          probabilisticMiss = true;
          deficitTriggered = false;
          responseStatus = 'normal';
        }
      }
    }
  }

  // 3. Cortical Irritability & Afterdischarge (AD) probability (evaluated before site confirmation!)
  const seizureThresholdMa = Number(scenario.seizure_threshold_ma ?? 6.0);
  const workingCeiling = (state.calibration?.workingThresholdMa ?? seizureThresholdMa) + 0.5;
  const refThresholdMa = matchedTractThresholdMa != null
    ? Math.min(seizureThresholdMa, matchedTractThresholdMa)
    : seizureThresholdMa;
  const exceededThresholdByOver2Ma = (amplitudeMa - refThresholdMa) >= 2.0;
  const aboveSeizureThreshold = amplitudeMa > seizureThresholdMa;
  const repeatHitCount = countRecentRepeatHits(state.stimHistory, point3, gyrusId, currentTimeSec);

  let irritabilityDelta = 0;
  let adProbability = 0;

  if (mode === 'taniguchi_hf') {
    // Raabe 2014 / Szelenyi 2007: HF Train-of-5 (~10-20 ms) has ~1.5% AD risk; no >4 s duration penalty
    if (amplitudeMa > 12) irritabilityDelta = 2 * chargeFactor;
    else if (chargeFactor > 1.2) irritabilityDelta = 2 * (chargeFactor - 1);
    const baseHfAd = amplitudeMa > 12 ? 0.035 : amplitudeMa > 8 ? 0.012 : 0.005;
    const capHfAd = amplitudeMa > 12 ? 0.04 : 0.015;
    adProbability = clamp(baseHfAd * chargeFactor, 0, chargeFactor > 1.0 ? capHfAd * chargeFactor : capHfAd);
  } else {
    const durationExcessSec = Math.max(0, durationSec - 4.0);
    // Exempt first 3 trials at one site at/below workingThreshold+0.5 from repeat-gyrus AD spike (true 2/3 verification!)
    const repeatRisk = repeatHitCount >= 3 || (repeatHitCount >= 2 && amplitudeMa > workingCeiling);

    irritabilityDelta = 4 * chargeFactor;
    if (durationExcessSec > 0) {
      irritabilityDelta += (18 + durationExcessSec * 12) * chargeFactor;
    }
    if (exceededThresholdByOver2Ma || aboveSeizureThreshold) {
      const excessMa = Math.max(amplitudeMa - seizureThresholdMa, amplitudeMa - refThresholdMa - 2);
      irritabilityDelta += (16 + Math.max(0, excessMa) * 8) * chargeFactor;
    }
    if (repeatRisk) {
      irritabilityDelta += 12 * Math.max(1, repeatHitCount - 2) * chargeFactor;
    }

    const previewIrr = clamp((state.corticalIrritability ?? 0) + irritabilityDelta, 0, 100);
    const hasProvocation =
      durationExcessSec > 0 ||
      exceededThresholdByOver2Ma ||
      aboveSeizureThreshold ||
      repeatRisk ||
      previewIrr >= 45;

    if (hasProvocation) {
      if (durationExcessSec > 0) {
        adProbability += (0.55 + Math.min(0.45, durationExcessSec * 0.20)) * chargeFactor;
      }
      if (exceededThresholdByOver2Ma || aboveSeizureThreshold) {
        const excessMa = Math.max(0, amplitudeMa - seizureThresholdMa, amplitudeMa - refThresholdMa - 2);
        adProbability += (0.45 + excessMa * 0.15) * chargeFactor;
      }
      if (repeatRisk) {
        adProbability += 0.22 * Math.max(1, repeatHitCount - 2) * chargeFactor;
      }
      if (previewIrr >= 45) {
        adProbability += ((previewIrr - 40) / 100) * chargeFactor;
      }
      adProbability = clamp(adProbability, 0, 1);
    }
  }

  const nextIrritability = clamp((state.corticalIrritability ?? 0) + irritabilityDelta, 0, 100);
  let afterdischargeTriggered = false;
  if (adProbability > 0) {
    const adRoll = nextRandom(rngState);
    rngState = adRoll.rngState;
    afterdischargeTriggered = adRoll.value < adProbability;
  }

  // 4. Per-site trial tracking (true 2/3 over last 3 trials; DISCARDED if AD triggered!)
  const invalidatedByAd = afterdischargeTriggered;
  const siteKey = findMatchingSiteKey(state.siteTrials, point3);
  const prevSite = state.siteTrials?.[siteKey];
  const prevRecent = Array.isArray(prevSite?.recentOutcomes) ? prevSite.recentOutcomes : [];
  const nextRecent = invalidatedByAd ? prevRecent : [...prevRecent, Boolean(deficitTriggered)].slice(-3);
  const recentPositives = nextRecent.filter(Boolean).length;
  const totalTrials = (prevSite?.totalTrials ?? 0) + (invalidatedByAd ? 0 : 1);
  const positiveTrials = (prevSite?.positiveTrials ?? 0) + (!invalidatedByAd && deficitTriggered ? 1 : 0);
  const confirmed = nextRecent.length >= CONFIRMATION_POSITIVE_TRIALS &&
    recentPositives >= CONFIRMATION_POSITIVE_TRIALS &&
    (recentPositives / nextRecent.length) >= (2 / 3);
  const siteTrialUpdate = invalidatedByAd
    ? null
    : {
        siteKey,
        center: prevSite?.center ?? point3,
        tractId: deficitTriggered ? hitTractId : (prevSite?.tractId ?? hitTractId ?? null),
        deficitType: deficitTriggered ? deficitType : (prevSite?.deficitType ?? null),
        totalTrials,
        positiveTrials,
        recentOutcomes: nextRecent,
        confirmed,
        lastTimeSec: currentTimeSec + durationSec,
      };

  // 5. Task appropriateness & meaningful negative classification (for debrief scoring)
  let taskAppropriate = true;
  if (falseNegative) {
    taskAppropriate = false;
  } else if (mode === 'penfield_60hz' && spatialIndex) {
    const nearby = spatialIndex.queryAllDistances(spatialQueryPoint, 10);
    const nearbyTracked = nearby.filter((n) => {
      const cfg = tractThresholds[n.tractId];
      return cfg && !isMotorCstTract(n.tractId, cfg) && Array.isArray(cfg.validTasks) && cfg.validTasks.length > 0;
    });
    if (nearbyTracked.length > 0) {
      taskAppropriate = nearbyTracked.some((n) => isTaskValidForTract(tractThresholds[n.tractId], activeTaskId));
    }
  }

  const tumorCenter = scenario?.tumor_mesh?.center;
  const tumorRadius = Number(scenario?.tumor_mesh?.radiusMm ?? 15);
  const inSurgicalCorridor = tumorCenter
    ? dist3(normalizePoint3(tumorCenter), point3) <= tumorRadius + 18
    : true;
  const meaningfulNegative = !deficitTriggered && !falseNegative && inSurgicalCorridor && totalTrials <= 2;

  const nextSimState = afterdischargeTriggered ? 'AFTERDISCHARGE' : 'RESPONSE_WINDOW';
  const trueDeficit = deficitTriggered && DEFICIT_TYPES.includes(deficitType)
    ? deficitType
    : deficitTriggered
      ? (deficitType ?? 'speech_arrest')
      : 'normal';

  return {
    point3,
    spatialQueryPoint,
    durationSec,
    surface,
    mode,
    polarity,
    amplitudeMa,
    activeTaskId,
    gyrusId,
    rngState,
    nextSimState,
    seizureTriggered: false,
    preventableSeizure: false,
    seizureReason: null,
    afterdischargeTriggered,
    invalidatedByAd,
    adProbability: Number(adProbability.toFixed(3)),
    irritabilityDelta: Number((nextIrritability - (state.corticalIrritability ?? 0)).toFixed(2)),
    nextIrritability: Number(nextIrritability.toFixed(2)),
    timePenaltySec: 0,
    fatigueDelta: Number((durationSec * (scenario.patient_profile?.fatigueRate ?? 0.05) + (afterdischargeTriggered ? 4 : 0)).toFixed(2)),
    deficitTriggered,
    deficitType,
    trueDeficit,
    symptom,
    responseStatus,
    hitTractId,
    hitFraction: Number(hitFraction.toFixed(4)),
    hitMinDistanceMm: Number.isFinite(hitMinDistanceMm) ? Number(hitMinDistanceMm.toFixed(2)) : Infinity,
    reproducibilityProb: Number(reproducibilityProb.toFixed(3)),
    probabilisticMiss,
    mepReadout,
    falseNegative,
    siteKey,
    siteTrialUpdate,
    repeatHitCount,
    taskAppropriate,
    meaningfulNegative,
    spatialElapsedMs: Number(spatialElapsedMs.toFixed(3)),
    intersectedTracts,
  };
}
