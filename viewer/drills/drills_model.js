// Shared constants and choice factory for the Hodos mid-OR surgical puzzles.
// Pure data helpers: zero DOM, zero I/O. Educational draft, not a clinical tool.
//
// Utility scale (teaching points, same spirit as sim/pomdp_oracle.js):
//   utilityDelta = (eorFinalPct - eorStartPct) - 1.2 * permanentProbPct - 0.1 * transientProbPct
// Permanent deficits are weighted 12x heavier than transient ones. These are simulation
// choices for teaching, not outcome rates. Plasticity gradient: Herbet et al., Brain 2016.

export const PERMANENT_WEIGHT = 1.2;
export const TRANSIENT_WEIGHT = 0.1;
export const TOTAL_PUZZLES = 6;
export const DRILL_MODES = Object.freeze(['practice', 'benchmark', 'conference']);
export const DRILL_PHASES = Object.freeze(['prompt', 'revealed', 'summary']);
export const TRAINING_LEVELS = Object.freeze(['unprovided', 'medical_student', 'junior-resident', 'senior-resident', 'resident', 'fellow', 'attending']);
export const CHOICE_IDS = Object.freeze(['A', 'B', 'C', 'D']);

export function choiceUtilityDelta(eorStartPct, choice) {
  const delta = (choice.eorFinalPct - eorStartPct)
    - PERMANENT_WEIGHT * choice.permanentProbPct
    - TRANSIENT_WEIGHT * choice.transientProbPct;
  return Math.round(delta * 10) / 10;
}

/** Freeze one authored choice and derive its utilityDelta from the shared formula. */
export function defineChoice(eorStartPct, spec) {
  const choice = { ...spec };
  choice.utilityDelta = choiceUtilityDelta(eorStartPct, choice);
  return Object.freeze(choice);
}

/** Freeze a puzzle and its nested arrays/objects. */
export function definePuzzle(spec) {
  const choices = spec.choices.map((c) => defineChoice(spec.eorStartPct, c));
  const best = choices.reduce((a, b) => (b.utilityDelta > a.utilityDelta ? b : a));
  const marked = choices.filter((c) => c.isOptimal);
  if (marked.length !== 1 || marked[0].id !== best.id) {
    throw new Error(`Puzzle ${spec.id}: the single isOptimal choice must have the highest utilityDelta`);
  }
  return Object.freeze({
    ...spec,
    cavityCenter: Object.freeze([...spec.cavityCenter]),
    probePoint: Object.freeze([...spec.probePoint]),
    atlasShiftMm: Object.freeze([...spec.atlasShiftMm]),
    keyTracts: Object.freeze([...spec.keyTracts]),
    tags: Object.freeze((spec.tags ?? []).map((t) => Object.freeze({ ...t, point3: Object.freeze([...t.point3]) }))),
    sculptor: Object.freeze({
      ...spec.sculptor,
      direction: Object.freeze([...spec.sculptor.direction]),
      samples: Object.freeze({ ...spec.sculptor.samples }),
    }),
    choices: Object.freeze(choices),
  });
}
