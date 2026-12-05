// Expected utility in teaching points. Deficit probabilities are conditional on
// cutting a voxel. These additive costs are simulation choices, not outcome rates.
export const RESECTION_SECONDS = 2;
const EOR_WEIGHT = 100;
const PERMANENT_COST = 2000;
const TRANSIENT_COST = 200;
const SEIZURE_COST = 12;

export function expectedVoxelUtility(permanentRisk, transientRisk, voxelCount) {
  return (EOR_WEIGHT - PERMANENT_COST * permanentRisk - TRANSIENT_COST * transientRisk) / voxelCount;
}

function evaluate(truth, resected, seizures = 0) {
  const ids = new Set(resected);
  let count = 0, permanent = 0, transient = 0;
  for (const voxel of truth.voxelTruth) {
    if (!ids.has(voxel.id)) continue;
    count++;
    permanent += PERMANENT_COST * voxel.permanentDeficitProb;
    transient += TRANSIENT_COST * voxel.transientDeficitProb;
  }
  const n = truth.voxelTruth.length || 1;
  const eor = count / n;
  const permanentCost = permanent / n;
  const transientCost = transient / n;
  const deficitCost = permanentCost + transientCost;
  const seizurePenalty = SEIZURE_COST * seizures;
  return { utility: EOR_WEIGHT * eor - deficitCost - seizurePenalty,
    breakdown: { resectedCount: count, eor, eorReward: EOR_WEIGHT * eor,
      permanentCost, transientCost, deficitCost, seizures, seizurePenalty } };
}

function capacity(truth) {
  return Math.floor((truth.budgetSec ?? Infinity) / RESECTION_SECONDS);
}

// Each decision contributes one independent marginal return and consumes the
// same time. Taking the largest positive returns is therefore an exact optimum.
export function computeOraclePolicy(truth) {
  const optimalVoxelIds = truth.voxelTruth
    .map(v => ({ id: v.id, gain: expectedVoxelUtility(v.permanentDeficitProb, v.transientDeficitProb, truth.voxelTruth.length) }))
    .filter(v => v.gain > 0)
    .sort((a, b) => b.gain - a.gain)
    .slice(0, capacity(truth))
    .map(v => v.id);
  return { optimalVoxelIds, oracleUtility: evaluate(truth, optimalVoxelIds).utility };
}

export function computeOracleAndAtlasBenchmarks(truth, resectedVoxelIds = [], seizures = 0) {
  const { oracleUtility } = computeOraclePolicy(truth);
  const atlasIds = truth.voxelTruth.filter((_, i) => truth.atlasPriorSafeMask[i])
    .slice(0, capacity(truth)).map(v => v.id);
  const atlasOnlyUtility = evaluate(truth, atlasIds).utility;
  const { utility, breakdown } = evaluate(truth, resectedVoxelIds, seizures);
  const normalizedRegretScore = (utility - atlasOnlyUtility) / Math.max(1e-6, oracleUtility - atlasOnlyUtility);
  return { utility, oracleUtility, atlasOnlyUtility, normalizedRegretScore, breakdown };
}
