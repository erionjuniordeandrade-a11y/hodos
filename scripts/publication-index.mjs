// Inventory of published references, grouped by the teaching unit a reader sees.
// A resolvable identifier establishes bibliographic identity, not clinical validity.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {LESSONS, REGIONS, SOURCES, relationshipStudies, recapStudies} from '../viewer/lesson_content.js';
import {TEACHING_GUIDES} from '../viewer/lesson_briefings.js';
import {TARGET_PROTOCOLS, TESTING_TASKS, TESTING_SOURCES, COMPARISON_ROWS, MODALITIES, SCENARIO_DRILLS} from '../viewer/testing_model.js';
import {CASES} from '../viewer/case_content.js';
import {SURGICAL_PUZZLES} from '../viewer/drills/drills_data.js';
import {CONNECTION_ROWS} from '../viewer/connections_data.js';
import {KLINGLER_STRATA} from '../viewer/klingler_dissection.js';
import {HERO_TRACT_INFO} from '../viewer/hero_map_probe.js';
import {CANONICAL_CASE_SPECS} from '../viewer/sim/sim_scenarios_cases.js';
import {sourcesFor} from '../viewer/sim/sim_evidence.js';
import {projectTracts} from './tract-data-projection.mjs';
import {teachingFor} from './tract-teaching.mjs';

const read = name => readFileSync(new URL('../viewer/' + name, import.meta.url), 'utf8');
const pubmed = id => `https://pubmed.ncbi.nlm.nih.gov/${id}/`;
const bibliography = (ids, registry) => ids.map(id => registry[id]?.url);

export function publicationIndex() {
  const rows = [];
  function add(surface, unit, urls) {
    if (!urls.length || urls.some(url => !/^https:\/\/(pubmed\.ncbi\.nlm\.nih\.gov\/[1-9]\d{5,8}\/?|doi\.org\/10\.\d{4,9}\/[^\s?#]+)$/.test(url))) {
      throw Error(`Missing or malformed publication at ${surface} / ${unit}`);
    }
    rows.push({surface, unit, urls: [...new Set(urls)]});
  }
  for (const lesson of LESSONS) {
    lesson.steps.forEach((step, i) => {
      const key = `${lesson.id} / ${i + 1}. ${step.title}`;
      add('Lesson', key, bibliography(relationshipStudies(lesson, i), SOURCES));
      add('Lesson references', key, bibliography(step.sources, SOURCES));
    });
    TEACHING_GUIDES[lesson.id].takeaways.forEach((point, i) => {
      add('Takeaway', `${lesson.id} / ${i + 1}`, bibliography(relationshipStudies(lesson, point.step), SOURCES));
    });
    add('Recap', lesson.id, bibliography(recapStudies(lesson), SOURCES));
  }
  for (const [id, region] of Object.entries(REGIONS)) add('Region', id, bibliography(region.sources, SOURCES));
  for (const protocol of TARGET_PROTOCOLS) add('Testing', protocol.id, bibliography(protocol.sourceIds, TESTING_SOURCES));
  for (const task of TESTING_TASKS) add('Task', task.id, bibliography(task.sourceIds, TESTING_SOURCES));
  for (const row of [...COMPARISON_ROWS, ...MODALITIES, ...SCENARIO_DRILLS]) {
    add('Testing comparisons and exercises', row.id, bibliography(row.sourceIds, TESTING_SOURCES));
  }
  for (const ref of Object.values(TESTING_SOURCES)) add('Guide bibliography', ref.id, [ref.url]);
  for (const c of CASES) {
    const refs = Object.fromEntries(c.sources.map(s => [s.id, s]));
    for (const part of [...c.decision.options, ...c.debrief]) {
      add('Conference', c.id + ' / ' + (part.title || part.id), bibliography(part.sourceIds, refs));
    }
    add('Conference references', c.id, c.sources.map(s => s.url));
  }
  for (const p of SURGICAL_PUZZLES) add('Puzzle', p.id, p.evidence.map(e => pubmed(e.pmid)));
  for (const [subject,,relation,object,,,,,pmid] of CONNECTION_ROWS) {
    add(relation === 'INJURY_CAUSES' ? 'Connections and Lesion Lab' : 'Connections', subject + ' → ' + object, [pubmed(pmid)]);
  }
  for (const card of Object.values(HERO_TRACT_INFO)) add('Home', card.name, [pubmed(card.pmid)]);
  for (const {id} of CANONICAL_CASE_SPECS) {
    add('Simulator', id, sourcesFor(id).map(s => s.url));
  }
  for (const tract of projectTracts(JSON.parse(read('atlas/tracts.json')))) {
    teachingFor(tract.id).forEach((note, i) => add('Tract', `${tract.id} / ${i + 1}`, note.pmids.map(pubmed)));
  }
  for (const file of ['atlas-sources.html','practice.html','testing.html','mips.html','labs/awake-sim.html']) {
    const urls = Array.from(read(file).matchAll(/href="(https:\/\/(?:pubmed\.ncbi\.nlm\.nih\.gov|doi\.org)\/[^"]+)"/g), m => m[1]);
    if (urls.length || file !== 'labs/awake-sim.html') add('Page', file, urls);
  }
  for (const layer of KLINGLER_STRATA) add('Dissection', layer.title, [pubmed(layer.pmid)]);
  return rows;
}

// Offline build guard. The TSV contains public Europe PMC MED record metadata.
// For a new study, inspect the paper, then record its PMID, DOI (if assigned),
// publication year and journal in the snapshot. Retain one row per publication.
export function verifyPublicationIndex(entries = publicationIndex()) {
  const file = new URL('./publication-records.tsv', import.meta.url);
  const [, ...records] = readFileSync(file, 'utf8').trimEnd().split(/\r?\n/);
  const identifiers = new Map();
  for (const row of records) {
    const [pmid, doi, year, journal] = row.split('\t');
    if (!/^\d{6,9}$/.test(pmid) || !/^\d{4}$/.test(year) || !journal ||
        (doi && !/^10\.\d{4,9}\//.test(doi))) throw Error('Malformed publication record ' + pmid);
    for (const key of [pmid, doi.toLowerCase()].filter(Boolean)) {
      if (identifiers.has(key)) throw Error('Duplicate publication identifier ' + key);
      identifiers.set(key, pmid);
    }
  }
  const used = new Set();
  for (const {surface, unit, urls} of entries) {
    if (!urls.length) throw Error(`No publication at ${surface} / ${unit}`);
    for (const url of urls) {
      const key = new URL(url).pathname.replace(/^\/|\/$/g, '').toLowerCase();
      const pmid = identifiers.get(key);
      if (!pmid) throw Error(`Unregistered publication at ${surface} / ${unit} (${url})`);
      used.add(pmid);
    }
  }
  return {publications: used.size, registered: records.length};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const entries = publicationIndex();
  verifyPublicationIndex(entries);
  console.log(JSON.stringify(entries, null, 2));
}
