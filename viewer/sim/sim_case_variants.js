// Case variety for the awake mapping simulator: each anatomy can be played as a
// primary low-grade glioma, a high-grade glioma or a redo operation. Fictional teaching
// cases. Every number here is a simulation parameter with no clinical source.
// Pure browser-native ESM; zero DOM dependencies.

export const CASE_VARIANTS = Object.freeze([
  Object.freeze({ id: 'primary_lgg', label: 'Low-grade' }),
  Object.freeze({ id: 'hgg', label: 'High-grade' }),
  Object.freeze({ id: 'redo', label: 'Redo' }),
]);

const HGG_AD_THRESHOLD_FACTOR = 0.8;
const HGG_EDEMA_SWELLING_MM = 0.8;
const HGG_BASELINE_ERROR_RATE = 0.15;
const REDO_TRACTION_PAIN_FACTOR = 1.5;
const REDO_BASELINE_ERROR_RATE = 0.2;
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
      scarVoxelIds: Object.freeze([]), silentSiteId: null,
      edemaSwellingMm: 0, tractionPainFactor: 1, ...changes.pathology,
    }),
  });
}

function highGrade(scenario) {
  return build(scenario, 'hgg', {
    title: scenario.title.replace(/\bLGG\b|\bGlioma\b/, 'High-Grade Glioma'),
    subtitle: `${scenario.subtitle} · necrotic core, edema, irritable cortex`,
    clinical_vignette: `${scenario.clinical_vignette.replace('Presumed low-grade glioma. ', '')} High-grade variant. This exercise includes a necrotic core, edema and occasional errors before stimulation.`,
    seizure_threshold_ma: Math.max(1, Number((scenario.seizure_threshold_ma * HGG_AD_THRESHOLD_FACTOR).toFixed(1))),
    patient_profile: Object.freeze({
      ...scenario.patient_profile, baselineDeficits: baselineDeficits(scenario, HGG_BASELINE_ERROR_RATE),
    }),
    pathology: {
      grade: 'high', edemaSwellingMm: HGG_EDEMA_SWELLING_MM,
    },
  });
}

function redo(scenario) {
  const window = scenario.craniotomy_window;
  const bySurface = [...scenario.tumor_mesh.voxels].sort((a, b) => dist(point(a), window.center) - dist(point(b), window.center));
  const scar = bySurface.slice(0, Math.max(3, Math.round(bySurface.length * SCAR_VOXEL_FRACTION)));
  // Reorganization: the functional site nearest the tumor no longer responds.
  const silent = [...scenario.corticalTaskSites]
    .sort((a, b) => dist(a.point, scenario.tumor_mesh.center) - dist(b.point, scenario.tumor_mesh.center))[0];
  return build(scenario, 'redo', {
    title: `${scenario.title} · Redo`,
    subtitle: `${scenario.subtitle} · scar, reorganized function`,
    clinical_vignette: `${scenario.clinical_vignette.replace('Presumed low-grade glioma. ', '')} Redo variant. This second operation includes scar, a silent cortical site and occasional errors before stimulation.`,
    corticalTaskSites: Object.freeze(scenario.corticalTaskSites.filter((site) => site !== silent)),
    patient_profile: Object.freeze({
      ...scenario.patient_profile, baselineDeficits: baselineDeficits(scenario, REDO_BASELINE_ERROR_RATE),
    }),
    pathology: {
      grade: 'recurrent', scarVoxelIds: Object.freeze(scar.map((v) => v.id)), silentSiteId: silent?.id ?? null,
      tractionPainFactor: REDO_TRACTION_PAIN_FACTOR,
    },
  });
}

/** The case as played: the base scenario for 'primary_lgg' or an unknown id. */
export function applyCaseVariant(scenario, variantId) {
  if (variantId === 'hgg') return highGrade(scenario);
  if (variantId === 'redo') return redo(scenario);
  return scenario;
}
