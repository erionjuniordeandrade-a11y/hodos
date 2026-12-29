// Geometry controls change the reference view only. Decisions do not alter anatomy.
export const SCULPT_MIN_MM = -5;
export const SCULPT_MAX_MM = 10;
export const MIN_CAVITY_RADIUS_MM = 4;

export function evaluatePuzzleDecision(puzzle, choiceId) {
  const choice = puzzle.choices.find(c => c.id === choiceId);
  if (!choice) throw new RangeError('Unknown choice ' + choiceId);
  return {
    puzzleNumber: puzzle.number, puzzleId: puzzle.id, choice, choiceId,
    preferredChoice: puzzle.choices.find(c => c.isOptimal),
    isOptimal: choice.isOptimal, teachingTakeaway: choice.teachingTakeaway, evidence: puzzle.evidence,
  };
}

export function evaluateSculptedDepth(puzzle, extraDepthMm) {
  const extra = Math.max(SCULPT_MIN_MM, Math.min(SCULPT_MAX_MM, Number(extraDepthMm) || 0));
  return { extraDepthMm: extra, cavityRadiusMm: Math.max(MIN_CAVITY_RADIUS_MM, puzzle.cavityRadiusMm + extra) };
}
