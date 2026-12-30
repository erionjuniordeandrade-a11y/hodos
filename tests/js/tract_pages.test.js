import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BUNDLE_NAMES} from '../../viewer/atlas_glossary.js';
import {CONNECTION_ROWS} from '../../viewer/connections_data.js';
import {CLAIM_PROVENANCE} from '../../viewer/lesion_evidence.js';
import {projectTracts} from '../../scripts/tract-data-projection.mjs';
import {generateTractPages} from '../../scripts/tract-pages.mjs';

const read = name => readFileSync(new URL('../../viewer/' + name, import.meta.url), 'utf8');
const atlas = JSON.parse(read('atlas/tracts.json'));
const tracts = projectTracts(atlas);
const byId = id => tracts.find(tract => tract.id === id);

test('tract projection covers exactly the glossary families and the installed bundles', () => {
  assert.deepEqual(tracts.map(tract => tract.id), Object.keys(BUNDLE_NAMES));
  assert.deepEqual(tracts.flatMap(tract => tract.bundleIds).sort(), atlas.bundles.map(bundle => bundle.id).sort());
  assert.equal(new Set(tracts.map(tract => tract.slug)).size, tracts.length);
  assert.deepEqual(byId('IFOF').bundleIds, ['IFOF_L', 'IFOF_R']);
  assert.deepEqual(byId('CC').bundleIds, ['CC']);
  assert.deepEqual(byId('MCP').bundleIds, ['MCP']);
  assert.equal(byId('C_FPH').slug, 'c-fph');
  assert.equal(byId('TR_A').slug, 'tr-a');
});

test('projection keeps authored statements, broad family subjects and protocol laterality', () => {
  const ifof = byId('IFOF');
  const row = CONNECTION_ROWS.find(row => row[0] === 'IFOF' && row[3] === 'semantic paraphasia');
  assert(ifof.deficits.some(note => note.quote === row[5] && note.section === row[6] && note.pmid === row[8]));
  assert(ifof.models.some(note => note.subject === 'Mandonnet and colleagues'));
  assert(ifof.lessons.some(lesson => lesson.id === 'ventral-stream'));
  assert.deepEqual(ifof.protocols.map(protocol => protocol.hemi), ['L', 'R']);
  assert(ifof.protocols[0].mappingTasks.every(task => task.name && task.timing));
  assert(byId('F').protocols[0].blindSpot);
  assert(byId('ILF').protocols.some(protocol => protocol.families.includes('VOF')));
  assert(byId('C_FPH').functions.some(note => note.subject === 'cingulum'));
  assert(byId('SLF2').deficits.some(note => note.subject === 'SLF-2'));
  assert(!byId('SLF1').deficits.some(note => note.subject === 'SLF-2'));
  const lesion = CLAIM_PROVENANCE.find(row => row[0] === "Meyer's loop" && row[4].length);
  assert(byId('OR').lesions.some(note => note.quote === lesion[2] && note.pmids.includes(lesion[4][0])));
});

test('tract export has clean routes, anatomical plates, one live opening and valid atlas actions', () => {
  const plateManifest = JSON.parse(read('media/tracts/manifest.json'));
  const plates = plateManifest.plates || {};
  assert.equal(Object.keys(plates).length, tracts.length, 'every tract family has a rendered anatomical plate');
  const pages = generateTractPages({
    tracts, headerSourceHTML: read('atlas-sources.html'), footerSourceHTML: read('case-conference.html'), plates,
  });
  assert.equal(pages.size, tracts.length + 1);
  const index = pages.get('tracts.html');
  for (const tract of tracts) {
    const route = '/tracts/' + tract.slug;
    const page = pages.get(route.slice(1) + '.html');
    const plate = plates[tract.slug];
    assert(plate && plate.sha && plate.file === `${tract.slug}.webp`, `plate manifest entry for ${tract.slug}`);
    assert(index.includes('href="' + route + '"'));
    assert(index.includes(`/media/tracts/${plate.file}?v=${plate.sha}`), `index card includes thumbnail for ${tract.slug}`);
    assert(page.includes(`/media/tracts/${plate.file}?v=${plate.sha}`), `tract sheet includes anatomical plate for ${tract.slug}`);
    assert(page.includes('rel="canonical" href="https://hodosatlas.com' + route + '"'));
    assert.match(page, /Educational draft, not a clinical tool\. Group HCP1065 reference anatomy, not patient-specific localization\./);
    assert.match(page, /<footer class="source-footer" data-surface="dark">/);
    assert.match(page, /<header class="studio-header">/);
    const live = '<script type="module" src="/tract_stage.bundle.js"></script>';
    assert.equal(page.split(live).length, 2, 'the live opening is the only script, once');
    assert.doesNotMatch(page.replace(live, ''), /\bstyle\s*=|<style[\s>]|<script(?! type="application\/ld\+json")/i);
    assert(page.includes(`data-tracts="${tract.slug}"`));
    const ld = JSON.parse(page.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
    assert.equal(ld.author.name, 'Dr. Erion de Andrade');
    const link = page.match(/href="([^"]+)"[^>]*>Open in 3D Atlas/)[1];
    const params = new URL(link.replaceAll('&amp;', '&'), 'https://hodosatlas.com').searchParams;
    assert.equal(params.get('view'), 'cinematic');
    assert.deepEqual(params.get('tracts').split(','), tract.bundleIds);
  }
  assert.match(pages.get('tracts/ifof.html'), /href="\/testing\?target=ifof-left#lookupSection"/);
  for (const tract of tracts) {
    const html = pages.get('tracts/' + tract.slug + '.html');
    assert.match(html, /https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/\d+\//, tract.id);
    assert.doesNotMatch(html, /<meta name="robots" content="noindex">/, tract.id);
  }
  const empty = {...byId('AR'), id: 'UNPUBLISHED', slug:'unpublished', protocols: [], deficits: [], functions: [], monitoring: [], models: [], connections: []};
  const fallback = generateTractPages({tracts:[empty], headerSourceHTML:read('atlas-sources.html'), footerSourceHTML:read('case-conference.html')});
  assert.match(fallback.get('tracts/unpublished.html'), /<meta name="robots" content="noindex">/);
  assert.match(fallback.get('tracts/unpublished.html'), /No published clinical summary/);
  for (const slug of ['emc', 'ac', 'ar']) assert.match(pages.get(`tracts/${slug}.html`), /Atlas sample note:/);
  assert.match(pages.get('tracts/ifof.html'), /href="\/testing\?target=ifof-right#lookupSection"/);
  assert.match(pages.get('tracts/cnviii.html'), /BAEPs[\s\S]*35772894/);
});
