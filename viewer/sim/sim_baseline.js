// Pre-operative baseline deficits for the awake mapping simulator: task errors the
// patient already makes before any stimulation. Fictional teaching cases. The rule that
// a site counts only when stimulation evokes repeated errors follows Ojemann 1989
// (PMID 2769383, checked against PubMed 2026-12-28). Error rates are simulation
// parameters with no clinical source. Pure browser-native ESM; zero DOM dependencies.

import { nextRandom, normalizeSeed } from './sim_neurophys_core.js';
import { BASELINE_HINT } from './sim_dulip_responses.js';

/** The baseline deficit a case defines for one task: { deficitType, errorRate } or null. */
export function baselineDeficitFor(scenario, taskId) {
  const deficits = scenario?.patient_profile?.baselineDeficits ?? {};
  // The Double-Task names pictures while the arm moves, so it carries the naming deficit.
  const cfg = deficits[taskId] ?? (taskId === 'double_task' ? deficits.do80_naming : null);
  return cfg && cfg.errorRate > 0 ? cfg : null;
}

/**
 * A task trial the stimulation left intact can still fail from the baseline deficit.
 * The error is the patient's, not the site's: the site trial stays negative. A
 * zero-current trial samples the same baseline.
 */
export function applyBaselineDeficit(state, result) {
  const cfg = baselineDeficitFor(state.scenario, result.activeTaskId);
  if (!cfg || result.mode !== 'penfield_60hz' || result.deficitTriggered) return result;
  if (result.seizureTriggered || result.afterdischargeTriggered || result.stateConfound) return result;
  const roll = nextRandom(normalizeSeed(result.rngState));
  if (roll.value >= cfg.errorRate) return { ...result, rngState: roll.rngState };
  return {
    ...result,
    rngState: roll.rngState,
    baselineError: true,
    deficitType: cfg.deficitType,
    trueDeficit: cfg.deficitType,
    responseStatus: cfg.deficitType,
    symptom: BASELINE_HINT,
    // The error needs a repeat before the site can be read, and it is not the site's variability.
    meaningfulNegative: false,
    probabilisticMiss: false,
  };
}

/**
 * Whether a call of the response is right. A baseline error may be called as the error
 * that was seen or as normal for this patient: both read the trial correctly.
 */
export function isCorrectCall(trial, classifiedDeficit, trueDeficit) {
  return classifiedDeficit === trueDeficit || Boolean(trial?.baselineError && classifiedDeficit === 'normal');
}

const SAME_SITE_MM = 6.5;
const BASELINE_TAG_PENALTY = 6;
const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= SAME_SITE_MM;

/** Baseline errors in the record, the tags that rest on them alone, and what that costs. */
export function summarizeBaseline(state) {
  const errors = (state.stimHistory ?? []).filter((s) => s.baselineError);
  const confirmed = Object.values(state.siteTrials ?? {}).filter((s) => s.confirmed && s.center);
  const evoked = (state.stimHistory ?? []).filter((s) => s.deficitTriggered && !s.afterdischargeTriggered && !s.seizureTriggered);
  const baselineTags = (state.tags ?? []).filter((tag) => !tag.observationOnly && tag.classifiedDeficit !== 'normal' &&
    errors.some((s) => near(s.point3, tag.point3)) && !confirmed.some((s) => near(s.center, tag.point3)) &&
    !evoked.some((s) => near(s.point3, tag.point3)));
  const tagged = baselineTags.length;
  const s = (n) => (n === 1 ? '' : 's');
  return {
    baselineTags,
    penalty: Math.min(18, tagged * BASELINE_TAG_PENALTY),
    bullet: errors.length
      ? `Baseline. ${errors.length} task error${s(errors.length)} came from the pre-operative deficit, not from stimulation`
        + `${tagged ? `; ${tagged} tagged as a functional site${s(tagged)} without a reproducible stimulation effect` : ''}.`
      : null,
    breakdown: { errors: errors.length, taggedAsFunctional: tagged },
  };
}
