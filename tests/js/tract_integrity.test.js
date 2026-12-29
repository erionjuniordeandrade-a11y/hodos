import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CONNECTION_ROWS} from '../../viewer/connections_data.js';
import {claimsFor} from '../../viewer/lesion_model.js';
import {TRACT_PROTOCOLS, TESTING_TASKS, TESTING_SOURCES} from '../../viewer/testing_model.js';
import {projectTracts} from '../../scripts/tract-data-projection.mjs';
import {generateTractPages} from '../../scripts/tract-pages.mjs';

const read = file => readFileSync(new URL('../../viewer/' + file, import.meta.url), 'utf8');
const tracts = projectTracts(JSON.parse(read('atlas/tracts.json')));
const pages = generateTractPages({tracts, headerSourceHTML: read('atlas-sources.html'), footerSourceHTML: read('case-conference.html')});
const page = id => pages.get('tracts/' + id + '.html');
const card = id => TRACT_PROTOCOLS.find(p => p.id === id);

test('lesion lab and exported sheets do not propagate generic SLF deficits to every branch', () => {
  for(const branch of [1,2,3]) {
    assert(!claimsFor('SLF' + branch + '_R','R').some(c => c.subject === 'SLF'));
    assert(!tracts.find(t => t.id === 'SLF' + branch).deficits.some(c => c.subject === 'SLF'));
  }
  assert(!claimsFor('SLF1_L','L').length);
  assert(claimsFor('SLF2_R','R').some(c => c.object==='neglect' && c.applies));
  assert.match(card('slf2-right').errorSignature, /leftward/i);
  assert.match(page('slf3'), /pars opercularis/);
  assert.match(page('c-ph'), /episodic memory/);
  assert.match(page('c-fp'), /Dorsal cingulum connections/);
  assert.doesNotMatch(page('c-ph'), /Dorsal cingulum connections/);
});

test('a teaching slide is not an indication, surgical margin, diagnostic sign or evidence of recovery', () => {
  for (const row of CONNECTION_ROWS) {
    assert.doesNotMatch(row.join(' '), /just deep to the IFOF|after 103|tarrote|Grouped with the SMA|monopolar stimulation threshold|anterior to the frontal lobes|lateral to the bend of the IFOF|single-point lesion|never the frank amnesia|more than 100%|the protection is corridor|misses it entirely|SMA-related initiation deficit is recoverable|Named as a subcortical tract|one centimetre at the stem|66% ends in area 43|catastrophic on day 2/i);
  }
  for(const id of ['ifof','ilf','or']) assert.match(page(id), /31363919/);
  for(const id of ['ifof','uf']) assert.match(page(id), /10\.9 mm/);
  assert.match(page('drtt'), /34624241/);
  assert.match(page('cst'), /2 mA/);
  assert.match(page('fat'), /32673898/);
  assert.match(page('cnvii'), /36081239/);
  assert.match(page('ilf'), /25684729/);
  assert.match(page('af'), /no semantic/i);
});

test('clinical cards link to the appropriate sources for the tested functions', () => {
  const ids = item => item.sourceIds.map(id => TESTING_SOURCES[id].url).join(' ');
  assert.match(ids(card('ifof-right')), /34093122/);
  assert(!card('ifof-right').sourceIds.includes('moritz2013'));
  assert(!card('slf2-right').sourceIds.includes('aboelnour2024'));
  assert.match(ids(TESTING_TASKS.find(t => t.id === 'task-ssep-phase-reversal')), /9164687/);
  assert.match(ids(card('ml-bilateral')), /39068294/);
  assert.match(ids(card('uf-left')), /25348267/);
  assert(!read('testing.html').includes('Tracts (16)'));
  assert(!read('testing.html').includes('Verified sources'));
});

test('the published tract pages never promote unattributed lecture notes as clinical evidence', () => {
  for (const [name, html] of pages) {
    assert.doesNotMatch(html, /Author(?:'|&#39;)s teaching notes|<blockquote>|quoted clinical deficits/i, name);
    for (const [,section] of html.matchAll(/<section class="tract-section">([\s\S]*?)<\/section>/g)) {
      if (section.includes('Related Guided Lessons')) continue;
      assert.match(section, /https:\/\/(?:doi\.org|pubmed\.ncbi\.nlm\.nih\.gov)\//, name);
    }
  }
  const unsupported = {subject:'IFOF',target:'unsupported',quote:'Fabricated classroom statement',pmid:null};
  const mismatched = {...unsupported, pmid: '23778263'};
  const altered = tracts.map(t => t.id==='IFOF' ? {...t, lesions:[unsupported], deficits:[unsupported, mismatched], models:[unsupported]} : t);
  const result = generateTractPages({tracts:altered,headerSourceHTML:read('atlas-sources.html'),footerSourceHTML:read('case-conference.html')});
  assert.doesNotMatch(result.get('tracts/ifof.html'), /Fabricated classroom statement/);
  assert.doesNotMatch(result.get('tracts.html'), />unsupported</);
});
