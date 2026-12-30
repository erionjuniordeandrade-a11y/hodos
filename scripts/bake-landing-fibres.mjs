// Bakes the landing page's fibre file from the shipped HCP1065 sample (viewer/atlas/tracts.bin).
// Coordinates are copied unchanged (MNI, int16 hundredths of a millimetre); two shading values are
// added per point: ambient occlusion and key-light visibility, both ray-marched through the density of
// the full sample. Shading only: no fibre is moved, smoothed or invented.
// Usage: node scripts/bake-landing-fibres.mjs
// Writes viewer/media/landing/fibres-*.bin.gz and .json, and viewer/partials/index-tracts.html.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {projectTracts} from './tract-data-projection.mjs';

const root=new URL('../viewer/',import.meta.url);
const atlas=JSON.parse(await readFile(new URL('atlas/tracts.json',root)));
const raw=await readFile(new URL('atlas/tracts.bin',root));
const P=28,STAMP='20261229';
const families=projectTracts(atlas);

const CELL=3,LO=[-90,-130,-90],DIM=[60,70,64];
const density=new Float32Array(DIM[0]*DIM[1]*DIM[2]);
const cell=(x,y,z)=>{
  const i=Math.floor((x-LO[0])/CELL),j=Math.floor((y-LO[1])/CELL),k=Math.floor((z-LO[2])/CELL);
  return i<0||j<0||k<0||i>=DIM[0]||j>=DIM[1]||k>=DIM[2]?-1:i+DIM[0]*(j+DIM[1]*k);
};
const lineAt=(b,l)=>{
  const out=new Int16Array(P*3),at=b.offset+l*P*6;
  for(let i=0;i<P*3;i++)out[i]=raw.readInt16LE(at+i*2);
  return out;
};
for(const b of atlas.bundles)for(let l=0;l<b.lines;l++){
  const p=lineAt(b,l);
  for(let i=0;i<P-1;i++)for(let s=0;s<3;s++){
    const q=[0,1,2].map(a=>(p[i*3+a]+(p[i*3+3+a]-p[i*3+a])*s/3)/100),c=cell(...q);
    if(c>=0)density[c]+=1/3;
  }
}
const visible=(p,d,k)=>{
  let sum=0;
  for(let s=5;s<=60;s+=CELL){const c=cell(p[0]+d[0]*s,p[1]+d[1]*s,p[2]+d[2]*s);if(c>=0)sum+=Math.min(density[c],14);}
  return Math.exp(-k*sum);
};
const DIRS=Array.from({length:32},(_,i)=>{const z=1-(2*i+1)/32,r=Math.sqrt(1-z*z),t=i*2.399963;return [r*Math.cos(t),r*Math.sin(t),z];});
const KEY=(v=>{const n=Math.hypot(...v);return v.map(c=>c/n);})([-0.62,0.42,0.72]);

const shadeOf=new Map(); // the same point is packed into several files
function shading(q){
  const key=q.join();let v=shadeOf.get(key);
  if(!v){let ao=0;for(const d of DIRS)ao+=visible(q,d,.035);
    v=[Math.round(255*Math.min(1,ao/DIRS.length)),Math.round(255*visible(q,KEY,.03))];shadeOf.set(key,v);}
  return v;
}
/** Planar, delta along the fibre, high and low bytes apart: gzip then does most of the work. */
function pack(bundleList,countOf){
  const lines=[],bundles=[];
  for(const b of bundleList){
    const n=Math.min(b.lines,countOf(b));bundles.push([b.id,lines.length,n]);
    for(let i=0;i<n;i++)lines.push(lineAt(b,Math.floor(i*b.lines/n)));
  }
  const N=lines.length*P,planes=[0,1,2].map(()=>new Int16Array(N)),shade=new Uint8Array(N*2);
  lines.forEach((p,l)=>{for(let i=0;i<P;i++){
    const v=l*P+i;for(let a=0;a<3;a++)planes[a][v]=i?p[i*3+a]-p[i*3-3+a]:p[a];
    [shade[v],shade[N+v]]=shading([p[i*3]/100,p[i*3+1]/100,p[i*3+2]/100]);
  }});
  const body=Buffer.alloc(N*8);let o=0;
  for(const pl of planes){for(const v of pl)body[o++]=v&255;for(const v of pl)body[o++]=(v>>8)&255;}
  body.set(shade,o);
  return {gz:gzipSync(body,{level:9}),lines:lines.length,bundles};
}
const source='HCP1065 sampled tractography, CC BY-SA 4.0; shading added by scripts/bake-landing-fibres.mjs';
for(const [name,cap] of [['full',150],['lite',52]]){
  const {gz,lines,bundles}=pack(atlas.bundles,b=>b.id==='CC'?Math.round(cap*1.46):cap);
  await writeFile(new URL(`media/landing/fibres-${name}-${STAMP}.bin.gz`,root),gz);
  await writeFile(new URL(`media/landing/fibres-${name}-${STAMP}.json`,root),JSON.stringify({source,points:P,lines,bundles})+'\n');
  console.log(name,lines,'fibres',(gz.length/1024).toFixed(0)+' KB gz');
}
// Tract sheets: every shipped fibre of one family, and a sparse whole brain to set it in.
await mkdir(new URL('media/fibres/',root),{recursive:true});
const files={},stats={};
const put=async(name,list,count)=>{const {gz,lines,bundles}=pack(list,count);await writeFile(new URL(`media/fibres/${name}.bin.gz`,root),gz);files[name]={lines,bundles};return gz.length;};
let total=await put('context',atlas.bundles,()=>18);
for(const f of families)total+=await put(f.slug,atlas.bundles.filter(b=>f.bundleIds.includes(b.id)),b=>b.lines);
for(const b of atlas.bundles)stats[b.id]=[b.length_mm.median,b.length_mm.p5,b.length_mm.p95];
await writeFile(new URL('media/fibres/manifest.json',root),JSON.stringify({source,points:P,files,length_mm:stats})+'\n');
console.log(families.length,'tract files,',(total/1024).toFixed(0),'KB together');

// The index is plain HTML: 46 links that work without the 3D view. Length is the atlas median of the
// left bundle where a tract is paired.
const GROUPS=[...new Set(families.map(f=>f.group))];
const esc=t=>t.replace(/&/g,'&amp;').replace(/</g,'&lt;');
const items=families.map(f=>{
  const main=atlas.bundles.find(b=>b.id===(f.bundleIds.find(id=>id.endsWith('_L'))??f.bundleIds[0]));
  return {...f,mm:main.length_mm.median,family:GROUPS.indexOf(f.group)};
}).sort((a,b)=>b.mm-a.mm);
await writeFile(new URL('partials/index-tracts.html',root),items.map(f=>
  `        <li data-bundles="${f.bundleIds.join(' ')}" data-mm="${f.mm}" data-family="${f.family}"><a href="./tracts/${f.slug}"><span class="code">${f.id.replace(/_/g,' ')}</span> <span class="name">${esc(f.title)}</span> <span class="mm">${Math.round(f.mm)}<span class="unit"> mm</span></span><span class="run" aria-hidden="true"></span></a></li>`).join('\n')+'\n');
console.log(items.length,'index rows, families:',GROUPS.join(', '));
