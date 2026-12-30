import {PARCEL_NAMES, parcelSearchTerms} from '../viewer/atlas_parcel_names.js';
import {LESSONS} from '../viewer/lesson_content.js';
import {normalizeQuickSearch} from '../viewer/quick_search_match.js';
import {tractFamiliesFor} from './tract-data-projection.mjs';
import {PRACTICE_TOOLS} from './site-shell.mjs';

const MAX_BYTES = 30_000;

// Search vocabulary only. A deficit is emitted only when a tract has a matching
// injury label or protocol error signature in the teaching registries.
const DEFICIT_TERMS = [
  'abulia', 'acquired prosopagnosia', 'alexia', 'allocentric neglect', 'amnesia',
  'amnestic syndrome', 'anarthria', 'anomia', 'apathy', 'apraxia of speech',
  'aprosodia', 'cerebellar mutism', 'conduction aphasia', 'dysarthria', 'neglect',
  'optic ataxia', 'phonemic paraphasia', 'phonological paraphasia', 'proper-name anomia',
  'prosopagnosia', 'pure alexia', 'quadrantanopia', 'semantic paraphasia', 'SMA syndrome',
  'speech arrest', 'visual field deficit', 'word-finding difficulty',
];
const TERM_VARIANTS = {
  'phonemic paraphasia': ['phonemic paraphasias'],
  'semantic paraphasia': ['semantic paraphasias'],
  'speech arrest': ['speech initiation arrest'],
};
const PRIMARY_TRACTS = {
  'apraxia of speech': 'SLF3',
  dysarthria: 'SLF3',
  neglect: 'SLF2',
  'phonological paraphasia': 'AF',
  'pure alexia': 'ILF',
  'semantic paraphasia': 'IFOF',
  'SMA syndrome': 'FAT',
  'visual field deficit': 'OR',
};
const DEFICIT_LESSONS = {
  'speech arrest': 'language-networks',
  anomia: 'language-networks',
};
const DEFICIT_RELATED_OVERRIDES = {
  anomia: ['IFOF', 'AF', 'ILF', 'UF'],
  'semantic paraphasia': ['EMC'],
  'pure alexia': ['VOF'],
};
const TRACT_SEARCH_TERMS = {
  AF: ['Broca', 'aphasia', 'afasia', 'fasciculo arqueado'],
  CST: ['trato corticoespinal', 'weakness', 'foot drop', 'pe caido', 'hemiparesis', 'paresis', 'hemiplegia', 'fraqueza', 'hemiparesia', 'trato corticoespinhal'],
  OR: ['hemianopia', 'hemianopsia', 'visual field cut', 'radiacao optica', 'alca de meyer'],
  FAT: ['akinetic mutism', 'stuttering', 'mutismo acinetico', 'gagueira', 'trato frontal obliquo'],
  SLF2: ['hemispatial neglect', 'negligencia hemiespacial', 'negligencia'],
  SLF3: ['apraxia de fala', 'disartria'],
  IFOF: ['parafasia semantica'],
  ILF: ['leitura', 'alexia pura'],
  VOF: ['leitura'],
  F: ['memoria', 'fornice'],
  CC: ['corpo caloso'],
  UF: ['fasciculo uncinado'],
  DRTT: ['mutismo cerebelar'],
};
// Resident-facing labels for the specified installed codes absent from PARCEL_NAMES.
const EXTRA_PARCEL_NAMES = {
  TE1p: 'Posterior temporal cortex',
  IFJa: 'Anterior inferior frontal junction',
  43: 'Orofacial sensorimotor operculum',
  OP4: 'Parietal operculum',
  '8BM': 'Medial prefrontal cortex',
  p24: 'Posterior area 24',
};
// Former names stay searchable; the result shows the canonical name.
const PRACTICE_SEARCH_TERMS = {
  'lesion-lab': ['lesion sphere'],
  'awake-sim': ['awake sim', 'awake mapping sim', 'awake craniotomy'],
  testing: ['monitoring vs mapping', 'testing map'],
  drills: ['90 sec puzzles', 'surgical puzzles'],
  'case-conference': ['cases', 'glioma case'],
  mips: ['minimally invasive parafascicular surgery', 'corridors'],
  connections: ['connections graph', 'published studies'],
};
const PARCEL_ALIAS_CODES = new Set(['4', '3b', '44', '45', '6ma', 'SFL', 'A1', 'PSL', 'PGi', 'PGs', 'V1', 'FFC', 'H']);

