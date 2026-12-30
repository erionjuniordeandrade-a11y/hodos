import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ensureBundle,toggleBundle} from '../../viewer/bundle_picker.js';

const shown=['CST_L','AF_L','IFOF_L'];

test('choosing a pathway that is already shown keeps it, and every other pick, in place',()=>{
  assert.equal(ensureBundle(shown,'AF_L'),shown);
  assert.deepEqual(toggleBundle(shown,'AF_L'),['CST_L','IFOF_L'],'the Layers chips still remove');
});
test('choosing a pathway that is not shown adds it last',()=>{
  assert.deepEqual(ensureBundle(shown,'UF_L'),['CST_L','AF_L','IFOF_L','UF_L']);
});
test('a full view refuses a new pathway but still accepts one it already shows',()=>{
  assert.equal(ensureBundle(shown,'UF_L',3),shown);
  assert.equal(ensureBundle(shown,'AF_L',3),shown);
});
test('atlas search results use the choice that cannot remove',()=>{
  const app=readFileSync(new URL('../../viewer/atlas_app.js',import.meta.url),'utf8');
  const search=app.slice(app.indexOf('function applyPathwayFilter'),app.indexOf('function applySceneEffects'));
  assert.match(search,/goToPathway\(entry\.id\)/);assert.doesNotMatch(search,/togglePathway/);
});
