import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {ACTS,storyPosition,settlePosition,storyFrame} from '../../viewer/landing_story_state.js';

const vh=1000,acts=[1250,2600,1900,1900,3300].reduce((list,height)=>[...list,{top:list.length?list.at(-1).top+list.at(-1).height:0,height}],[]);
const frameAt=y=>storyFrame(storyPosition(acts,y,vh));

test('the story opens on the brain and ends on the index',()=>{
  assert.deepEqual(storyPosition(acts,0,vh),{act:0,move:0,hold:0});
  assert.equal(frameAt(0).unspool,0);
  const end=frameAt(1e6);
  assert.equal(end.unspool,1);assert.equal(end.ink,1);
});

test('no scroll position makes the picture jump',()=>{
  let last=frameAt(0);
  for(let y=5;y<acts.at(-1).top+acts.at(-1).height;y+=5){
    const f=frameAt(y);
    for(const key of ['az','el'])assert(Math.abs(f[key]-last[key])<1.5,`${key} at ${y}`);
    for(const key of ['x','y','size','ink','unspool','insula','tissue'])assert(Math.abs(f[key]-last[key])<.03,`${key} at ${y}`);
    last=f;
  }
});

test('the colour act points at red, green, then blue',()=>{
  const seen=[];
  for(let y=acts[1].top;y<=acts[1].top+acts[1].height-vh;y+=20){const a=frameAt(y).axis;if(seen.at(-1)!==a)seen.push(a);}
  assert.deepEqual(seen,[0,1,2]);
});

test('reduced motion shows whole scenes only: the index is always laid out, never half way',()=>{
  for(let y=0;y<acts.at(-1).top+3300;y+=50){
    const p=settlePosition(storyPosition(acts,y,vh)),f=storyFrame(p);
    assert.equal(p.move,0);assert.equal(f.unspool,p.act===ACTS.length-1?1:0);
  }
});

test('the landing fibres are the atlas fibres, moved nowhere',async()=>{
  const root=new URL('../../viewer/',import.meta.url),atlas=JSON.parse(await readFile(new URL('atlas/tracts.json',root)));
  const source=await readFile(new URL('atlas/tracts.bin',root));
  for(const name of ['full','lite']){
    const meta=JSON.parse(await readFile(new URL(`media/landing/fibres-${name}-20261229.json`,root)));
    const raw=gunzipSync(await readFile(new URL(`media/landing/fibres-${name}-20261229.bin.gz`,root))),n=meta.lines*28;
    assert.equal(raw.length,n*8);assert.equal(meta.bundles.length,atlas.bundles.length);
    for(const [id,first,count] of meta.bundles){
      const b=atlas.bundles.find(x=>x.id===id);
      for(const i of [0,count>>1,count-1]){
        const line=Math.floor(i*b.lines/count),at=[0,0,0];
        for(let p=0;p<28;p++)for(let a=0;a<3;a++){
          const v=(first+i)*28+p;at[a]+=(raw[a*2*n+v]|raw[(a*2+1)*n+v]<<8)<<16>>16;
          assert.equal(at[a],source.readInt16LE(b.offset+(line*28+p)*6+a*2),`${name} ${id} ${line}`);
        }
      }
    }
  }
});
