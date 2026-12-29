// Canonical clinical scenarios, voxel grid builder, and schema validator for the
// Hodos Awake Craniotomy Mapping Simulator.

import { CANONICAL_CASE_SPECS } from './sim_scenarios_cases.js';
import { CORTICAL_TASK_SITES } from './sim_cortical_sites.js';

export const SCENARIO_SCHEMA_VERSION = 1;

const VALID_HEMISPHERES = Object.freeze(['L', 'R']);
const VALID_ZONES = Object.freeze(['core', 'infiltration']);
const VALID_DEFICIT_TYPES = Object.freeze([
  'speech_arrest',
  'semantic_paraphasia',
  'phonological_paraphasia',
  'articulatory_slur',
  'neglect_shift',
  'motor_arrest',
  'visual_miss',
  'mep_twitch',
  'anomia',
  'reading_error',
  'sensory_paresthesia',
  'hesitation',
]);

function normalizeVec3(v) {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return Object.freeze([
    +(v[0] / len).toFixed(4),
    +(v[1] / len).toFixed(4),
    +(v[2] / len).toFixed(4),
  ]);
}

/**
 * Deterministic 3D spherical voxel grid on a 5 mm MNI lattice.
 * Returns frozen voxel objects with `{ id, x, y, z, zone: 'core' | 'infiltration' }`.
 */
export function buildTumorVoxelGrid(center, radiusMm = 12, coreRadiusMm = 8, voxelSizeMm = 5) {
  const [cx, cy, cz] = center;
  const steps = Math.ceil(radiusMm / voxelSizeMm);
  const voxels = [];
  let idx = 0;
  for (let dx = -steps; dx <= steps; dx++) {
    for (let dy = -steps; dy <= steps; dy++) {
      for (let dz = -steps; dz <= steps; dz++) {
        const x = +(cx + dx * voxelSizeMm).toFixed(1);
        const y = +(cy + dy * voxelSizeMm).toFixed(1);
        const z = +(cz + dz * voxelSizeMm).toFixed(1);
        const dist = Math.hypot(x - cx, y - cy, z - cz);
        if (dist <= radiusMm + 0.01) {
          idx += 1;
          voxels.push(
            Object.freeze({
              id: `v${idx}`,
              x,
              y,
              z,
              zone: dist <= coreRadiusMm + 0.01 ? 'core' : 'infiltration',
            }),
          );
        }
      }
    }
  }
  return Object.freeze(voxels);
}

function freezeSite(site) {
  return Object.freeze({
    ...site,
    point: Object.freeze([...site.point]),
  });
}

function freezeThreshold(entry) {
  return Object.freeze({
    ...entry,
    validTasks: Object.freeze([...entry.validTasks]),
  });
}

function buildScenario(spec) {
  const voxels = buildTumorVoxelGrid(
    spec.tumorCenter,
    spec.tumorRadiusMm ?? 12,
    spec.tumorCoreRadiusMm ?? 8,
    5,
  );
  const thresholds = {};
  for (const [tractId, cfg] of Object.entries(spec.tract_thresholds)) {
    thresholds[tractId] = freezeThreshold(cfg);
  }
  return Object.freeze({
    schemaVersion: SCENARIO_SCHEMA_VERSION,
    id: spec.id,
    title: spec.title,
    subtitle: spec.subtitle,
    hemisphere: spec.hemisphere,
    awake_budget_sec: spec.awake_budget_sec ?? 2700,
    battery_budget_sec: spec.battery_budget_sec,
    seizure_threshold_ma: spec.seizure_threshold_ma,
    recommended_tasks: Object.freeze([...spec.recommended_tasks]),
    optimal_loadout: Object.freeze([...(spec.optimal_loadout ?? spec.recommended_tasks)]),
    visual_field_target_quadrant: spec.visual_field_target_quadrant ?? null,
    clinical_vignette: spec.clinical_vignette,
    learning_objectives: Object.freeze([...spec.learning_objectives]),
    corticalTaskSites: Object.freeze((CORTICAL_TASK_SITES[spec.id] ?? []).map(site =>
      freezeSite({ ...site, responses: Object.freeze({ ...site.responses }) })
    )),
    tumor_mesh: Object.freeze({
      center: Object.freeze([...spec.tumorCenter]),
      radiusMm: spec.tumorRadiusMm ?? 12,
      voxelSizeMm: 5,
      voxels,
    }),
    craniotomy_window: Object.freeze({
      center: Object.freeze([...spec.craniotomy.center]),
      normal: normalizeVec3(spec.craniotomy.normal),
      radiusMm: spec.craniotomy.radiusMm,
      cameraPos: Object.freeze([...spec.craniotomy.cameraPos]),
      cameraTarget: Object.freeze([...spec.craniotomy.cameraTarget]),
      minDistance: spec.craniotomy.minDistance ?? 65,
      maxDistance: spec.craniotomy.maxDistance ?? 240,
      exposedCorticalSites: Object.freeze(spec.craniotomy.exposedCorticalSites.map(freezeSite)),
    }),
    tract_thresholds: Object.freeze(thresholds),
    patient_profile: Object.freeze({ ...spec.patient_profile }),
  });
}

