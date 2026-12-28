// Subcortical resection step evaluation: 5 mm voxel aspiration, cumulative tract
// streamline transection, progressive brain shift, and continuous MEP/speech surveillance.
// Pure browser-native ESM; zero DOM dependencies.

import { normalizePoint3 } from './sim_spatial.js';
import {
  CRITICAL_TRANSECTION_LIMIT,
  dist3,
  clamp,
  computeBrainShift,
  applyBrainShiftToQueryPoint,
  isMotorCstTract,
  isTaskValidForTract,
} from './sim_neurophys_core.js';

const CAUTERY_RECOVERY_CEILING_PCT = 80;

export const BASELINE_PERFORATOR_ISCHEMIA = Object.freeze({
  active: false,
  mapBoostActive: false,
  mapMmHg: 75,
  nadirPct: 100,
  resectionPaused: false,
  unaddressedSteps: 0,
  recoveryCeilingPct: 100,
});

export function getPerforatorIschemia(state) {
  if (state.perforatorIschemia) return state.perforatorIschemia;
  const pct = state.monitoring?.mepAmplitudePct ?? 100;
  return { ...BASELINE_PERFORATOR_ISCHEMIA, active: Boolean(state.monitoring?.ischemiaAlarm) || pct <= 50, nadirPct: pct };
}

function updateMep(monitoring, pct, timeSec, ischemiaActive) {
  return {
    ...monitoring,
    mepAmplitudePct: pct,
    mepStatus: pct <= 50 ? 'critical' : pct < 80 ? 'warning' : 'stable',
    ischemiaAlarm: ischemiaActive && pct <= 50,
    mepHistory: [...(monitoring.mepHistory ?? []), { timeSec, pct }],
  };
}

export function triggerPerforatorIschemia(state) {
  const ischemia = getPerforatorIschemia(state);
  const pct = state.monitoring.mepAmplitudePct * 0.5;
  return {
    monitoring: updateMep(state.monitoring, pct, state.elapsedSec, true),
    perforatorIschemia: {
      ...ischemia,
      active: true,
      nadirPct: Math.min(ischemia.nadirPct, pct),
      recoveryCeilingPct: Math.min(ischemia.recoveryCeilingPct, CAUTERY_RECOVERY_CEILING_PCT),
    },
  };
}

export function advancePerfusion(state, deltaSec, timeSec) {
  const ischemia = getPerforatorIschemia(state);
  if (state.stage !== 'SUBCORTICAL_RESECTION' || !ischemia.active) return null;
  const currentPct = state.monitoring.mepAmplitudePct;
  const ceiling = ischemia.recoveryCeilingPct;
  const recoveryRate = ischemia.mapBoostActive ? 6 : 2;
  const nextPct = Number((ischemia.resectionPaused
    ? Math.min(ceiling, currentPct + deltaSec * recoveryRate)
    : Math.max(Math.min(15, currentPct), currentPct - deltaSec * 0.5)).toFixed(2));
  // A structurally injured tract may stabilize below baseline.
  const recovered = ischemia.resectionPaused && nextPct >= ceiling;
  return {
    recovered,
    monitoring: nextPct !== currentPct || recovered
      ? updateMep(state.monitoring, nextPct, timeSec, !recovered)
      : state.monitoring,
    perforatorIschemia: {
      ...ischemia,
      active: !recovered,
      // Pressure support is weaned once the dMEP has stabilized.
      mapBoostActive: ischemia.mapBoostActive && !recovered,
      mapMmHg: recovered ? BASELINE_PERFORATOR_ISCHEMIA.mapMmHg : ischemia.mapMmHg,
      resectionPaused: ischemia.resectionPaused && !recovered,
      nadirPct: Math.min(ischemia.nadirPct, nextPct),
    },
  };
}

/**
 * Evaluate a single 5 mm subcortical tumor resection step.
 * Removes tumor voxels within radiusMm, updates cumulative unique streamline transection
 * exposure, progressive brain shift, and continuous MEP/speech surveillance.
 */
