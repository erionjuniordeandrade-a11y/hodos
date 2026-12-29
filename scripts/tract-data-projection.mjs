import {BUNDLE_NAMES, SOURCE_NAMES} from '../viewer/atlas_glossary.js';
import {CONNECTION_ROWS} from '../viewer/connections_data.js';
import {TRACT_PROTOCOLS} from '../viewer/testing_tracts_data.js';
import {TESTING_TASKS} from '../viewer/testing_tasks_data.js';
import {TESTING_SOURCES} from '../viewer/testing_sources_data.js';
import {CLAIM_PROVENANCE, GRAPH_TO_ATLAS, PMID_RECORDS} from '../viewer/lesion_evidence.js';
import {LESSONS} from '../viewer/lesson_content.js';

export const TRACT_GROUPS = Object.freeze([
  'Association', 'Projection & Limbic', 'Commissural & Cerebellar', 'Cranial Nerves',
]);

const ATLAS_GROUPS = {
  Association: TRACT_GROUPS[0],
  Projection: TRACT_GROUPS[1],
  Commissural: TRACT_GROUPS[2],
  Cerebellum: TRACT_GROUPS[2],
  'Cranial nerve': TRACT_GROUPS[3],
};

const ALIASES = {
  AF: ['arcuate'],
  CST: ['corticospinal', 'pyramidal tract'],
  F: ['fornix'],
  UF: ['uncinate'],
  TR_S: ['superior thalamic peduncle'],
  SLF1: ['SLF-1', 'SLF I'],
  SLF2: ['SLF-2', 'SLF II'],
  SLF3: ['SLF-3', 'SLF III'],
};

const COMPOSITE_SUBJECTS = {
  'ILF + uncinate fasciculus': ['ILF', 'UF'],
  'uncinate fasciculus (via temporal pole from MTG)': ['UF'],
  'SLF/arcuate fasciculus': ['AF'],
  'corticopontine fibers': ['CPT_F', 'CPT_P', 'CPT_O'],
  'MdLF-I': ['MdLF'],
  'MdLF-II': ['MdLF'],
  'MdLF-III': ['MdLF'],
};

export const tractSlug = id => id.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const normalize = value => String(value).toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const familyOf = id => id.replace(/_[LR]$/, '');

const familyAliases = new Map(Object.entries(BUNDLE_NAMES).map(([id, name]) => [
  id, [...new Set([
    id, name, SOURCE_NAMES[id], ...(ALIASES[id] ?? []),
    ...Object.entries(GRAPH_TO_ATLAS).filter(([, target]) => target.families.includes(id)).map(([term]) => term),
  ].filter(Boolean))],
]));
const familiesByTerm = new Map();
for (const [id, aliases] of familyAliases) {
  for (const alias of aliases) {
    const term = normalize(alias);
    const ids = familiesByTerm.get(term) ?? new Set();
    ids.add(id);
    familiesByTerm.set(term, ids);
  }
}
for (const [term, ids] of Object.entries(COMPOSITE_SUBJECTS)) {
  familiesByTerm.set(normalize(term), new Set(ids));
}

export function tractFamiliesFor(term) {
  return [...(familiesByTerm.get(normalize(term)) ?? [])];
}

const RELATION_SECTIONS = {
  CONNECTS: 'connections',
  TERMINATES_IN: 'connections',
  MEMBER_OF: 'connections',
  SUPPORTS: 'functions',
  INJURY_CAUSES: 'deficits',
  MONITORED_BY: 'monitoring',
  CLAIMS: 'models',
};

// A PMID alone cannot give an arbitrary or edited statement provenance.
export function publishedConnection(item) {
  return /^[1-9]\d{5,8}$/.test(item.pmid) && CONNECTION_ROWS.some(row =>
    item.subject === row[0] && item.relation === row[2] && item.target === row[3] &&
    item.quote === row[5] && item.section === row[6] && item.pmid === row[8]);
}

