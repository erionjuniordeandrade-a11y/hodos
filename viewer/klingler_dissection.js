/**
 * Klingler stepwise lateral-to-medial white matter dissection state machine.
 * Pure data + transitions (no DOM, no THREE) so node tests verify every bundle ID
 * and state transition directly against tracts.json.
 *
 * Group-average HCP1065 reference anatomy, educational draft only.
 */

const hemiId = (stem, hemi) => (stem === 'CC' || stem === 'AC' ? stem : `${stem}_${hemi}`);

export const KLINGLER_STRATA = Object.freeze([
  Object.freeze({
    id: 'cortex',
    step: 0,
    short: 'Cortex',
    title: '1. Intact cortical surface',
    depth: 'Superficial landmarks · 0% peel',
    peel: 0,
    surface: 100,
    deep: false,
    stems: Object.freeze([]),
    ghostStems: Object.freeze([]),
    note: 'Orient the Sylvian fissure, central sulcus, inferior frontal gyrus (pars opercularis and triangularis), supramarginal gyrus, and superior temporal gyrus before decortication.',
  }),
  Object.freeze({
    id: 'perisylvian',
    step: 1,
    short: 'SLF / AF',
    title: '2. Superficial perisylvian layer',
    depth: 'After decortication · 28% peel',
    peel: 28,
    surface: 38,
    deep: false,
    stems: Object.freeze(['SLF2', 'SLF3', 'AF', 'FAT']),
    ghostStems: Object.freeze([]),
    note: 'Removing lateral frontoparietal and temporal cortex exposes the dorsal perisylvian arc: SLF II and III, the arcuate fasciculus curving around the posterior insular point, and the frontal aslant tract medially.',
  }),
  Object.freeze({
    id: 'capsules',
    step: 2,
    short: 'IFOF / UF',
    title: '3. Extreme and external capsule',
    depth: 'Ventral stem & limen insulae · 50% peel',
    peel: 50,
    surface: 26,
    deep: false,
    stems: Object.freeze(['IFOF', 'UF', 'ILF', 'MdLF', 'EMC']),
    ghostStems: Object.freeze(['AF']),
    note: 'Peeling the SLF/AF complex and insular cortex uncovers the ventral language and semantic stem: IFOF and uncinate fasciculus converging through the limen insulae, flanked by ILF and MdLF.',
  }),
  Object.freeze({
    id: 'sagittal',
    step: 3,
    short: 'Optic / Cing',
    title: '4. Sagittal stratum and optic radiation',
    depth: 'Periventricular stratum · 68% peel',
    peel: 68,
    surface: 18,
    deep: true,
    stems: Object.freeze(['OR', 'VOF', 'C_FP', 'C_PH']),
    ghostStems: Object.freeze(['IFOF']),
    note: 'Deep to the IFOF at the temporal stem lies the optic radiation (Meyer loop wrapping the temporal horn) alongside the vertical occipital fasciculus and medial cingulum.',
  }),
  Object.freeze({
    id: 'internal-capsule',
    step: 4,
    short: 'Int. Capsule',
    title: '5. Internal capsule and projection fan',
    depth: 'Corona radiata & subcortex · 84% peel',
    peel: 84,
    surface: 12,
    deep: true,
    stems: Object.freeze(['CST', 'TR_A', 'TR_S', 'TR_P']),
    ghostStems: Object.freeze(['OR']),
    note: 'Clearing the association strata exposes the projection core: corticospinal fibers and anterior, superior, and posterior thalamic radiations framing the putamen, caudate, and thalamus.',
  }),
  Object.freeze({
    id: 'midline',
    step: 5,
    short: 'Midline Core',
    title: '6. Commissural and midline floor',
    depth: 'Interhemispheric core · 100% peel',
    peel: 100,
    surface: 8,
    deep: true,
    stems: Object.freeze(['CC', 'F', 'AC']),
    ghostStems: Object.freeze(['CST']),
    note: 'The deepest Klingler plane reveals the corpus callosum roof, the fornix arching over the thalamus, and the anterior commissure crossing the midline.',
  }),
]);

export const INITIAL_KLINGLER = Object.freeze({
  active: false,
  step: 0,
  hemi: 'L',
  dec: false,
});

export function klinglerLayer(state) {
  const index = Math.max(0, Math.min(KLINGLER_STRATA.length - 1, Number(state.step) || 0));
  const hemi = state.hemi === 'R' ? 'R' : 'L';
  const stratum = KLINGLER_STRATA[index];
  return {
    ...stratum,
    hemi,
    view: hemi === 'R' ? 'right' : 'left',
    bundles: stratum.stems.map(stem => hemiId(stem, hemi)),
    ghost: stratum.ghostStems.map(stem => hemiId(stem, hemi)),
  };
}

export function klinglerTransition(state, event) {
  const max = KLINGLER_STRATA.length - 1;
  switch (event?.type) {
    case 'enter':
      return {
        active: true,
        step: Math.max(0, Math.min(max, Number(event.step ?? state.step) || 0)),
        hemi: event.hemi === 'R' ? 'R' : event.hemi === 'L' ? 'L' : state.hemi,
        dec: Boolean(event.dec ?? state.dec),
      };
    case 'exit':
      return { ...state, active: false };
    case 'step': {
      const next = Math.max(0, Math.min(max, Number(event.step) || 0));
      return { ...state, step: next };
    }
    case 'next':
      return { ...state, step: Math.min(max, state.step + 1) };
    case 'prev':
      return { ...state, step: Math.max(0, state.step - 1) };
    case 'hemi':
      return { ...state, hemi: event.hemi === 'R' ? 'R' : 'L' };
    case 'dec':
      return { ...state, dec: event.on === undefined ? !state.dec : Boolean(event.on) };
    default:
      return state;
  }
}
