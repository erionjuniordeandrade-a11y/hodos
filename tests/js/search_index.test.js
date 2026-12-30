import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LESSONS} from '../../viewer/lesson_content.js';
import {BUNDLE_NAMES} from '../../viewer/atlas_glossary.js';
import {atlasSelectionFromSearch} from '../../viewer/atlas_data.js';
import {projectTracts} from '../../scripts/tract-data-projection.mjs';
import {generateSearchIndex} from '../../scripts/search-index.mjs';
import {prepareSearchIndex, matchQuickSearch, quickSearchAtlasURL} from '../../viewer/quick_search_match.js';

const readAtlas = name => JSON.parse(readFileSync(new URL('../../viewer/atlas/' + name, import.meta.url), 'utf8'));
const tracts = projectTracts(readAtlas('tracts.json'));
const surface = readAtlas('surface.json');
const json = generateSearchIndex({tracts, surface});
const entries = JSON.parse(json);
const prepared = prepareSearchIndex(entries);
const search = query => matchQuickSearch(prepared, query);

test('the published lookup is deterministic, under the byte cap and contains all four kinds', () => {
  assert(Buffer.byteLength(json) < 30_000, Buffer.byteLength(json) + ' bytes');
  assert.equal(generateSearchIndex({tracts, surface}), json);
  assert.deepEqual(entries.filter(hit => hit.k === 'tract').map(hit => hit.id), Object.keys(BUNDLE_NAMES));
  assert.deepEqual(entries.filter(hit => hit.k === 'lesson').map(hit => hit.id), LESSONS.map(lesson => lesson.id));
  for (const {hit} of prepared.filter(entry => entry.hit.k === 'parcel')) {
    const url = new URL(hit.u, 'https://hodosatlas.com');
    const {area} = atlasSelectionFromSearch(url.search);
    assert.equal(surface.sets.glasser.regions.L[area], 'L_' + hit.id + '_ROI');
    assert.equal(surface.sets.glasser.regions.R[area], 'R_' + hit.id + '_ROI');
  }
});

test('clinical queries resolve to their supported teaching destinations', () => {
  for (const [query, kind, url] of [
    ['abulia', 'deficit', '/tracts/tr-a'],
    ['semantic paraphasia', 'deficit', '/tracts/ifof'],
    ['Meyer’s loop', 'tract', '/tracts/or'],
    ['IFOF', 'tract', '/tracts/ifof'],
    ['phonemic paraphasia', 'deficit', '/tracts/af'],
    ['cerebellar mutism', 'deficit', '/tracts/drtt'],
    ['pure alexia', 'deficit', '/tracts/ilf'],
    ['quadrantanopia', 'deficit', '/tracts/or'],
    ['SMA syndrome', 'deficit', '/tracts/fat'],
    ['amnesia', 'deficit', '/tracts/f'],
  ]) {
    assert.equal(search(query)[0]?.k, kind, query);
    assert.equal(search(query)[0]?.u, url, query);
  }
  assert.deepEqual(search('semantic paraphasia')[0].related.map(hit => hit.url), ['/tracts/emc']);
  assert.deepEqual(search('pure alexia')[0].related.map(hit => hit.url), ['/tracts/vof']);
  assert.equal(search('speech arrest')[0].u, '/lessons/language-networks');
  assert.equal(search('anomia')[0].u, '/lessons/language-networks');
  assert(search('anomia')[0].related.map(hit => hit.id).includes('IFOF'));
  for (const [query, expectedId] of [
    ['weakness', 'CST'],
    ['hemiparesis', 'CST'],
    ['foot drop', 'CST'],
    ['pé caído', 'CST'],
    ['paresis', 'CST'],
    ['hemianopia', 'OR'],
    ['akinetic mutism', 'FAT'],
    ['stuttering', 'FAT'],
    ['acalculia', 'PGi'],
    ['Gerstmann', 'PGi'],
    ['hand knob', '4'],
    ['hemispatial neglect', 'SLF2'],
    ['afasia', 'AF'],
    ['fasciculo arqueado', 'AF'],
    ['radiacao optica', 'OR'],
  ]) {
    assert(search(query).some(hit => hit.id === expectedId), `${query} -> ${expectedId}`);
  }
  assert.equal(search('foot drop')[0]?.id, 'CST', 'foot drop ranks CST first');
  assert.equal(search('pé caído')[0]?.id, 'CST', 'pé caído ranks CST first');
  assert.equal(search('Broca')[0].k, 'parcel');
  assert(search('Broca').some(hit => hit.id === 'AF'));
  for (const query of ['speech arrest', 'apathy', 'anomia', 'neglect']) assert.equal(search(query)[0]?.k, 'deficit', query);
  for (const code of ['4', '3b', '44', '45', '55b', '6ma', '6mp', 'SFL', 'FFC', 'V1', 'STSdp', 'TE1p', 'H', 'EC', 'IFJa', '43', 'OP4', 'FEF', '8BM', 'p24']) {
    assert.equal(search(code)[0]?.id, code, code);
  }
  assert.deepEqual(search('IFOF_L')[0].b, ['IFOF_L', 'IFOF_R']);
  assert.equal(search('fat-language')[0].u, '/lessons/fat-language');
  assert.equal(quickSearchAtlasURL(search('fat-language')[0]), '/atlas?lesson=fat-language');
  assert.deepEqual(search('   '), []);
  assert.deepEqual(search('no-such-hodos-entry'), []);
});

test('ranking prefers an exact title, then a prefix, then keywords, then a substring', () => {
  const index = prepareSearchIndex([
    {id: 'substring', t: 'Subarcuate'},
    {id: 'keyword', t: 'Match by keyword', q: ['Arcuate']},
    {id: 'prefix', t: 'Arcuate fasciculus'},
    {id: 'exact', t: 'Arcuate'},
    ...Array.from({length: 10}, (_, index) => ({id: 'extra-' + index, t: 'Arcuate pathway ' + index})),
  ]);
  const hits = matchQuickSearch(index, 'arcuate');
  assert.equal(hits.length, 8);
  assert.deepEqual(hits.slice(0, 2).map(hit => hit.id), ['exact', 'prefix']);
  assert.deepEqual(matchQuickSearch(index.slice(0, 4), 'arcuate').map(hit => hit.id), ['exact', 'prefix', 'keyword', 'substring']);
});

test('surgical lookup resolves clinical scenarios, monitoring terms and a single typo',()=>{
  for(const [query, url] of [
    ['left insular glioma','/practice#left-insular-glioma'],['insular glioma','/practice#left-insular-glioma'],
    ['temporal lobectomy','/lessons/optic-radiation'],['PLIC','/lessons/internal-capsule'],
    ['lenticulostriate','/lessons/insular-floor'],['trato corticoespinal','/tracts/cst'],
    ['corticospnal','/tracts/cst'],['BAEP','/testing?q=BAEP#lookupSection'],
    ['D-wave','/testing?q=D-wave#lookupSection'],
  ])assert.equal(search(query)[0]?.u,url,query);
  for(const query of ['area 4','BA44','STN','red nucleus','substantia nigra','corona radiata','anterior choroidal','facial colliculus','afterdischarge']) assert.ok(search(query).length,query);
});
