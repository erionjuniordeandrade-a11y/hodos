// A selection in the group atlas retrieves a study of that pathway.
// Search radius and sample counts describe the viewer geometry alone.
import {CONNECTION_ROWS} from './connections_data.js';

function info(id, name, family, colorHex, subject, target, lessonId) {
  const row = CONNECTION_ROWS.find(r => r[0] === subject && r[3] === target);
  if (!row?.[8]) throw new Error(`Missing study for ${id}`);
  return Object.freeze({id, name, family, colorHex, summary: row[5], method: row[6],
    pmid: row[8], lessonHref: `./atlas?lesson=${lessonId}`});
}

export const HERO_TRACT_INFO = Object.freeze({
  AF_L: info('AF_L', 'Left arcuate fasciculus', 'Association', 0x38e8ff, 'arcuate fasciculus', 'phonological paraphasia', 'language-networks'),
  IFOF_L: info('IFOF_L', 'Left inferior fronto-occipital fasciculus', 'Association', 0xffc857, 'IFOF', 'semantic paraphasia', 'ventral-stream'),
  SLF2_L: info('SLF2_L', 'Left SLF II', 'Association', 0xa78bfa, 'SLF-2', 'angular gyrus', 'attention-networks'),
  SLF3_L: info('SLF3_L', 'Left SLF III (ventral premotor)', 'Association', 0x60a5fa, 'SLF-3', 'supramarginal gyrus', 'language-networks'),
  FAT_L: info('FAT_L', 'Left frontal aslant tract', 'Association', 0x4ef0a5, 'FAT', 'difficulty completing a sentence', 'fat-language'),
  CST_L: info('CST_L', 'Left corticospinal tract', 'Projection', 0xff6b9d, 'CST', 'motor function', 'motor-cst'),
  ILF_L: info('ILF_L', 'Left inferior longitudinal fasciculus', 'Association', 0xfb923c, 'ILF', 'alexia', 'ventral-stream'),
  OR_L: info('OR_L', 'Left optic radiation', 'Projection', 0xbef264, 'optic radiation', 'diagonal picture naming', 'optic-radiation'),
  UF_L: info('UF_L', 'Left uncinate fasciculus', 'Association', 0xf472b6, 'uncinate fasciculus', 'proper-name anomia', 'limen-crossroads'),
  AF_R: info('AF_R', 'Right arcuate fasciculus', 'Association', 0x22d3ee, 'arcuate fasciculus', 'SLF', 'language-networks'),
  SLF2_R: info('SLF2_R', 'Right SLF II', 'Association', 0x8b5cf6, 'SLF-2', 'neglect', 'attention-networks'),
  SLF3_R: info('SLF3_R', 'Right SLF III', 'Association', 0x3b82f6, 'SLF-3', 'supramarginal gyrus', 'attention-networks'),
  CST_R: info('CST_R', 'Right corticospinal tract', 'Projection', 0xff8fb7, 'CST', 'motor function', 'motor-cst'),
  CC: info('CC', 'Corpus callosum', 'Commissural', 0xe2e8f0, 'corpus callosum', 'difficulty reading in the left visual field', 'corpus-callosum'),
});
export const HERO_TRACT_IDS = Object.freeze(Object.keys(HERO_TRACT_INFO));

export function probeHeroBrain(point3, {mode = 'explore', spatialIndex, preferTractId} = {}) {
  if (!Array.isArray(point3) || point3.length !== 3 || !point3.every(Number.isFinite)) {
    throw new TypeError('probeHeroBrain needs a finite [x, y, z] point in MNI mm');
  }
  if (typeof spatialIndex?.querySphere !== 'function') throw new TypeError('Missing spatialIndex');
  const started = performance.now();
  const radiusMm = 8;
  const sphere = spatialIndex.querySphere(point3, radiusMm);
  const candidates = HERO_TRACT_IDS.filter(id => sphere.tracts[id]?.hitStreamlines > 0)
    .map(tractId => ({tractId, ...sphere.tracts[tractId]}))
    .sort((a, b) => Number(b.tractId === preferTractId) - Number(a.tractId === preferTractId)
      || b.fraction - a.fraction || a.minDistanceMm - b.minDistanceMm);
  const top = candidates[0];
  const tract = top ? HERO_TRACT_INFO[top.tractId] : null;
  const study = mode === 'map' && tract;
  return {
    mode, point3: [...point3], radiusMm, candidates, hit: Boolean(tract),
    tractId: tract?.id ?? null, tract, fraction: top?.fraction ?? 0,
    outcome: !tract ? 'empty' : study ? 'study' : 'explore',
    headline: tract?.name ?? 'No sampled pathway within the search radius',
    explanation: !tract ? 'This view samples a subset of pathways. An empty selection cannot establish functional safety.'
      : study ? `${tract.method} · ${tract.summary}`
      : `${top.hitStreamlines} of ${top.totalStreamlines} displayed streamlines of this bundle cross the search sphere.`,
    link: study ? {href: `https://pubmed.ncbi.nlm.nih.gov/${tract.pmid}/`, label: `PMID ${tract.pmid}`, lessonHref: tract.lessonHref}
      : {href: './atlas-sources', label: 'Atlas sources', lessonHref: tract?.lessonHref},
    elapsedMs: performance.now() - started,
  };
}