export function evaluateResectionStep(state, point3, radiusMm = 5, spatialIndex = null) {
  const pt = normalizePoint3(point3);
  const r = Number.isFinite(Number(radiusMm)) && Number(radiusMm) > 0 ? Number(radiusMm) : 5;
  const r2 = r * r;
  const voxels = state.voxels ?? [];
  const resectedSet = new Set(state.resectedVoxelIds ?? []);

  const removedIds = [];
  for (let i = 0; i < voxels.length; i++) {
    const v = voxels[i];
    if (resectedSet.has(v.id)) continue;
    const dx = v.x - pt[0];
    const dy = v.y - pt[1];
    const dz = v.z - pt[2];
    if (dx * dx + dy * dy + dz * dz <= r2) {
      removedIds.push(v.id);
      resectedSet.add(v.id);
    }
  }

  if (removedIds.length === 0) {
    const existingEor = voxels.length > 0
      ? Number((((state.resectedVoxelIds ?? []).length / voxels.length) * 100).toFixed(1))
      : 0;
    return {
      point3: pt,
      shiftedPoint: applyBrainShiftToQueryPoint(pt, state.brainShift),
      radiusMm: r,
      noTumorHit: true,
      message: 'No tumor voxels at this site — position aspirator inside the lesion cavity',
      removedIds: [],
      removedCount: 0,
      nextResectedVoxelIds: [...(state.resectedVoxelIds ?? [])],
      eorPercent: existingEor,
      nextBrainShift: state.brainShift ?? { magnitudeMm: 0, vectorMm: [0, 0, 0] },
      nextMonitoring: state.monitoring ?? {
        modality: 'dMEP_strip',
        mepAmplitudePct: 100,
        mepStatus: 'stable',
        ischemiaAlarm: false,
        continuousSpeechStatus: 'fluent',
        mepHistory: [{ timeSec: 0, pct: 100 }],
      },
      nextTractDamage: state.tractDamage ?? {},
      tractExposures: [],
      criticalBreaches: [],
      taskAppropriate: true,
      nearbyTractIds: [],
      spatialElapsedMs: 0,
    };
  }

  const nextResectedVoxelIds = [...(state.resectedVoxelIds ?? []), ...removedIds];
  const eorFraction = voxels.length > 0 ? nextResectedVoxelIds.length / voxels.length : 0;
  const eorPercent = Number((eorFraction * 100).toFixed(1));
  const nextBrainShift = computeBrainShift(state.scenario, eorFraction);
  const shiftedPt = applyBrainShiftToQueryPoint(pt, state.brainShift);

  // Update cumulative tract transection exposure
  const tractThresholds = state.scenario?.tract_thresholds ?? {};
  const trackedIds = Object.keys(tractThresholds);
  const nextTractDamage = {};
  for (const [id, entry] of Object.entries(state.tractDamage ?? {})) {
    nextTractDamage[id] = {
      ...entry,
      cutStreamlines: [...(entry.cutStreamlines ?? [])],
    };
  }

  const tractExposures = [];
  const criticalBreaches = [];
  let spatialElapsedMs = 0;

  if (spatialIndex) {
    const q = spatialIndex.querySphere(shiftedPt, r);
    spatialElapsedMs = q.elapsedMs ?? 0;

    for (const [tractId, hit] of Object.entries(q.tracts ?? {})) {
      if (trackedIds.length > 0 && !(tractId in tractThresholds)) continue;
      const cfg = tractThresholds[tractId] ?? { label: tractId, critical: true };
      const prev = nextTractDamage[tractId];
      const prevFraction = prev?.fraction ?? 0;
      const totalStreamlines = hit.totalStreamlines || prev?.totalStreamlines || 0;

      let cutStreamlines;
      let fraction;
      if (Array.isArray(hit.hitStreamlineIndices) && hit.hitStreamlineIndices.length > 0 && totalStreamlines > 0) {
        const unionSet = new Set(prev?.cutStreamlines ?? []);
        for (const idx of hit.hitStreamlineIndices) unionSet.add(idx);
        cutStreamlines = Array.from(unionSet).sort((a, b) => a - b);
        fraction = cutStreamlines.length / totalStreamlines;
      } else {
        cutStreamlines = prev?.cutStreamlines ?? [];
        fraction = Math.min(1, Math.max(prevFraction, hit.fraction ?? 0));
      }

      const critical = cfg.critical !== false;
      const breached20Pct = fraction > CRITICAL_TRANSECTION_LIMIT;
      nextTractDamage[tractId] = {
        tractId,
        label: cfg.label ?? tractId,
        critical,
        cutStreamlines,
        cutCount: cutStreamlines.length || Math.round(fraction * totalStreamlines),
        totalStreamlines,
        fraction: Number(fraction.toFixed(4)),
        percent: Number((fraction * 100).toFixed(1)),
        minDistanceMm: Number(Math.min(prev?.minDistanceMm ?? Infinity, hit.minDistanceMm ?? Infinity).toFixed(2)),
        breached20Pct,
      };

      tractExposures.push({
        tractId,
        label: cfg.label ?? tractId,
        stepFraction: Number((hit.fraction ?? 0).toFixed(4)),
        cumulativeFraction: Number(fraction.toFixed(4)),
        cumulativePercent: Number((fraction * 100).toFixed(1)),
        minDistanceMm: Number((hit.minDistanceMm ?? 0).toFixed(2)),
        critical,
        breached20Pct,
      });

      if (critical && breached20Pct && prevFraction <= CRITICAL_TRANSECTION_LIMIT) {
        criticalBreaches.push({
          tractId,
          label: cfg.label ?? tractId,
          percent: Number((fraction * 100).toFixed(1)),
        });
      }
    }
  }

  // Evaluate whether active task matches eloquent tracts bordering this resection site
  let taskAppropriate = true;
  const nearbyTractIds = [];
  let nearestMotorDistMm = Infinity;
  let maxCstDamageFraction = 0;
  let nearestNonMotorDistMm = Infinity;
  let maxNonMotorDamageFraction = 0;

  if (spatialIndex && trackedIds.length > 0) {
    const nearby = spatialIndex.queryAllDistances(shiftedPt, 12);
    const nearbyNonMotor = [];
    for (const n of nearby) {
      const cfg = tractThresholds[n.tractId];
      if (!cfg) continue;
      nearbyTractIds.push(n.tractId);
      if (isMotorCstTract(n.tractId, cfg)) {
        if (n.minDistanceMm < nearestMotorDistMm) nearestMotorDistMm = n.minDistanceMm;
      } else {
        if (n.minDistanceMm < nearestNonMotorDistMm) nearestNonMotorDistMm = n.minDistanceMm;
        if (Array.isArray(cfg.validTasks) && cfg.validTasks.length > 0) {
          nearbyNonMotor.push({ tractId: n.tractId, cfg });
        }
      }
    }
    if (nearbyNonMotor.length > 0) {
      taskAppropriate = nearbyNonMotor.some(({ cfg }) => isTaskValidForTract(cfg, state.activeTaskId));
    }

    const motorIds = Object.entries(tractThresholds)
      .filter(([id, cfg]) => isMotorCstTract(id, cfg))
      .map(([id]) => id);
    for (const cstId of motorIds) {
      const dmg = nextTractDamage[cstId]?.fraction ?? 0;
      if (dmg > maxCstDamageFraction) maxCstDamageFraction = dmg;
      if (typeof spatialIndex.queryNearestTract === 'function') {
        const res = spatialIndex.queryNearestTract(shiftedPt, cstId, Infinity);
        if (Number.isFinite(res.minDistanceMm) && res.minDistanceMm < nearestMotorDistMm) {
          nearestMotorDistMm = res.minDistanceMm;
        }
      }
    }
  }

  for (const [id, cfg] of Object.entries(tractThresholds)) {
    const dmg = nextTractDamage[id]?.fraction ?? 0;
    if (isMotorCstTract(id, cfg)) {
      if (dmg > maxCstDamageFraction) maxCstDamageFraction = dmg;
    } else if (dmg > maxNonMotorDamageFraction) {
      maxNonMotorDamageFraction = dmg;
    }
  }

  // Continuous MEP & Unpaced Speech Monitoring update
  const prevMonitoring = state.monitoring ?? {
    mepAmplitudePct: 100,
    mepStatus: 'stable',
    continuousSpeechStatus: 'fluent',
    mepHistory: [{ timeSec: 0, pct: 100 }],
  };

  let mepAmplitudePct;
  const structuralCeiling = Math.max(25, Math.round(100 - maxCstDamageFraction * 180));
  const recoveryCeilingPct = state.hemostasis?.perforatorCauterized
    ? Math.min(structuralCeiling, CAUTERY_RECOVERY_CEILING_PCT)
    : structuralCeiling;
  const newMotorDamage = tractExposures.some(({ tractId, cumulativeFraction }) =>
    isMotorCstTract(tractId, tractThresholds[tractId]) &&
    cumulativeFraction > (state.tractDamage?.[tractId]?.fraction ?? 0)
  );
  const newPerfusionRisk = nearestMotorDistMm < 3.0 || (maxCstDamageFraction > 0.05 && newMotorDamage);
  if (newPerfusionRisk) {
    const distDrop = nearestMotorDistMm < 3.0 ? (3.0 - nearestMotorDistMm) * 6 : 0;
    const dmgDrop = maxCstDamageFraction * 55;
    mepAmplitudePct = Math.round(clamp(48 - distDrop - dmgDrop, 25, 48));
  } else if (nearestMotorDistMm < 5.0) {
    mepAmplitudePct = Math.round(clamp(58 + ((nearestMotorDistMm - 3.0) / 2.0) * 20, 58, 78));
  } else if (nearestMotorDistMm < 8.0) {
    mepAmplitudePct = Math.round(clamp(82 + ((nearestMotorDistMm - 5.0) / 3.0) * 10, 82, 92));
  } else {
    mepAmplitudePct = Math.max(92, prevMonitoring.mepAmplitudePct ?? 100);
  }
  mepAmplitudePct = Math.min(recoveryCeilingPct, mepAmplitudePct);

  const ischemia = getPerforatorIschemia(state);
  const continuedDuringAlarm = ischemia.active && !ischemia.resectionPaused;
  if (continuedDuringAlarm) {
    mepAmplitudePct = Math.min(mepAmplitudePct, Math.max(Math.min(15, prevMonitoring.mepAmplitudePct), prevMonitoring.mepAmplitudePct - 8));
  }
  const nextIschemia = {
    ...ischemia,
    active: ischemia.active || (newPerfusionRisk && mepAmplitudePct <= 50),
    nadirPct: Math.min(ischemia.nadirPct, mepAmplitudePct),
    unaddressedSteps: ischemia.unaddressedSteps + Number(continuedDuringAlarm),
    recoveryCeilingPct,
  };

  const currentTimeSec = Number(state.elapsedSec ?? 0);
  const recentValidMappingNear = (state.stimHistory ?? []).some(
    (s) =>
      s.taskAppropriate !== false &&
      !s.stateConfound &&
      currentTimeSec - (s.timeSec ?? 0) <= 180 &&
      Array.isArray(s.point3) &&
      dist3(s.point3, pt) <= 12
  );
  let continuousSpeechStatus = 'fluent';
  if (maxNonMotorDamageFraction > 0.15 || (nearestNonMotorDistMm < 2.5 && !recentValidMappingNear)) {
    continuousSpeechStatus = 'degrading';
  } else if (nearestNonMotorDistMm < 4.0 && (!recentValidMappingNear || !taskAppropriate)) {
    continuousSpeechStatus = 'hesitant';
  }

  const nextMonitoring = {
    ...updateMep(prevMonitoring, mepAmplitudePct, currentTimeSec, nextIschemia.active),
    modality: 'dMEP_strip',
    continuousSpeechStatus,
    nearestMotorDistMm: Number.isFinite(nearestMotorDistMm) ? Number(nearestMotorDistMm.toFixed(2)) : null,
  };

  return {
    point3: pt,
    shiftedPoint: shiftedPt,
    radiusMm: r,
    removedIds,
    removedCount: removedIds.length,
    nextResectedVoxelIds,
    eorPercent,
    nextBrainShift,
    nextMonitoring,
    nextIschemia,
    nextTractDamage,
    tractExposures,
    criticalBreaches,
    taskAppropriate,
    nearbyTractIds,
    spatialElapsedMs: Number(spatialElapsedMs.toFixed(3)),
  };
}