function uniqueTerms(values, excluded = []) {
  const seen = new Set(excluded.map(normalizeQuickSearch));
  return values.filter(value => {
    const term = normalizeQuickSearch(value);
    if (!term || seen.has(term)) return false;
    seen.add(term);
    return true;
  });
}

function deficitTerms(text) {
  const words = ' ' + normalizeQuickSearch(text) + ' ';
  return DEFICIT_TERMS.filter(term => [term, ...(TERM_VARIANTS[term] ?? [])]
    .some(label => words.includes(' ' + normalizeQuickSearch(label) + ' ')));
}

function tractHit(tract) {
  const {id, title, bundleIds} = tract;
  const aliases = uniqueTerms(tract.aliases, [id, title, ...bundleIds]);
  const keywords = uniqueTerms([
    ...(TRACT_SEARCH_TERMS[id] ?? []),
    ...tract.deficits.filter(note => tractFamiliesFor(note.subject).length === 1).map(note => note.target),
    ...tract.monitoring.filter(note => tractFamiliesFor(note.subject).length === 1).map(note => note.target),
    ...tract.protocols.flatMap(protocol => [
      ...deficitTerms(protocol.errorSignature),
      ...protocol.mappingTasks.map(task => task.name),
      ...protocol.monitoringTasks.map(task => task.name),
    ]),
  ], [id, title, ...aliases]);
  return {k: 'tract', id, t: title, b: bundleIds,
    ...(aliases.length ? {s: aliases} : {}), ...(keywords.length ? {q: keywords} : {})};
}

function deficitHits(tracts) {
  const groups = new Map();
  function add(label, tract, sourceIds, exact) {
    const key = normalizeQuickSearch(label);
    const group = groups.get(key) ?? {label, candidates: []};
    const shared = sourceIds.length > 1;
    const rank = exact ? 3 : shared ? 1 : 2;
    const existing = group.candidates.find(candidate => candidate.tract === tract && candidate.shared === shared);
    if (existing) existing.rank = Math.max(existing.rank, rank);
    else group.candidates.push({tract, shared, rank});
    groups.set(key, group);
  }
  for (const tract of tracts) {
    for (const {subject, target} of tract.deficits) {
      const sourceIds = tractFamiliesFor(subject);
      const terms = deficitTerms(target);
      for (const term of terms) add(term, tract, sourceIds, normalizeQuickSearch(term) === normalizeQuickSearch(target));
      if (target.length <= 49 && !terms.length) add(target, tract, sourceIds, true);
    }
    for (const protocol of tract.protocols) {
      for (const term of deficitTerms(protocol.errorSignature)) add(term, tract, protocol.families, false);
    }
  }
  // Related reading may live in a sourced discussion rather than a
  // quotation. These are study destinations, not a diagnostic classifier.
  for(const [term,id] of Object.entries({
    'SMA syndrome':'FAT', 'phonemic paraphasia':'AF', 'cerebellar mutism':'DRTT',
    'pure alexia':'ILF', 'speech arrest':'AF', 'anomia':'IFOF', 'amnesia':'F', 'abulia':'TR_A', 'apathy':'C_FP',
  })){
    const tract=tracts.find(t=>t.id===id);
    if(tract&&!groups.has(normalizeQuickSearch(term))) add(term,tract,[id],false);
  }
  return [...groups.values()].map(({label, candidates}) => {
    const preferred = PRIMARY_TRACTS[label];
    candidates.sort((a, b) => Number(b.tract.id === preferred) - Number(a.tract.id === preferred) ||
      Number(a.shared) - Number(b.shared) || b.rank - a.rank);
    const {tract, shared} = candidates[0];
    const teachingLesson = DEFICIT_LESSONS[label];
    const alternatives = DEFICIT_RELATED_OVERRIDES[label] ?? [...new Set(candidates
      .filter(candidate => !candidate.shared && (candidate.rank === 3 || teachingLesson))
      .map(candidate => candidate.tract.id))];
    if (teachingLesson && candidates.some(candidate => candidate.tract.lessons.some(lesson => lesson.id === teachingLesson))) {
      return {k: 'deficit', t: label, r: teachingLesson, v: alternatives};
    }
    // Broad family evidence should link to its teaching context when it cannot
    // distinguish a single atlas subdivision.
    if (shared) {
      const lesson = tract.lessons.find(item => item.id === 'medial-system' || item.id === 'attention-networks') ??
        tract.lessons[0];
      return lesson
        ? {k: 'deficit', t: label, r: lesson.id}
        : {k: 'deficit', t: label, u: '/testing#lookupSection'};
    }
    const related = alternatives.filter(id => id !== tract.id);
    return {k: 'deficit', t: label, r: tract.id, ...(related.length ? {v: related} : {})};
  });
}