export const SCENARIOS = Object.freeze(CANONICAL_CASE_SPECS.map(buildScenario));

export function getScenarioById(id) {
  if (typeof id !== 'string') return null;
  return SCENARIOS.find((s) => s.id === id) ?? null;
}

function isVec3(v) {
  return Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
}

export function validateScenario(scenario) {
  const errors = [];
  if (!scenario || typeof scenario !== 'object') {
    return { valid: false, errors: ['Scenario must be an object'] };
  }
  if (typeof scenario.id !== 'string' || !scenario.id.trim()) errors.push('Missing scenario.id');
  if (typeof scenario.title !== 'string' || !scenario.title.trim()) errors.push('Missing scenario.title');
  if (typeof scenario.subtitle !== 'string' || !scenario.subtitle.trim()) errors.push('Missing scenario.subtitle');
  if (!VALID_HEMISPHERES.includes(scenario.hemisphere)) errors.push(`Invalid hemisphere: ${scenario.hemisphere}`);
  if (!(typeof scenario.awake_budget_sec === 'number' && scenario.awake_budget_sec > 0)) {
    errors.push('awake_budget_sec must be a positive number');
  }
  if (!(typeof scenario.battery_budget_sec === 'number' && scenario.battery_budget_sec > 0)) {
    errors.push('battery_budget_sec must be a positive number');
  }
  if (!(typeof scenario.seizure_threshold_ma === 'number' && scenario.seizure_threshold_ma >= 1)) {
    errors.push('seizure_threshold_ma must be >= 1');
  }
  if (!Array.isArray(scenario.recommended_tasks) || scenario.recommended_tasks.length === 0) {
    errors.push('recommended_tasks must be a non-empty array');
  }
  if (typeof scenario.clinical_vignette !== 'string' || !scenario.clinical_vignette.trim()) {
    errors.push('Missing clinical_vignette');
  }
  if (!Array.isArray(scenario.learning_objectives) || scenario.learning_objectives.length === 0) {
    errors.push('learning_objectives must be a non-empty array');
  }

  const tm = scenario.tumor_mesh;
  if (!tm || typeof tm !== 'object') {
    errors.push('Missing tumor_mesh');
  } else {
    if (!isVec3(tm.center)) errors.push('tumor_mesh.center must be [x,y,z]');
    if (!(typeof tm.radiusMm === 'number' && tm.radiusMm > 0)) errors.push('tumor_mesh.radiusMm must be > 0');
    if (tm.voxelSizeMm !== 5) errors.push('tumor_mesh.voxelSizeMm must equal 5');
    if (!Array.isArray(tm.voxels) || tm.voxels.length < 30 || tm.voxels.length > 100) {
      errors.push(`tumor_mesh.voxels length must be 30..100, got ${tm.voxels?.length}`);
    } else {
      const seenIds = new Set();
      let hasCore = false;
      let hasInf = false;
      for (const v of tm.voxels) {
        if (!v || typeof v.id !== 'string' || seenIds.has(v.id)) {
          errors.push(`Duplicate or invalid voxel id: ${v?.id}`);
          break;
        }
        seenIds.add(v.id);
        if (![v.x, v.y, v.z].every((n) => typeof n === 'number' && Number.isFinite(n))) {
          errors.push(`Non-finite voxel coords for ${v.id}`);
          break;
        }
        if (!VALID_ZONES.includes(v.zone)) {
          errors.push(`Invalid voxel zone for ${v.id}: ${v.zone}`);
          break;
        }
        if (v.zone === 'core') hasCore = true;
        if (v.zone === 'infiltration') hasInf = true;
      }
      if (!hasCore || !hasInf) errors.push('tumor_mesh.voxels must contain both core and infiltration zones');
    }
  }

  const sites = scenario.corticalTaskSites ?? [];
  if (!Array.isArray(sites)) {
    errors.push('corticalTaskSites must be an array');
  } else {
    const ids = new Set();
    for (const site of sites) {
      if (!site?.id || ids.has(site.id) || !isVec3(site.point)) {
        errors.push('Cortical task sites require unique IDs and finite coordinates');
        continue;
      }
      ids.add(site.id);
      const responses = Object.entries(site.responses ?? {});
      if (!responses.length || responses.some(([task, deficit]) =>
        !scenario.recommended_tasks?.includes(task) || !VALID_DEFICIT_TYPES.includes(deficit)
      )) errors.push(`Invalid cortical response for ${site.id}`);
    }
  }

  const tt = scenario.tract_thresholds;
  if (!tt || typeof tt !== 'object' || Object.keys(tt).length === 0) {
    errors.push('Missing or empty tract_thresholds');
  } else {
    for (const [tractId, cfg] of Object.entries(tt)) {
      if (!cfg || typeof cfg !== 'object') {
        errors.push(`Invalid threshold config for ${tractId}`);
        continue;
      }
      if (typeof cfg.label !== 'string' || !cfg.label.trim()) errors.push(`Missing label for ${tractId}`);
      if (!(typeof cfg.thresholdMa === 'number' && cfg.thresholdMa >= 1 && cfg.thresholdMa <= 10)) {
        errors.push(`Invalid thresholdMa for ${tractId}: ${cfg.thresholdMa}`);
      }
      if (!Array.isArray(cfg.validTasks) || cfg.validTasks.length === 0) {
        errors.push(`Invalid task coverage for ${tractId}`);
      }
      if (!VALID_DEFICIT_TYPES.includes(cfg.deficitType)) {
        errors.push(`Invalid deficitType for ${tractId}: ${cfg.deficitType}`);
      }
      if (typeof cfg.symptom !== 'string' || !cfg.symptom.trim()) errors.push(`Missing symptom for ${tractId}`);
      if (typeof cfg.critical !== 'boolean') errors.push(`critical must be boolean for ${tractId}`);
    }
  }

  const cw = scenario.craniotomy_window;
  if (!cw || typeof cw !== 'object') {
    errors.push('Missing craniotomy_window');
  } else {
    if (!isVec3(cw.center)) errors.push('craniotomy_window.center must be [x,y,z]');
    if (!isVec3(cw.normal)) {
      errors.push('craniotomy_window.normal must be [nx,ny,nz]');
    } else {
      const mag = Math.hypot(cw.normal[0], cw.normal[1], cw.normal[2]);
      if (Math.abs(mag - 1) > 0.02) errors.push(`craniotomy_window.normal must be unit length, got ${mag}`);
    }
    if (!(typeof cw.radiusMm === 'number' && cw.radiusMm > 0)) errors.push('craniotomy_window.radiusMm must be > 0');
    if (!isVec3(cw.cameraPos)) errors.push('craniotomy_window.cameraPos must be [x,y,z]');
    if (!isVec3(cw.cameraTarget)) errors.push('craniotomy_window.cameraTarget must be [x,y,z]');
    if (!(typeof cw.minDistance === 'number' && typeof cw.maxDistance === 'number' && cw.minDistance < cw.maxDistance)) {
      errors.push('craniotomy_window minDistance must be < maxDistance');
    }
    if (!Array.isArray(cw.exposedCorticalSites) || cw.exposedCorticalSites.length === 0) {
      errors.push('craniotomy_window.exposedCorticalSites must be non-empty');
    } else {
      for (const site of cw.exposedCorticalSites) {
        if (!site || typeof site.id !== 'string' || !site.id) errors.push('Site missing id');
        if (typeof site.label !== 'string' || !site.label) errors.push(`Site ${site?.id} missing label`);
        if (!isVec3(site.point)) errors.push(`Site ${site?.id} invalid point`);
        if (typeof site.gyrus !== 'string' || !site.gyrus) errors.push(`Site ${site?.id} missing gyrus`);
        if (site.tractId && (!tt || !(site.tractId in tt))) {
          errors.push(`Site ${site.id} references tractId ${site.tractId} not in tract_thresholds`);
        }
      }
    }
  }

  const pp = scenario.patient_profile;
  if (!pp || typeof pp !== 'object') {
    errors.push('Missing patient_profile');
  } else {
    if (typeof pp.name !== 'string' || !pp.name) errors.push('patient_profile.name required');
    if (!(typeof pp.age === 'number' && pp.age > 0)) errors.push('patient_profile.age must be > 0');
    if (!['right', 'left', 'ambidextrous'].includes(pp.handedness)) errors.push('Invalid patient_profile.handedness');
    if (!(typeof pp.baselineLatencyMs === 'number' && pp.baselineLatencyMs > 0)) {
      errors.push('patient_profile.baselineLatencyMs must be > 0');
    }
    if (!(typeof pp.fatigueRate === 'number' && pp.fatigueRate >= 0)) {
      errors.push('patient_profile.fatigueRate must be >= 0');
    }
    if (typeof pp.speechStyle !== 'string' || !pp.speechStyle) errors.push('patient_profile.speechStyle required');
    for (const [task, cfg] of Object.entries(pp.baselineDeficits ?? {})) {
      if (!scenario.recommended_tasks?.includes(task) || !VALID_DEFICIT_TYPES.includes(cfg?.deficitType)
        || !(cfg.errorRate > 0 && cfg.errorRate < 1)) errors.push(`Invalid baseline deficit for ${task}`);
    }
  }

  return { valid: errors.length === 0, errors };
}
