// Public entry point for pure browser-native ESM neurophysiological simulation rules,
// resection transection model, brain shift, and post-case debrief scoring. Zero DOM deps.

export {
  BIPOLAR_SPHERE_RADIUS_MM,
  BIPOLAR_MIN_FRACTION,
  COMMISSURAL_MIN_FRACTION,
  SEIZURE_TIME_PENALTY_SEC,
  SEIZURE_FATIGUE_JUMP,
  CONFIRMATION_POSITIVE_TRIALS,
  CRITICAL_TRANSECTION_LIMIT,
  SITE_CLUSTER_RADIUS_MM,
  REPEAT_HIT_RADIUS_MM,
  REPEAT_HIT_WINDOW_SEC,
  MAX_BRAIN_SHIFT_MM,
  DEFICIT_TYPES,
  DEFAULT_TASK_TIME_COSTS,
  computeEffectiveBatteryCost,
  normalizeSeed,
  nextRandom,
  createSeededRng,
  computeBrainShift,
  applyBrainShiftToQueryPoint,
} from './sim_neurophys_core.js';

import { evaluateStimulation as evaluateAtSite } from './sim_neurophys_stim.js';
import { applyPatientState } from './sim_anesthesia.js';
import { applyBaselineDeficit } from './sim_baseline.js';

/** A stimulation result as the team can read it: site physiology, the patient's state, then the baseline. */
export function evaluateStimulation(state, stimEvent, spatialIndex = null) {
  return applyBaselineDeficit(state, applyPatientState(state, evaluateAtSite(state, stimEvent, spatialIndex)));
}
export { evaluateResectionStep } from './sim_neurophys_resect.js';
export { computeDebriefScore } from './sim_neurophys_score.js';
