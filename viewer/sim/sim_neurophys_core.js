// Shared stimulation parameters, neurophysiological rules, PRNG, and brain shift helpers.
// Zero DOM dependencies.

import { normalizePoint3 } from './sim_spatial.js';
import { DULIP_TASKS } from './sim_dulip.js';

export const STIM_CURRENT_LIMITS_MA = Object.freeze({
  penfield_60hz: Object.freeze({ min: 1, max: 6 }),
  taniguchi_hf: Object.freeze({ min: 0, max: 20 }),
});

export function normalizeHfIsiMs(value) {
  return Number(value) === 2 ? 2 : 4;
}

// Simulator footprint for LF bipolar DES. The 5 mm tip spacing is a separate measure.
export function bipolarSpreadMm(currentMa, pulseWidthUs = 1000) {
  const effectiveAmpMa = currentMa * (0.5 + 0.5 * pulseWidthUs / 1000);
  return Math.max(3.5, Math.min(7.5, 3.5 + (effectiveAmpMa - 1.0) * 0.65));
}

export const BIPOLAR_SPHERE_RADIUS_MM = 5;
export const BIPOLAR_MIN_FRACTION = 0.15;
export const COMMISSURAL_MIN_FRACTION = 0.005;
export const SEIZURE_TIME_PENALTY_SEC = 600; // 10 minutes of awake window lost
export const SEIZURE_FATIGUE_JUMP = 25;
export const CONFIRMATION_POSITIVE_TRIALS = 2; // 2/3 positive trials confirms a site
export const CRITICAL_TRANSECTION_LIMIT = 0.20; // For backward-compatible log fields only.
export const SITE_CLUSTER_RADIUS_MM = 5.5;
export const REPEAT_HIT_RADIUS_MM = 8.0;
export const REPEAT_HIT_WINDOW_SEC = 60;
export const MAX_BRAIN_SHIFT_MM = 3.5;

export const DEFICIT_TYPES = Object.freeze([
  'speech_arrest',
  'semantic_paraphasia',
  'phonological_paraphasia',
  'articulatory_slur',
  'anomia',
  'reading_error',
  'sensory_paresthesia',
  'neglect_shift',
  'motor_arrest',
  'visual_miss',
  'mep_twitch',
  'normal',
]);

export const DEFAULT_TASK_TIME_COSTS = Object.freeze({
  counting: 40,
  do80_naming: 75,
  pptt_semantic: 75,
  repetition_phonological: 65,
  finger_tapping: 50,
  double_task: 95,
  line_bisection: 60,
  visual_field_naming: 65,
  reading_aloud: 65,
});

/**
 * Compute intraoperative mapping-cycle budget cost.
 * When 'double_task' (95 s) is selected, standalone 'do80_naming' (75 s) and
 * 'finger_tapping' (50 s) are excluded from being double-charged (replaces #2 + #5, saving 30 s).
 */
export function computeEffectiveBatteryCost(taskIds, taskCosts = DEFAULT_TASK_TIME_COSTS) {
  const uniqueIds = [...new Set(Array.isArray(taskIds) ? taskIds : [])];
  const costs = taskCosts && typeof taskCosts === 'object' ? taskCosts : DEFAULT_TASK_TIME_COSTS;
  const costOf = (id) => Number(costs[id]) || 180;
  const rawCostSec = uniqueIds.reduce((sum, id) => sum + costOf(id), 0);
  const hasDouble = uniqueIds.includes('double_task');
  let mergeSavingsSec = 0;
  if (hasDouble) {
    if (uniqueIds.includes('do80_naming')) mergeSavingsSec += costOf('do80_naming');
    if (uniqueIds.includes('finger_tapping')) mergeSavingsSec += costOf('finger_tapping');
  }
  const effectiveCostSec = Math.max(0, rawCostSec - mergeSavingsSec);
  return { rawCostSec, mergeSavingsSec, effectiveCostSec };
}

/** Normalize any numeric/string seed into an unsigned 32-bit integer. */
export function normalizeSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return (seed >>> 0) || 1;
  }
  if (typeof seed === 'string' && seed.length > 0) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h || 1;
  }
  return 1337;
}

/**
 * Pure Mulberry32 step: given a uint32 state, returns { value in [0, 1), rngState }.
 * Keeps the PRNG completely pure and JSON-serializable inside FSM state.
 */