function parcelHits(surface) {
  const {L, R} = surface.sets.glasser.regions;
  const areas = new Map(Object.entries(L).map(([id, label]) => [label, id]));
  return Object.entries({...PARCEL_NAMES, ...EXTRA_PARCEL_NAMES}).map(([id, title]) => {
    const area = areas.get('L_' + id + '_ROI');
    if (!area || R[area] !== 'R_' + id + '_ROI') throw Error('Missing matching atlas parcel IDs for ' + id);
    const terms = PARCEL_ALIAS_CODES.has(id) && parcelSearchTerms(id);
    const aliases = terms && terms.startsWith('Broca ') ? {s: ['Broca']} : {};
    return {k: 'parcel', id, t: title, p: Number(area), ...aliases, ...(terms ? {q: [terms]} : {})};
  });
}

/**
 * Wire fields: k=result kind, id=atlas code or lesson ID, t=display title,
 * p=installed parcel ID, b=installed tract bundle IDs, r=deficit destination ID,
 * v=additional supported tract IDs, s=search aliases, q=lower-priority keywords,
 * u=explicit destination URL when no target ID exists (practice tools and some deficits).
 */
export function generateSearchIndex({tracts, surface}) {
  const hits = tracts.map(tractHit);
  const practice = PRACTICE_TOOLS.map(({key, name, href}) => ({
    k: 'practice', id: key, t: name, u: href.replace(/^\.\//, '/').replace(/\.html$/, ''),
    q: PRACTICE_SEARCH_TERMS[key],
  }));
  const clinical = [
    {k:'topic', t:'Left insular glioma', u:'/practice#left-insular-glioma', s:['insular glioma','glioma insular','left insula']},
    {k:'topic', t:'Auditory monitoring · CN VIII', u:'/testing?q=BAEP#lookupSection', s:['BAEP','BAER','ABR','CN VIII','CN8','auditory brainstem response']},
    {k:'topic', t:'D-wave monitoring', u:'/testing?q=D-wave#lookupSection', s:['D-wave','D wave','Dwave']},
    {k:'topic', t:'Afterdischarges during stimulation', u:'/labs/drills?puzzle=2', s:['afterdischarge','after-discharge','ECoG']},
    {k:'topic', t:'Deep landmarks · reference index', u:'/practice#landmarks', s:['STN','subthalamic nucleus','substantia nigra','red nucleus','facial colliculus','anterior choroidal','anterior choroidal artery']},
  ];
  const topics = {
    'insular-floor':['lenticulostriate','lenticulostriates','perforators','corona radiata'],
    'internal-capsule':['PLIC','ALIC','posterior limb','genu'],
    'optic-radiation':['temporal lobectomy','anterior temporal lobectomy','temporal resection'],
    'reading-route':['alexia without agraphia'],
  };
  const index = [...clinical,...hits, ...deficitHits(tracts), ...parcelHits(surface), ...LESSONS.map(({id, title}) => ({
    k: 'lesson', id, t: title, s:topics[id],
  })), ...practice];
  const json = JSON.stringify(index);
  const bytes = Buffer.byteLength(json);
  if (bytes >= MAX_BYTES) throw Error('Hodos search index exceeds its byte budget: ' + bytes);
  return json;
}
