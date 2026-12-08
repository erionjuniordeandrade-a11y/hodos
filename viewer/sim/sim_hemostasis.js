// Deterministic teaching zones and hemostasis outcomes in the tumor voxel coordinate frame.
import { dist3 } from './sim_neurophys_core.js';
import { triggerPerforatorIschemia } from './sim_neurophys_resect.js';

const ZONES = {
  pial: { severity: 0.8, breachRadiusMm: 2.2 },
  perforator: { severity: 0.5, breachRadiusMm: 1.8 },
};

function position({ x, y, z }) {
  return [x, y, z];
}

function placeVessels(scenario, voxels) {
  const center = scenario.tumor_mesh?.center;
  const normal = scenario.craniotomy_window?.normal;
  if (!center || !normal) return [];

  // Use the superficial and deep infiltrative margins instead of the routinely sampled core.
  const margin = voxels.filter((voxel) => voxel.zone === 'infiltration');
  if (margin.length < 2) return [];
  const motorSite = scenario.craniotomy_window.exposedCorticalSites?.find(({ tractId }) =>
    scenario.tract_thresholds?.[tractId]?.monopolarMotor
  );
  const candidates = margin.map((voxel) => {
    const point3 = position(voxel);
    const depth = normal.reduce((sum, n, i) => sum + n * (point3[i] - center[i]), 0);
    return { voxelId: voxel.id, point3, depth };
  });
  const pial = candidates.reduce((best, v) => v.depth > best.depth ? v : best);
  const deep = candidates.filter((v) => v.depth < -3);
  const deepScore = (v) => v.depth + (motorSite ? dist3(v.point3, motorSite.point) * 0.25 : 0);
  if (!deep.length || pial.depth <= 3) return [];
  const perforator = deep.reduce((best, v) => deepScore(v) < deepScore(best) ? v : best);

  return [['pial', pial], ['perforator', perforator]].map(([kind, { point3, voxelId }]) => ({
    kind, point3, voxelId, ...ZONES[kind], controlledBy: null,
  }));
}

export function createHemostasis(scenario, voxels) {
  return {
    active: false,
    kind: null,
    point3: null,
    severity: 0,
    bloodPoolLevel: 0,
    bleedsTriggered: 0,
    bleedsControlled: 0,
    perforatorCauterized: 0,
    cottonoidUsed: 0,
    vessels: placeVessels(scenario, voxels),
  };
}

export function checkResectionBleed(state, step) {
  const field = state.hemostasis;
  if (!field || field.active || !step.removedIds.length) return field;
  const breached = field.vessels.find((vessel) => {
    const distance = dist3(vessel.point3, step.point3);
    if (vessel.controlledBy === 'cautery') return false;
    // Reopening a packed vessel requires fresh aspiration with the tip inside its breach zone.
    if (vessel.controlledBy === 'cottonoid') return distance <= vessel.breachRadiusMm;
    return step.removedIds.includes(vessel.voxelId) && distance <= step.radiusMm + vessel.breachRadiusMm;
  });
  if (!breached) return field;
  return {
    ...field,
    active: true,
    kind: breached.kind,
    point3: breached.point3,
    severity: breached.severity,
    bloodPoolLevel: 1,
    bleedsTriggered: field.bleedsTriggered + 1,
  };
}

export function applyHemostasis(state, method) {
  const field = state.hemostasis;
  if (state.stage !== 'SUBCORTICAL_RESECTION' || !field?.active) return null;
  if (method !== 'cautery' && method !== 'cottonoid') return null;

  const cottonoid = method === 'cottonoid';
  const perforatorInjury = field.kind === 'perforator' && !cottonoid;
  const vesselLabel = field.kind === 'perforator' ? 'Deep perforator ooze' : 'Pial bleeder';
  const message = perforatorInjury
    ? 'Cauterized deep perforator — acute dMEP drop! Use Cottonoid + Warm Irrigation on perforators and Raise MAP + Pause.'
    : `${vesselLabel} controlled with ${cottonoid ? 'Cottonoid + Warm Irrigation' : 'Bipolar Cautery'}.`;
  const next = {
    ...state,
    hemostasis: {
      ...field,
      active: false,
      kind: null,
      point3: null,
      severity: 0,
      bloodPoolLevel: 0,
      bleedsControlled: field.bleedsControlled + 1,
      cottonoidUsed: field.cottonoidUsed + Number(cottonoid),
      perforatorCauterized: field.perforatorCauterized + Number(perforatorInjury),
      vessels: field.vessels.map((vessel) =>
        vessel.kind === field.kind ? { ...vessel, controlledBy: method } : vessel
      ),
    },
    ...(perforatorInjury ? triggerPerforatorIschemia(state) : {}),
  };
  return { state: next, detail: { method, kind: field.kind, point3: field.point3, perforatorInjury }, message };
}
