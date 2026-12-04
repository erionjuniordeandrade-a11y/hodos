// Shared neurophysiological constants, pure Mulberry32 PRNG, and brain shift helpers.
// Zero DOM dependencies.

export const BIPOLAR_SPHERE_RADIUS_MM = 5;
export const BIPOLAR_MIN_FRACTION = 0.15;
export const COMMISSURAL_MIN_FRACTION = 0.06;
export const SEIZURE_TIME_PENALTY_SEC = 600; // 10 minutes of awake window lost
export const SEIZURE_FATIGUE_JUMP = 25;
export const CONFIRMATION_POSITIVE_TRIALS = 2; // 2/3 positive trials confirms a site
export const CRITICAL_TRANSECTION_LIMIT = 0.20; // >20% eloquent tract transection penalty threshold
export const SITE_CLUSTER_RADIUS_MM = 5.5;
export const REPEAT_HIT_RADIUS_MM = 8.0;
export const REPEAT_HIT_WINDOW_SEC = 60;
export const MAX_BRAIN_SHIFT_MM = 3.5;

export const DEFICIT_TYPES = Object.freeze([
  'speech_arrest',
  'semantic_paraphasia',
  'phonological_paraphasia',
  'articulatory_slur',
  'neglect_shift',
  'motor_arrest',
  'visual_miss',
  'mep_twitch',
  'normal',
]);

export const DEFAULT_TASK_TIME_COSTS = Object.freeze({
  counting: 45,
  do80_naming: 75,
  pptt_semantic: 75,
  repetition_phonological: 65,
  line_bisection: 65,
  finger_tapping: 55,
  double_task: 80,
  visual_field_naming: 70,
});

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