function projectConnections(id) {
  const sections = {connections: [], functions: [], deficits: [], monitoring: [], models: []};
  for (const [subject, subjectType, relation, target, targetType, quote, section, contested, pmid] of CONNECTION_ROWS) {
    const families = [
      ...(subjectType === 'Tract' ? tractFamiliesFor(subject) : []),
      ...(targetType === 'Tract' ? tractFamiliesFor(target) : []),
    ];
    const key = contested ? 'models' : RELATION_SECTIONS[relation];
    if (key && families.includes(id)) sections[key].push({subject, relation, target, quote, section, pmid});
  }
  return sections;
}

const tasksById = new Map(TESTING_TASKS.map(task => [task.id, task]));
const sourcesFor = ids => ids.map(id => {
  const source = TESTING_SOURCES[id];
  if (!source) throw Error('Unknown awake-testing source: ' + id);
  return source;
});
function projectProtocols(id) {
  const resolveTasks = ids => ids.map(taskId => {
    const task = tasksById.get(taskId);
    if (!task) throw Error('Unknown awake-testing task: ' + taskId);
    return {...task, sources: sourcesFor(task.sourceIds)};
  });
  return TRACT_PROTOCOLS.filter(protocol => protocol.families.includes(id)).map(protocol => ({
    ...protocol,
    mappingTasks: resolveTasks(protocol.mappingTasks),
    monitoringTasks: resolveTasks(protocol.monitoringTasks),
    sources: sourcesFor(protocol.sourceIds),
  }));
}

function projectLesions(id) {
  return CLAIM_PROVENANCE.filter(([subject]) => tractFamiliesFor(subject).includes(id)).map(
    ([subject, target, quote, slides, pmids, side, scope, sourceSection]) => ({
      subject, target, quote, slides, pmids, side, scope, sourceSection,
      sources: pmids.map(pmid => ({pmid, ...PMID_RECORDS[pmid]})),
    }),
  );
}

function projectLessons(id, protocols) {
  const protocolLessons = new Set(protocols.map(protocol => protocol.lessonId));
  const aliases = [...new Set(familyAliases.get(id).map(normalize).filter(alias => alias.length >= 3))];
  const mentionsTract = value => {
    const text = ' ' + normalize(value) + ' ';
    return aliases.some(alias => text.includes(' ' + alias + ' '));
  };
  return LESSONS.filter(lesson => protocolLessons.has(lesson.id) || mentionsTract(lesson.id) ||
    lesson.steps.some(step =>
      [step.scene?.bundle, ...(step.scene?.bundles ?? [])].filter(Boolean).some(bundle => familyOf(bundle) === id) ||
      step.anatomy?.some(mentionsTract),
    )).map(({id: lessonId, title}) => ({id: lessonId, title}));
}

export function projectTracts(atlas) {
  const installed = new Map();
  for (const bundle of atlas.bundles) {
    const id = familyOf(bundle.id);
    const group = id.startsWith('C_') ? TRACT_GROUPS[1] : ATLAS_GROUPS[bundle.group];
    if (!Object.hasOwn(BUNDLE_NAMES, id) || !group) throw Error('Unknown HCP1065 bundle: ' + bundle.id);
    const family = installed.get(id) ?? {group, bundleIds: []};
    if (family.group !== group || family.bundleIds.includes(bundle.id)) throw Error('Conflicting HCP1065 bundle: ' + bundle.id);
    family.bundleIds.push(bundle.id);
    installed.set(id, family);
  }
  return Object.entries(BUNDLE_NAMES).map(([id, title]) => {
    const family = installed.get(id);
    if (!family) throw Error('Missing HCP1065 family: ' + id);
    const protocols = projectProtocols(id);
    return {
      id, title, slug: tractSlug(id), ...family,
      aliases: familyAliases.get(id).filter(alias => alias !== id && alias !== title),
      ...projectConnections(id),
      protocols, lesions: projectLesions(id), lessons: projectLessons(id, protocols),
    };
  });
}

export function tractAtlasURL(bundleIds) {
  return '/atlas?tracts=' + bundleIds.join(',') + '&view=cinematic&cortex=glass';
}
