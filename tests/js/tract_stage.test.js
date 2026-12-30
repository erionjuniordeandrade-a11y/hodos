import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {VIEWS,framing,lengthLabel} from '../../viewer/tract_stage.js';

const read=p=>readFileSync(new URL(`../../viewer/${p}`,import.meta.url));

test('framing brings small structures closer and leaves long tracts in the whole brain',()=>{
  const long=framing([[[-60,-100,-20],[-10,60,30]]]);
  assert.equal(long.size,1);
  assert.deepEqual(long.centre,[0,-19,6]);
  const small=framing([[[5,-40,-45],[25,-20,-25]]]);
  assert.equal(small.size,2.5);
  assert.deepEqual(small.centre.map(Math.round),[15,-30,-35]);
});

test('length labels name the side and the percentile range',()=>{
  assert.equal(lengthLabel('IFOF_L',[180.4,150.2,210.6]),'Left, median 180 mm, 150 to 211 mm (5th to 95th percentile)');
  assert.match(lengthLabel('AC',[1,1,1]),/^Midline,/);
});

test('every rendered plate view has a matching live camera',()=>{
  const {plates}=JSON.parse(read('media/tracts/manifest.json'));
  for(const [slug,plate] of Object.entries(plates))assert(VIEWS[plate.view],`${slug}: ${plate.view}`);
});

test('fibre files hold exactly what their list says, with every length sourced from the atlas',()=>{
  const meta=JSON.parse(read('media/fibres/manifest.json')),atlas=JSON.parse(read('atlas/tracts.json'));
  const byId=new Map(atlas.bundles.map(b=>[b.id,b]));
  for(const [name,file] of Object.entries(meta.files)){
    assert.equal(gunzipSync(read(`media/fibres/${name}.bin.gz`)).length,file.lines*meta.points*8,name);
    if(name!=='context')for(const [id,,count] of file.bundles)assert.equal(count,byId.get(id).lines,`${name}/${id} ships every fibre`);
  }
  for(const [id,[median,p5,p95]] of Object.entries(meta.length_mm)){
    const l=byId.get(id).length_mm;assert.deepEqual([median,p5,p95],[l.median,l.p5,l.p95],id);
  }
});