export function nextRandom(rngState) {
  const nextState = ((rngState >>> 0) + 0x6D2B79F5) >>> 0;
  let t = nextState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, rngState: nextState };
}

/** Stateful convenience wrapper around pure Mulberry32 for external callers/tests. */
export function createSeededRng(seed = 1337) {
  let s = normalizeSeed(seed);
  return function rng() {
    const out = nextRandom(s);
    s = out.rngState;
    return out.value;
  };
}

export function dist3(a, b) {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Progressive intraoperative brain shift as tumor cavity is evacuated (0 -> 3.5 mm).
 * Direction is inward toward midline and inferior/posterior: [-sign(cx)*0.55, -0.35, -0.75] normalized.
 */
export function computeBrainShift(scenario, eorFraction = 0) {
  const frac = clamp(Number(eorFraction) || 0, 0, 1);
  if (frac <= 0) {
    return { magnitudeMm: 0, vectorMm: [0, 0, 0] };
  }
  const cx = Number(scenario?.tumor_mesh?.center?.[0]);
  const signCx = Number.isFinite(cx) && cx !== 0
    ? (cx > 0 ? 1 : -1)
    : (scenario?.hemisphere === 'R' ? 1 : -1);
  const rx = -signCx * 0.55;
  const ry = -0.35;
  const rz = -0.75;
  const len = Math.hypot(rx, ry, rz) || 1;
  const magnitudeMm = Number((MAX_BRAIN_SHIFT_MM * frac).toFixed(3));
  const vectorMm = [
    Number(((rx / len) * magnitudeMm).toFixed(3)),
    Number(((ry / len) * magnitudeMm).toFixed(3)),
    Number(((rz / len) * magnitudeMm).toFixed(3)),
  ];
  return { magnitudeMm, vectorMm };
}

/**
 * Transform a world probe point into pre-op atlas space by subtracting current brain shift vector.
 * True tracts drift by +vectorMm in world space, so distance(P, T + V) == distance(P - V, T).
 */
export function applyBrainShiftToQueryPoint(point3, brainShift) {
  const vec = brainShift?.vectorMm;
  if (!Array.isArray(vec) || vec.length < 3 || (!vec[0] && !vec[1] && !vec[2])) {
    return point3;
  }
  return [
    point3[0] - (Number(vec[0]) || 0),
    point3[1] - (Number(vec[1]) || 0),
    point3[2] - (Number(vec[2]) || 0),
  ];
}

export function isMotorCstTract(tractId, cfg) {
  return Boolean(cfg?.monopolarMotor) || /^CST(_[LR])?$/.test(tractId);
}

export function minFractionForTract(tractId, cfg) {
  if (typeof cfg?.minFraction === 'number' && Number.isFinite(cfg.minFraction)) {
    return cfg.minFraction;
  }
  // Whole-brain corpus callosum spans both hemispheres; a 5 mm focal sphere near SMA hits ~8-12%
  if (tractId === 'CC') return COMMISSURAL_MIN_FRACTION;
  return BIPOLAR_MIN_FRACTION;
}

export function isTaskValidForTract(cfg, taskId) {
  if (!cfg || !Array.isArray(cfg.validTasks) || cfg.validTasks.length === 0) return true;
  if (!taskId) return false;
  return cfg.validTasks.includes(taskId);
}

// Fictional low-threshold patches, constrained to cortical contacts. A patch
// responds when the LF footprint overlaps it. Neither its extent nor its
// threshold is inferred from the reference tractography or a parcel name.
export const CORTICAL_TASK_THRESHOLD_MA = 1.5;

export function matchCorticalTask(sites, point3, task, spreadMm) {
  const reachMm = 3.5 + spreadMm;
  let best = null;
  for (const site of sites) {
    const distance = dist3(point3, site.point);
    if (distance > reachMm) continue;
    const deficit = Object.hasOwn(site.responses, task) ? site.responses[task] : null;
    if (best?.deficit && !deficit) continue;
    if (best && Boolean(deficit) === Boolean(best.deficit) && distance >= best.distance) continue;
    best = { site, deficit, distance, probability: 0.90 - 0.10 * distance / reachMm };
  }
  return best;
}

export function findMatchingSiteKey(siteTrials, point3) {
  if (siteTrials && typeof siteTrials === 'object') {
    let bestKey = null;
    let bestDist = Infinity;
    for (const [key, entry] of Object.entries(siteTrials)) {
      if (!entry?.center) continue;
      const d = dist3(entry.center, point3);
      if (d <= SITE_CLUSTER_RADIUS_MM && d < bestDist) {
        bestDist = d;
        bestKey = key;
      }
    }
    if (bestKey) return bestKey;
  }
  const qx = Math.round(point3[0] / 5) * 5;
  const qy = Math.round(point3[1] / 5) * 5;
  const qz = Math.round(point3[2] / 5) * 5;
  return `site_${qx}_${qy}_${qz}`;
}

export function countRecentRepeatHits(stimHistory, point3, gyrusId, currentTimeSec) {
  if (!Array.isArray(stimHistory) || stimHistory.length === 0) return 0;
  let count = 0;
  for (let i = stimHistory.length - 1; i >= 0; i--) {
    const prev = stimHistory[i];
    if (currentTimeSec - prev.timeSec > REPEAT_HIT_WINDOW_SEC) break;
    const sameGyrus = Boolean(gyrusId && prev.gyrusId && prev.gyrusId === gyrusId);
    const nearPoint = Array.isArray(prev.point3) && dist3(prev.point3, point3) <= REPEAT_HIT_RADIUS_MM;
    if (sameGyrus || nearPoint) count++;
  }
  return count;
}

export function resolveGyrusId(scenario, point3, explicitGyrusId) {
  if (explicitGyrusId) return explicitGyrusId;
  const sites = scenario?.craniotomy_window?.exposedCorticalSites;
  if (!Array.isArray(sites)) return null;
  let best = null;
  let bestDist = 10;
  for (const s of sites) {
    if (!s?.point || !s?.gyrus) continue;
    const d = dist3(normalizePoint3(s.point), point3);
    if (d <= bestDist) {
      bestDist = d;
      best = s.gyrus;
    }
  }
  return best;
}

// HF motor mapping and single-train limitations. Values are simulator calibrations.
const LANGUAGE_OR_COGNITIVE_TASKS = new Set(DULIP_TASKS
  .filter(({ id }) => id !== 'finger_tapping')
  .map(({ id }) => id));
const LANGUAGE_OR_COGNITIVE_DEFICITS = new Set([
  'speech_arrest', 'semantic_paraphasia', 'phonological_paraphasia',
  'articulatory_slur', 'anomia', 'reading_error', 'neglect_shift',
]);

export function queryHfMotor(spatialIndex, point3, scenario) {
  const thresholds = scenario.tract_thresholds ?? {};
  const motorIds = Object.keys(thresholds).filter((id) => isMotorCstTract(id, thresholds[id]));
  const fallbackCst = scenario.hemisphere === 'R' ? 'CST_R' : 'CST_L';
  if (!motorIds.length && spatialIndex?.hasTract?.(fallbackCst)) motorIds.push(fallbackCst);

  let hit = null;
  let elapsedMs = 0;
  if (spatialIndex) {
    for (const tractId of motorIds) {
      const res = spatialIndex.queryNearestTract?.(point3, tractId, Infinity);
      if (!res) continue;
      elapsedMs += res.elapsedMs ?? 0;
      if (Number.isFinite(res.minDistanceMm) && (!hit || res.minDistanceMm < hit.minDistanceMm)) {
        hit = { ...res, tractId };
      }
    }
  }
  return { hit, elapsedMs };
}

export function recruitMep(point3, suprathresholdMa, surface = 'cortical') {
  const [x, y, z] = point3;
  let muscle = 'APB / FDI (Hand)';
  let baselineMs = 21.4;
  if (surface === 'cortical' && z < 36) {
    muscle = 'Orbicularis oris / Face';
    baselineMs = 15.2;
  } else if (surface === 'cortical' && z > 58) {
    muscle = 'Tibialis anterior (Leg)';
    baselineMs = 38.6;
  }
  // Stable site variation without consuming the RNG used for patient events.
  const jitterMs = 0.4 * Math.sin(x * 0.71 + y * 0.53 + z * 0.29);
  const latencyMs = Number((baselineMs + jitterMs).toFixed(1));
  const amplitudeUv = Math.round(70 + 1130 * -Math.expm1(-suprathresholdMa / 3.5));
  return { muscle, latencyMs, amplitudeUv };
}

export function buildHfMep(hit, cfg, { point3, surface, polarity, amplitudeMa, effectiveAmpMa }) {
  const subcorticalAnodal = surface === 'subcortical' && polarity === 'anodal';
  const corticalCathodal = surface === 'cortical' && polarity === 'cathodal';
  const polarityPenaltyMa = subcorticalAnodal ? 2.0 : corticalCathodal ? 2.5 : 0;
  const polarityCaution = subcorticalAnodal
    ? 'Anodal (+) polarity subcortically raises CST threshold (+2 mA); use Cathodal (−) for 1 mA ≈ 1 mm subcortical mapping.'
    : corticalCathodal
      ? 'Cathodal (−) polarity cortically raises M1 threshold (+2.5 mA); use Anodal (+) on motor cortex.'
      : null;
  const distanceMm = Number(hit.minDistanceMm.toFixed(2));
  const effectiveThresholdMa = Math.max(0.5, hit.minDistanceMm + polarityPenaltyMa);
  const mepTriggered = effectiveAmpMa >= effectiveThresholdMa;
  const signal = mepTriggered ? recruitMep(point3, effectiveAmpMa - effectiveThresholdMa, surface) : null;
  const cathodalSubcortical = surface === 'subcortical' && polarity === 'cathodal';
  const distanceEstimate = cathodalSubcortical ? ` (est. ≤ ${effectiveAmpMa.toFixed(1)} mm to CST)` : '';
  const blindSummary = signal
    ? `MEP + at ${amplitudeMa.toFixed(1)} mA · ${signal.muscle} ${signal.latencyMs.toFixed(1)} ms, ${signal.amplitudeUv} µV`
    : `No MEP at ${amplitudeMa.toFixed(1)} mA`;
  return {
    tractId: hit.tractId,
    label: cfg.label ?? hit.tractId,
    minDistanceMm: distanceMm,
    estimatedThresholdMa: Number(effectiveThresholdMa.toFixed(1)),
    amplitudeMa,
    polarity,
    polarityCaution,
    blindSummary,
    gradedSummary: signal ? blindSummary + distanceEstimate : blindSummary,
    mepTriggered,
    safetyMarginMm: distanceMm,
    rule: '1 mA ≈ 1 mm (cathodal subcortical CST)',
    ...signal,
  };
}

export function findHfLanguageMiss(spatialIndex, tractThresholds, spatialQueryPoint, context) {
  const { timeSec, point3, surface, amplitudeMa, activeTaskId } = context;
  if (amplitudeMa <= 0 || !LANGUAGE_OR_COGNITIVE_TASKS.has(activeTaskId)) return null;
  // The spatial index orders hits from nearest to farthest.
  const hit = spatialIndex?.queryAllDistances?.(spatialQueryPoint, 5).find(({ tractId, minDistanceMm }) => {
    const cfg = tractThresholds[tractId];
    return minDistanceMm <= 5 && !isMotorCstTract(tractId, cfg) &&
      LANGUAGE_OR_COGNITIVE_DEFICITS.has(cfg?.deficitType);
  });
  if (!hit) return null;
  const cfg = tractThresholds[hit.tractId];
  const tractLabel = cfg.label ?? hit.tractId;
  return {
    timeSec,
    point3,
    surface,
    amplitudeMa,
    tractId: hit.tractId,
    tractLabel,
    fraction: Number((hit.fraction ?? 0).toFixed(3)),
    minDistanceMm: Number(hit.minDistanceMm.toFixed(2)),
    activeTaskId,
    validTasks: [...(cfg.validTasks ?? [])],
    expectedDeficitType: cfg.deficitType,
    expectedSymptom: cfg.symptom ?? `Disruption of ${tractLabel}`,
    reason: 'hf_mode_misses_language',
    clinicalNote: `In this simulator, a single motor-mapping HF Train-of-5 (≈20 ms or less) is too brief for reliable language or cognitive mapping. Switch to 60 Hz LF bipolar DES to map ${tractLabel} with a matched task.`,
  };
}
