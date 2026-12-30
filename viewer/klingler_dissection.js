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
    depth: 'Superficial landmarks · 0% display peel',
    peel: 0,
    surface: 100,
    deep: false,
    stems: Object.freeze([]),
    ghostStems: Object.freeze([]),
    pmid: '15137609',
    note: 'Find the Sylvian fissure and the opercula. A microsurgical study compared their surface landmarks with the insular gyri underneath.',
  }),
  Object.freeze({
    id: 'perisylvian',
    step: 1,
    short: 'SLF / AF',
    title: '2. Superficial perisylvian layer',
    depth: 'Perisylvian view · 28% display peel',
    peel: 28,
    surface: 38,
    deep: false,
    stems: Object.freeze(['SLF2', 'SLF3', 'AF', 'FAT']),
    ghostStems: Object.freeze([]),
    pmid: '25782434',
    note: 'Compare SLF II and III. In a tractography study, the most frequent parietal connections were the angular and supramarginal gyri, respectively.',
  }),
  Object.freeze({
    id: 'capsules',
    step: 2,
    short: 'IFOF / UF',
    title: '3. Temporal stem and neighbouring pathways',
    depth: 'Ventral stem & limen insulae · 50% display peel',
    peel: 50,
    surface: 26,
    deep: false,
    stems: Object.freeze(['IFOF', 'UF', 'ILF', 'MdLF', 'EMC']),
    ghostStems: Object.freeze(['AF']),
    pmid: '25859806',
    note: 'Follow the uncinate and IFOF near the limen. Dissection showed the uncinate anterior to the IFOF beneath the inferior limiting sulcus.',
  }),
  Object.freeze({
    id: 'sagittal',
    step: 3,
    short: 'Optic / Cing',
    title: '4. Sagittal stratum and optic radiation',
    depth: 'Periventricular stratum · 68% display peel',
    peel: 68,
    surface: 18,
    deep: true,
    stems: Object.freeze(['OR', 'VOF', 'C_FP', 'C_PH']),
    ghostStems: Object.freeze(['IFOF']),
    pmid: '31363919',
    note: 'Trace the optic radiation relative to the IFOF. In dissected specimens, the optic radiation lay deeper in the sagittal stratum.',
  }),
  Object.freeze({
    id: 'internal-capsule',
    step: 4,
    short: 'Int. Capsule',
    title: '5. Internal capsule and projection fan',
    depth: 'Corona radiata & subcortex · 84% display peel',
    peel: 84,
    surface: 12,
    deep: true,
    stems: Object.freeze(['CST', 'TR_A', 'TR_S', 'TR_P']),
    ghostStems: Object.freeze(['OR']),
    pmid: '15665224',
    note: 'Trace the corticospinal tract into the internal capsule. The linked study used diffusion tractography to examine its organization in the posterior limb.',
  }),
  Object.freeze({
    id: 'midline',
    step: 5,
    short: 'Midline Core',
    title: '6. Commissures and fornix',
    depth: 'Interhemispheric core · 100% display peel',
    peel: 100,
    surface: 8,
    deep: true,
    stems: Object.freeze(['CC', 'F', 'AC']),
    ghostStems: Object.freeze(['CST']),
    pmid: '16854598',
    note: 'Compare the corpus callosum, fornix and anterior commissure. The linked study reconstructed callosal fibres by cortical destination.',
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
