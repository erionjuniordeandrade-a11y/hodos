// Case variety for the awake mapping simulator: each anatomy can be played as a
// primary low-grade glioma, a high-grade glioma or a redo operation. Fictional teaching
// cases. Every number here is a simulation parameter with no clinical source.
// Pure browser-native ESM; zero DOM dependencies.

export const CASE_VARIANTS = Object.freeze([
  Object.freeze({ id: 'primary_lgg', label: 'Primary low-grade glioma' }),
  Object.freeze({ id: 'hgg', label: 'High-grade glioma' }),
  Object.freeze({ id: 'redo', label: 'Redo operation' }),
]);

const HGG_AD_THRESHOLD_FACTOR = 0.8;
const HGG_EDEMA_SWELLING_MM = 0.8;
const HGG_BASELINE_ERROR_RATE = 0.15;
const NECROSIS_RADIUS_MM = 5;
const REDO_TRACTION_PAIN_FACTOR = 1.5;
const REDO_BASELINE_ERROR_RATE = 0.2;
const REDO_SITE_SHIFT_MM = 6;
const SCAR_VOXEL_FRACTION = 0.2;

// The first task a case recommends from this list carries its baseline deficit.
const BASELINE_BY_TASK = Object.freeze([
  ['do80_naming', 'anomia'],
  ['pptt_semantic', 'semantic_paraphasia'],
  ['repetition_phonological', 'phonological_paraphasia'],
  ['line_bisection', 'neglect_shift'],
  ['counting', 'hesitation'],
]);

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const point = (v) => [v.x, v.y, v.z];

function baselineDeficits(scenario, errorRate) {
  const hit = BASELINE_BY_TASK.find(([task]) => scenario.recommended_tasks.includes(task));
  return hit ? Object.freeze({ [hit[0]]: Object.freeze({ deficitType: hit[1], errorRate }) }) : Object.freeze({});
}

function build(scenario, variant, changes) {
  return Object.freeze({
    ...scenario,
    ...changes,
    variant,
    pathology: Object.freeze({
      necroticVoxelIds: Object.freeze([]), scarVoxelIds: Object.freeze([]),
      edemaSwellingMm: 0, tractionPainFactor: 1, ...changes.pathology,
    }),
  });
}

function highGrade(scenario) {
  const { center, voxels } = scenario.tumor_mesh;
  const necrotic = voxels.filter((v) => v.zone === 'core' && dist(point(v), center) <= NECROSIS_RADIUS_MM + 0.01);
  return build(scenario, 'hgg', {
    title: scenario.title.replace(/\bLGG\b|\bGlioma\b/, 'High-Grade Glioma'),
    subtitle: `${scenario.subtitle} · necrotic core, edema, irritable cortex`,
    clinical_vignette: `${scenario.clinical_vignette} High-grade variant: for this session, read the lesion instead as a ring-enhancing high-grade glioma with a necrotic core and vasogenic edema. The edematous brain bulges at a lower EtCO₂, afterdischarges start at a lower current, and the patient already makes occasional task errors before any stimulation.`,
    seizure_threshold_ma: Math.max(1, Number((scenario.seizure_threshold_ma * HGG_AD_THRESHOLD_FACTOR).toFixed(1))),
    patient_profile: Object.freeze({
      ...scenario.patient_profile, baselineDeficits: baselineDeficits(scenario, HGG_BASELINE_ERROR_RATE),
    }),
    pathology: {
      grade: 'high', necroticVoxelIds: Object.freeze(necrotic.map((v) => v.id)), edemaSwellingMm: HGG_EDEMA_SWELLING_MM,
    },
  });
}

/** Move a functional site along the cortex, around the axis of the craniotomy window. */
function displace(site, window) {
  const [nx, ny, nz] = window.normal;
  const r = site.point.map((x, i) => x - window.center[i]);
  let t = [ny * r[2] - nz * r[1], nz * r[0] - nx * r[2], nx * r[1] - ny * r[0]];
  if (Math.hypot(...t) < 0.5) t = Math.abs(nx) < 0.9 ? [0, -nz, ny] : [-nz, 0, nx];
  const k = REDO_SITE_SHIFT_MM / Math.hypot(...t);
  return Object.freeze({ ...site, point: Object.freeze(site.point.map((x, i) => Number((x + t[i] * k).toFixed(1)))) });
}

function redo(scenario) {
  const window = scenario.craniotomy_window;
  const bySurface = [...scenario.tumor_mesh.voxels].sort((a, b) => dist(point(a), window.center) - dist(point(b), window.center));
  const scar = bySurface.slice(0, Math.max(3, Math.round(bySurface.length * SCAR_VOXEL_FRACTION)));
  return build(scenario, 'redo', {
    title: `${scenario.title} · Redo`,
    subtitle: `${scenario.subtitle} · scar, displaced function`,
    clinical_vignette: `${scenario.clinical_vignette} Redo variant: for this session, this is a second operation for recurrence. Scar binds the superficial tumor to the dura and pia, so traction hurts more. Function has reorganized since the first resection: the mapped sites no longer sit where the anatomy predicts, and the patient carries a deficit from the first operation.`,
    corticalTaskSites: Object.freeze(scenario.corticalTaskSites.map((site) => displace(site, window))),
    patient_profile: Object.freeze({
      ...scenario.patient_profile, baselineDeficits: baselineDeficits(scenario, REDO_BASELINE_ERROR_RATE),
    }),
    pathology: {
      grade: 'recurrent', scarVoxelIds: Object.freeze(scar.map((v) => v.id)), tractionPainFactor: REDO_TRACTION_PAIN_FACTOR,
    },
  });
}

/** The case as played: the base scenario for 'primary_lgg' or an unknown id. */
export function applyCaseVariant(scenario, variantId) {
  if (variantId === 'hgg') return highGrade(scenario);
  if (variantId === 'redo') return redo(scenario);
  return scenario;
}
