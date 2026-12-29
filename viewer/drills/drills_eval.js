// Pure evaluation of a puzzle decision and of the Outcome Sculptor depth slider.
// Zero DOM. With a spatial index, shifts are grounded in real HCP1065 streamline geometry.
import { generatePatientTruth } from '../sim/pomdp_generator.js';
import { getScenarioById } from '../sim/sim_scenarios.js';

const round1 = (v) => Math.round(v * 10) / 10;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const norm3 = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); };
export const SCULPT_MIN_MM = -5;
export const SCULPT_MAX_MM = 10;
export const MIN_CAVITY_RADIUS_MM = 4;

function minus(p, s) { return [p[0] - s[0], p[1] - s[1], p[2] - s[2]]; }

/** Distance from a site to a tract after moving the atlas tract by shiftMm (patient space). */
function groundedDistance(spatialIndex, site, tractId, shiftMm) {
  if (!spatialIndex?.queryNearestTract) return null;
  const hit = spatialIndex.queryNearestTract(minus(site, shiftMm), tractId, Infinity);
  return hit.found ? round1(hit.minDistanceMm) : null;
}

function hitPct(spatialIndex, site, tractId, shiftMm) {
  const hit = spatialIndex.querySphere(minus(site, shiftMm), 5).tracts[tractId];
  return hit ? Math.round(hit.fraction * 1000) / 10 : 0;
}

/** Per-tract shift record: curated patient shift plus (optional) seeded-truth extras. */
export function buildTractShifts(puzzle, seed, spatialIndex = null) {
  const out = {};
  const mag = Math.hypot(...puzzle.atlasShiftMm);
  for (const tractId of puzzle.keyTracts) {
    const rec = { shiftMm: [...puzzle.atlasShiftMm], magnitudeMm: round1(mag), source: 'curated' };
    if (spatialIndex?.hasTract?.(tractId)) {
      rec.atlasDistanceMm = groundedDistance(spatialIndex, puzzle.probePoint, tractId, [0, 0, 0]);
      rec.patientDistanceMm = groundedDistance(spatialIndex, puzzle.probePoint, tractId, puzzle.atlasShiftMm);
      // Share of the bundle's streamlines inside a 5 mm DES sphere: atlas prior vs shifted patient tract.
      rec.atlasHitPct = hitPct(spatialIndex, puzzle.probePoint, tractId, [0, 0, 0]);
      rec.patientHitPct = hitPct(spatialIndex, puzzle.probePoint, tractId, puzzle.atlasShiftMm);
    }
    out[tractId] = rec;
  }
  const scenario = getScenarioById(puzzle.scenarioId);
  if (spatialIndex && scenario) {
    try {
      const truth = generatePatientTruth(scenario, spatialIndex, (seed ?? puzzle.seed) >>> 0);
      for (const [tractId, t] of Object.entries(truth.tracts ?? {})) {
        if (out[tractId]) continue;
        out[tractId] = { shiftMm: [...t.shiftMm], magnitudeMm: round1(t.magnitudeMm), source: 'seeded-truth' };
      }
    } catch { /* truth generation is optional context; the curated shifts stand on their own */ }
  }
  return out;
}

export function evaluatePuzzleDecision(puzzle, choiceId, seed = puzzle.seed, spatialIndex = null) {
  const choice = puzzle.choices.find((c) => c.id === choiceId);
  if (!choice) throw new RangeError(`Unknown choice "${choiceId}" for ${puzzle.id}`);
  const atlasChoice = puzzle.choices.find((c) => c.id === puzzle.atlasChoiceId) ?? puzzle.choices[0];
  const best = puzzle.choices.reduce((a, b) => (b.utilityDelta > a.utilityDelta ? b : a));
  const base = puzzle.eorStartPct;
  const oracleUtility = round1(base + best.utilityDelta);
  const atlasOnlyUtility = round1(base + atlasChoice.utilityDelta);
  const chosenUtility = round1(base + choice.utilityDelta);
  const span = Math.max(1e-6, oracleUtility - atlasOnlyUtility);
  const rawNormalized = (chosenUtility - atlasOnlyUtility) / span;
  return {
    puzzleNumber: puzzle.number, puzzleId: puzzle.id, choice, choiceId, preferredChoice: best, optimalChoiceId: best.id, atlasChoiceId: atlasChoice.id,
    oracleUtility, atlasOnlyUtility, chosenUtility,
    rawNormalizedScore: Math.round(rawNormalized * 1000) / 1000,
    normalizedScore: Math.round(clamp(rawNormalized, 0, 1) * 1000) / 1000,
    regretDelta: round1(oracleUtility - chosenUtility),
    isOptimal: Boolean(choice.isOptimal), eorFinalPct: choice.eorFinalPct,
    day7Outcome: choice.day7Outcome, month6Outcome: choice.month6Outcome,
    transientProbPct: choice.transientProbPct, permanentProbPct: choice.permanentProbPct,
    livedPatientSim: choice.livedPatientSim, teachingTakeaway: choice.teachingTakeaway,
    tractShifts: buildTractShifts(puzzle, seed, spatialIndex),
  };
}

const smooth = (t) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };

/** Outcome Sculptor: risk as the cavity is pushed extraDepthMm past (or short of) the current wall. */
export function evaluateSculptedDepth(puzzle, extraDepthMm, spatialIndex = null) {
  const sc = puzzle.sculptor;
  const extra = clamp(Number(extraDepthMm) || 0, SCULPT_MIN_MM, SCULPT_MAX_MM);
  const ramp = smooth((extra - (sc.boundaryMm - 2)) / 5);
  const perm = Math.round((sc.basePermPct + (sc.maxPermPct - sc.basePermPct) * ramp) * 10) / 10;
  const trans = Math.round((sc.baseTransPct + (sc.maxTransPct - sc.baseTransPct) * ramp) * 10) / 10;
  const eorPct = round1(clamp(puzzle.eorStartPct + sc.eorPerMm * extra, 0, 100));
  const marginMm = round1(sc.boundaryMm - extra);
  const riskLevel = extra >= sc.boundaryMm ? 'critical' : extra >= sc.boundaryMm - 2 ? 'caution' : 'safe';
  const status = riskLevel === 'critical' ? 'transected' : riskLevel === 'caution' ? 'margin' : 'clear';
  const threatenedTracts = status === 'clear' ? [] : [{ tractId: sc.tractId, status, marginMm }];
  let groundedMarginMm = null;
  if (spatialIndex?.queryNearestTract) {
    const dir = norm3(sc.direction);
    const r = Math.max(MIN_CAVITY_RADIUS_MM, puzzle.cavityRadiusMm + extra);
    const edge = puzzle.cavityCenter.map((c, i) => c + dir[i] * r);
    groundedMarginMm = groundedDistance(spatialIndex, edge, sc.tractId, puzzle.atlasShiftMm);
  }
  return {
    extraDepthMm: extra, cavityRadiusMm: Math.max(MIN_CAVITY_RADIUS_MM, puzzle.cavityRadiusMm + extra),
    eorPct, threatenedTracts, marginMm, groundedMarginMm, riskLevel,
    transientProbPct: trans, permanentProbPct: perm,
    day7Summary: `Day 7: ${trans}% chance of a transient deficit (${sc.tractId.replace(/_[LR]$/, '')} region).`,
    month6Summary: `Month 6: ${perm}% chance the deficit persists (Herbet-style plasticity gradient, synthetic teaching prior).`,
    livedSpeechOrVisionSample: sc.samples[riskLevel],
  };
}
