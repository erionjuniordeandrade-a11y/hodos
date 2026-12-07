import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildHodos} from '../../scripts/build-hodos.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));

test('the homepage and lab pages expand partials and link to the 90-Second Puzzles',async t=>{
  const temp=await mkdtemp(path.join(os.tmpdir(),'hodos-public-routes-'));
  t.after(()=>rm(temp,{recursive:true,force:true}));
  const out=path.join(temp,'site');
  await buildHodos({root,out});

  const pageNames=['index.html','testing.html','labs/awake-sim.html','labs/lesion-lab.html','labs/drills.html'];
  const pages=await Promise.all(pageNames.map(name=>readFile(path.join(out,name),'utf8')));
  for(const [index,name] of pageNames.entries()){
    assert.doesNotMatch(pages[index],/hodos-include:/,`${name} has no unresolved partial marker`);
    assert.doesNotMatch(pages[index],/\sstyle=/,`${name} has no inline style`);
  }
  assert.match(pages[0],/id="heroAtlasCanvas"/);
  assert.match(pages[0],/href="\.\/labs\/drills"/);
  for(const page of pages.slice(1,4)){
    assert.match(page,/href="\.\/labs\/drills(?:\?|#|\")/);
    assert.match(page,/<a href="\.\/labs\/drills">90-Second Puzzles<\/a>/);
  }
  assert.match(pages[4],/href="\.\/labs\/drills"/);
  assert.match(pages[4],/<title>90-Second Puzzles · Hodos<\/title>/);

  const mapPages=['index.html','atlas.html','mips.html','labs/awake-sim.html','labs/lesion-lab.html','labs/drills.html'];
  const importMaps=[];
  for(const name of mapPages){
    const html=await readFile(path.join(out,name),'utf8');
    const maps=[...html.matchAll(/<script type="importmap">([\s\S]*?)<\/script>/g)].map(match=>match[1]);
    assert.equal(maps.length,1,`${name} has exactly one import map`);
    importMaps.push(maps[0]);
  }
  assert(importMaps.every(map=>map===importMaps[0]),'3D pages use identical import-map bytes');
  const headers=await readFile(path.join(out,'_headers'),'utf8');
  assert.equal((headers.match(/sha256-/g)||[]).length,1,'CSP has one import-map hash');
});
