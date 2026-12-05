// Seeded patient-specific deviation model for the headless awake-mapping simulator.
// Plasticity probabilities are synthetic teaching priors. Herbet et al., Brain 2016,
// doi:10.1093/brain/awv394 supports a qualitative gradient, not the numeric values here.

import { nextRandom } from './sim_neurophys_core.js';

const MIN_SHIFT_MM = 3.5;
const MAX_SHIFT_MM = 8.5;
export const VOXEL_ELOQUENCE_RADIUS_MM = 2.5;
const TRANSECTION_RADIUS_MM = VOXEL_ELOQUENCE_RADIUS_MM;
const RISK_TRACTS = new Set(['CST', 'PLIC', 'OR', 'AF', 'IFOF', 'OPTIC_RADIATION']);

const PINNED_SEEDS = Object.freeze({
  'left-insular-opercular': 106501,
  'right-parietal': 106502,
  'left-sma-frontal': 106503,
  'left-posterior-temporal': 106504,
});

const displacementDirectionCache = new WeakMap();

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    const result = nextRandom(state);
    state = result.rngState;
    return result.value;
  };
}

function hashSeed(value) {
  let hash = 2166136261;
  for (const char of String(value)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

function normalize(vector) {
  const length = Math.hypot(...vector) || 1;
  return vector.map((part) => part / length);
}

function randomUnitVector(random) {
  const z = random() * 2 - 1;
  const angle = random() * Math.PI * 2;
  const radial = Math.sqrt(Math.max(0, 1 - z * z));
  return [radial * Math.cos(angle), radial * Math.sin(angle), z];
}

function perpendicular(vector, random) {
  const axis = Math.abs(vector[0]) < 0.75 ? [1, 0, 0] : [0, 1, 0];
  const cross = [
    vector[1] * axis[2] - vector[2] * axis[1],
    vector[2] * axis[0] - vector[0] * axis[2],
    vector[0] * axis[1] - vector[1] * axis[0],
  ];
  const first = normalize(cross);
  const second = [
    vector[1] * first[2] - vector[2] * first[1],
    vector[2] * first[0] - vector[0] * first[2],
    vector[0] * first[1] - vector[1] * first[0],
  ];
  const angle = random() * Math.PI * 2;
  return normalize(first.map((part, i) => part * Math.cos(angle) + second[i] * Math.sin(angle)));
}

function displacementDirection(index, tractId, center, random) {
  if (!index?.queryNearestTract) return randomUnitVector(random);
  let indexCache = displacementDirectionCache.get(index);
  if (!indexCache) {
    indexCache = new Map();
    displacementDirectionCache.set(index, indexCache);
  }
  const cacheKey = `${tractId}:${center.join(',')}`;
  let away = indexCache.get(cacheKey);
  if (!away) {
    const epsilon = 2;
    const gradient = [0, 0, 0];
    for (let axis = 0; axis < 3; axis++) {
      const before = [...center];
      const after = [...center];
      before[axis] -= epsilon;
      after[axis] += epsilon;
      const dBefore = index.queryNearestTract(before, tractId, Infinity).minDistanceMm;
      const dAfter = index.queryNearestTract(after, tractId, Infinity).minDistanceMm;
      gradient[axis] = dAfter - dBefore;
    }
    if (!Number.isFinite(Math.hypot(...gradient)) || Math.hypot(...gradient) < 1e-5) {
      return randomUnitVector(random);
    }
    away = normalize(gradient.map((part) => -part));
    indexCache.set(cacheKey, away);
  }
  const side = perpendicular(away, random);
  const angle = random() * (Math.PI / 3.2);
  return normalize(away.map((part, i) => part * Math.cos(angle) + side[i] * Math.sin(angle)));
}

function shiftVector(index, tractId, center, growthMode, random, magnitude, directionSeed) {
  const direction = growthMode === 'displacement'
    ? displacementDirection(index, tractId, center, random)
    : directionSeed ?? randomUnitVector(random);
  return direction.map((part) => +(part * magnitude).toFixed(4));
}

function plasticityPrior(tractId, random) {
  const name = tractId.toUpperCase().replace(/_[LR]$/, '');
  if (RISK_TRACTS.has(name)) {
    return {
      permanentDeficitProb: +(0.62 + random() * 0.16).toFixed(4),
      transientDeficitProb: +(0.12 + random() * 0.08).toFixed(4),
      compartment: 'white-matter-bottleneck',
      plasticity: 'lower',
    };
  }
  return {
    permanentDeficitProb: +(0.18 + random() * 0.17).toFixed(4),
    transientDeficitProb: +(0.32 + random() * 0.20).toFixed(4),
    compartment: 'associative-white-matter',
    plasticity: 'higher',
  };
}

function scenarioTractIds(scenario, spatialIndex) {
  const ids = Object.keys(scenario?.tract_thresholds ?? {});
  if (ids.length) return ids.filter((id) => !spatialIndex?.hasTract || spatialIndex.hasTract(id));
  return [...(spatialIndex?.bundleIds ?? [])];
}

function nearest(index, site, tractId, shiftMm = [0, 0, 0], radius = Infinity) {
  if (!index?.queryNearestTract) return { found: false, minDistanceMm: Infinity };
  const atlasSite = site.map((coordinate, axis) => coordinate - shiftMm[axis]);
  return index.queryNearestTract(atlasSite, tractId, radius);
}

function combinedRisk(tracts) {
  let noPermanentDeficit = 1;
  let noDeficit = 1;
  for (const tract of tracts) {
    noPermanentDeficit *= 1 - tract.permanentDeficitProb;
    noDeficit *= 1 - tract.permanentDeficitProb - tract.transientDeficitProb;
  }
  const permanentDeficitProb = 1 - noPermanentDeficit;
  const transientDeficitProb = noPermanentDeficit - noDeficit;
  return {
    permanentDeficitProb: +permanentDeficitProb.toFixed(4),
    transientDeficitProb: +transientDeficitProb.toFixed(4),
  };
}

/** Return a stable hand-pinned seed for one of the four canonical cases. */
export function canonicalSeed(scenarioId) {
  return PINNED_SEEDS[scenarioId] ?? hashSeed(`hodos-pomdp:${scenarioId}`);
}

/**
 * Generate a deterministic synthetic patient whose functional tracts deviate
 * from the group atlas. The supplied scenario and spatial index are read-only.
 */
export function generatePatientTruth(baseScenario, spatialIndex, seed) {
  if (!baseScenario?.id) throw new TypeError('generatePatientTruth requires a scenario with an id');
  const normalizedSeed = Number(seed) >>> 0;
  const random = mulberry32(normalizedSeed);
  const growthMode = random() < 0.5 ? 'displacement' : 'infiltration';
  const center = baseScenario.tumor_mesh?.center ?? [0, 0, 0];
  const tractTruth = {};
  const ids = scenarioTractIds(baseScenario, spatialIndex);
  const corticalPlasticity = {
    compartment: 'associative-cortex',
    plasticity: 'higher',
    permanentDeficitProb: +(0.08 + random() * 0.16).toFixed(4),
    transientDeficitProb: +(0.38 + random() * 0.22).toFixed(4),
  };
  const corticalThresholdMa = +(1.5 + random() * 3).toFixed(2);
  const subcorticalThresholdMa = +(1.5 + random() * 3).toFixed(2);

  for (const tractId of ids) {
    const magnitudeMm = MIN_SHIFT_MM + random() * (MAX_SHIFT_MM - MIN_SHIFT_MM);
    const shiftMm = shiftVector(spatialIndex, tractId, center, growthMode, random, magnitudeMm);
    tractTruth[tractId] = {
      shiftMm,
      magnitudeMm: +magnitudeMm.toFixed(4),
      ...plasticityPrior(tractId, random),
    };
  }

  const corticalSites = Object.fromEntries(
    (baseScenario.craniotomy_window?.exposedCorticalSites ?? []).map((site) => {
      const tract = tractTruth[site.tractId];
      const compartment = site.compartment ?? 'white-matter';
      const landmark = {
        site: [...site.point],
        tractId: tract ? site.tractId : null,
        shiftMm: tract ? [...tract.shiftMm] : [0, 0, 0],
        compartment,
        workingThresholdMa: compartment === 'white-matter' ? subcorticalThresholdMa : corticalThresholdMa,
      };
      return [site.id, compartment === 'associative-cortex'
        ? { ...landmark, ...corticalPlasticity }
        : landmark];
    }),
  );

  const voxelTruth = [];
  const atlasPriorSafeMask = [];
  for (const voxel of baseScenario.tumor_mesh?.voxels ?? []) {
    const site = Array.isArray(voxel) ? voxel.slice(0, 3) : [voxel.x, voxel.y, voxel.z];
    const nearbyPatientTracts = [];
    let atlasUnsafe = false;
    for (const tractId of ids) {
      const prior = tractTruth[tractId];
      const atlasDistance = nearest(spatialIndex, site, tractId, [0, 0, 0], TRANSECTION_RADIUS_MM);
      if (atlasDistance.found) atlasUnsafe = true;
      const patientDistance = nearest(spatialIndex, site, tractId, prior.shiftMm, TRANSECTION_RADIUS_MM);
      if (patientDistance.found) {
        nearbyPatientTracts.push({
          tractId,
          distanceMm: +patientDistance.minDistanceMm.toFixed(3),
          permanentDeficitProb: prior.permanentDeficitProb,
          transientDeficitProb: prior.transientDeficitProb,
          plasticity: prior.plasticity,
        });
      }
    }
    const compartment = voxel.compartment === 'associative-cortex' || voxel.compartment === 'primary-cortex'
      ? voxel.compartment
      : 'white-matter';
    const corticalRisk = compartment === 'associative-cortex' && nearbyPatientTracts.length > 0
      ? { ...corticalPlasticity, siteId: voxel.id ?? null }
      : null;
    const risk = combinedRisk(corticalRisk
      ? [...nearbyPatientTracts, corticalRisk]
      : nearbyPatientTracts);
    voxelTruth.push({
      id: voxel.id ?? `v${voxelTruth.length + 1}`,
      site: site.map((coordinate) => Number(coordinate)),
      zone: voxel.zone === 'infiltration' ? 'infiltration' : 'core',
      compartment,
      safe: nearbyPatientTracts.length === 0,
      tractIds: nearbyPatientTracts.map((tract) => tract.tractId),
      tractRisks: nearbyPatientTracts,
      corticalRisk,
      ...risk,
    });
    atlasPriorSafeMask.push(!atlasUnsafe);
  }

  return {
    seed: normalizedSeed,
    scenarioId: baseScenario.id,
    growthMode,
    tracts: tractTruth,
    voxelTruth,
    atlasPriorSafeMask,
    cutRadiusMm: TRANSECTION_RADIUS_MM,
    budgetSec: Number(baseScenario.awake_budget_sec) > 0 ? baseScenario.awake_budget_sec : 2700,
    corticalPlasticity,
    corticalSites,
    corticalThresholdMa,
    subcorticalThresholdMa,
    excitability: +(0.65 + random() * 0.7).toFixed(4),
  };
}

/**
 * Return an index-compatible proxy translating patient coordinates into the
 * group-atlas coordinates for each shifted tract.
 */
export function patientSpatialIndex(truth, spatialIndex) {
  if (!spatialIndex) return null;
  if (
    spatialIndex.patientSpecific &&
    spatialIndex.patientSeed === truth?.seed &&
    spatialIndex.patientScenarioId === truth?.scenarioId
  ) return spatialIndex;
  const shiftedIds = Object.keys(truth?.tracts ?? {});
  const shifts = truth?.tracts ?? {};
  function shiftFor(tractId) {
    return shifts[tractId]?.shiftMm ?? [0, 0, 0];
  }
  function querySphere(site, radiusMm) {
    const result = spatialIndex.querySphere(site, radiusMm);
    const tracts = { ...result.tracts };
    for (const tractId of shiftedIds) {
      const shiftedSite = site.map((part, axis) => part - shiftFor(tractId)[axis]);
      const shifted = spatialIndex.querySphere(shiftedSite, radiusMm).tracts[tractId];
      if (shifted) tracts[tractId] = shifted;
      else delete tracts[tractId];
    }
    return { ...result, tracts };
  }
  function queryNearestTract(site, tractId, radiusMm = Infinity) {
    return spatialIndex.queryNearestTract(
      site.map((part, axis) => part - shiftFor(tractId)[axis]),
      tractId,
      radiusMm,
    );
  }
  function queryAllDistances(site, radiusMm = 20) {
    const results = new Map(spatialIndex.queryAllDistances(site, radiusMm).map((item) => [item.tractId, item]));
    for (const tractId of shiftedIds) {
      const hit = queryNearestTract(site, tractId, radiusMm);
      if (hit.found) results.set(tractId, hit);
      else results.delete(tractId);
    }
    return [...results.values()].sort((a, b) => a.minDistanceMm - b.minDistanceMm || b.fraction - a.fraction);
  }
  return Object.freeze({
    ...spatialIndex,
    patientSpecific: true,
    patientSeed: truth.seed,
    patientScenarioId: truth.scenarioId,
    bundleIds: spatialIndex.bundleIds,
    hasTract: (tractId) => spatialIndex.hasTract(tractId),
    getTractMeta: (tractId) => spatialIndex.getTractMeta(tractId),
    querySphere,
    queryNearestTract,
    queryAllDistances,
  });
}

function deterministicDirections(count, salt) {
  const random = mulberry32(hashSeed(salt));
  return Array.from({ length: count }, () => randomUnitVector(random));
}

/**
 * Enumerate prior hypotheses for an agent. `seed` is intentionally ignored so
 * candidate generation cannot reveal the current patient's seeded truth.
 */
export function enumerateShiftHypotheses(scenario, spatialIndex, seed, tractId, count = 24) {
  void seed;
  const n = Math.max(2, Math.floor(Number(count) || 24));
  const center = scenario?.tumor_mesh?.center ?? [0, 0, 0];
  const directions = deterministicDirections(n, `${scenario?.id}:${tractId}:prior-v1`);
  const hypotheses = [];
  for (let i = 0; i < n; i++) {
    const growthMode = i % 2 === 0 ? 'displacement' : 'infiltration';
    const magnitudeMm = MIN_SHIFT_MM + ((i * 7) % n) / Math.max(1, n - 1) * (MAX_SHIFT_MM - MIN_SHIFT_MM);
    const random = mulberry32(hashSeed(`${scenario?.id}:${tractId}:direction:${i}`));
    const shiftMm = shiftVector(spatialIndex, tractId, center, growthMode, random, magnitudeMm, directions[i]);
    hypotheses.push({ shiftMm, prior: 1 / n, growthMode });
  }
  return hypotheses;
}

/** Test whether a shifted tract comes within `radiusMm` of a patient-space site. */
export function isTractNearSite(spatialIndex, tractId, site, shiftMm, radiusMm = 4) {
  return nearest(spatialIndex, site, tractId, shiftMm, radiusMm).found;
}

/** Return whether a patient-space site lies outside every shifted tract. */
export function isPatientSiteSafe(truth, spatialIndex, site, radiusMm = truth?.cutRadiusMm ?? TRANSECTION_RADIUS_MM) {
  for (const [tractId, tract] of Object.entries(truth?.tracts ?? {})) {
    if (isTractNearSite(spatialIndex, tractId, site, tract.shiftMm, radiusMm)) return false;
  }
  return true;
}
