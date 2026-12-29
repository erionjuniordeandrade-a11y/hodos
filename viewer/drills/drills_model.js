export const TOTAL_PUZZLES = 6;
export const DRILL_MODES = Object.freeze(['practice', 'benchmark', 'conference']);
export const DRILL_PHASES = Object.freeze(['prompt', 'revealed', 'summary']);
export const TRAINING_LEVELS = Object.freeze(['unprovided', 'medical_student', 'junior-resident', 'senior-resident', 'resident', 'fellow', 'attending']);
export const CHOICE_IDS = Object.freeze(['A', 'B', 'C', 'D']);

export function definePuzzle(spec) {
  if (spec.choices.map(c => c.id).join() !== CHOICE_IDS.join() ||
      spec.choices.filter(c => c.isOptimal).length !== 1) throw new Error('Check choices for ' + spec.id);
  if (!spec.evidence.length || spec.evidence.some(s => !/^\d{7,8}$/.test(s.pmid) || !s.finding || !s.limit))
    throw new Error('Missing published finding or limitation for ' + spec.id);
  const [source] = spec.evidence;
  return Object.freeze({
    ...spec, sourcePmid: source.pmid, sourceLabel: source.label,
    choices: Object.freeze(spec.choices.map(Object.freeze)),
    evidence: Object.freeze(spec.evidence.map(Object.freeze)),
    cavityCenter: Object.freeze(spec.cavityCenter), probePoint: Object.freeze(spec.probePoint),
    keyTracts: Object.freeze(spec.keyTracts),
  });
}
