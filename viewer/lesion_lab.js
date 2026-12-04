// Lesion lab page. Hodos's atlas scene supplies the surface, camera, controls and verified bundle
// bytes; this file adds one line layer (every sampled streamline, drawn as spared, inside the
// margin or cut), the sphere with its silhouette rings, the drag, and the quoted-evidence panel.
// The geometric test and the evidence joins live in lesion_model.js; nothing here writes a claim.
import {labBundles,packStreamlines,classify,summarize,bundleAnchor,clampCentre,parseLabParams,evidenceFor,namedDeficits,
  classifyCorridors,summarizeCorridor,CORRIDOR_IDS,CORRIDOR_MM,loadStep,loadFlags,
  CLAIMS,CLAIMS_WITH_PMID,UNPLACED_CLAIMS,SPARED,MARGIN,CUT,pointerState,escapeAction,bundleFocus} from './lesion_model.js';
import {EVIDENCE_SOURCES} from './lesion_evidence.js';
import {bundleLabel} from './atlas_glossary.js';
import {VERBS} from './connections_graph.js';
import {composeStory} from './lesion_story.js';
import {
  BATTERY_TASKS,
  buildTestingSheetData,
  evaluateCustomBattery,
  evaluateTestLens,
  hudTestingSummary,
  interrogatedFamiliesForLens,
  interrogatedFamiliesForTasks,
  lensOf,
  presetOf,
} from './testing_model.js';
import {createTractLabelOverlay} from './lesion_labels.js';
import {renderTestingSheet, bindTestingSheetDialog} from './testing_sheet.js';

const $=id=>document.getElementById(id);
const testMode=new URLSearchParams(location.search).has('test');
const initial=parseLabParams(location.search);
const GROUPS=['Association','Projection','Commissural'];
// tokens.css --color-dec-association, -projection, -commissural; the ghost is atlas_scene.js GHOST_TINT.
const DEC=[0x62b97a,0x6a93e8,0xe0605a],GHOST=0x818d99;
const TEX_WIDTH=128,SLOW_MS=30000,PANEL_MS=100,ANNOUNCE_MS=400;
// Display states beyond the lesion's own: cut by corridor A only, by B only, or by both.
const CORRIDOR_A=3,CORRIDOR_B=4,CORRIDOR_BOTH=5;
const CORRIDOR_STATE={A:CORRIDOR_A,B:CORRIDOR_B};
// An amber (A) and a violet (B) that no DEC family or the sphere uses; a line both cut is drawn near-white.
// tokens.css --color-corridor-a/-b repeat these two.
const CORRIDOR_COLOR={A:0xd9b45a,B:0xb98cf0},BOTH_COLOR=0xf4f4f0;
const PASSES=[{show:SPARED,alpha:.015,order:1},{show:MARGIN,alpha:.24,order:2},{show:CUT,alpha:.62,order:4},
  {show:CORRIDOR_A,alpha:.7,order:5},{show:CORRIDOR_B,alpha:.7,order:5},{show:CORRIDOR_BOTH,alpha:.75,order:5}];
const HEMI_NAME={L:'left',R:'right'};
const VIEW_NAMES={oblique:'Oblique view',lateral:'Lateral view',medial:'Medial view',superior:'Superior view',anterior:'Anterior view',
  posterior:'Posterior view',inferior:'Inferior view',free:'Free rotation'};

const lab={hemi:initial.hemi,centre:null,radius:initial.radius,marginOn:initial.marginOn,margin:initial.margin,
  load:{status:'booting',error:null},rows:[],reached:[],named:[],classifyMs:0,classifyMax:0,view:'oblique',
  entries:{...initial.entries},corridorMm:initial.corridor,placing:null,corridors:{A:null,B:null},
  lens:initial.tasks.length?'custom':initial.lens,customTasks:[...initial.tasks],preset:initial.preset,evalLens:null,hudTestingText:''};
let scene=null,stage=null,THREE=null,decodeAtlasBundle=null,tractLabels=null,labelRestTimer=0,labelFrame=0;
let sphere=null,rings=null,ringScreen=null,drag=null,place=null,hover=false,focusIndex=-1,openIndex=-1,lastFocus='none';
let lastStory=null,lastInsets=null,drawerReturnFocus=null,insetsObserver=null;
const layers=new Map(),rowsByHemi=new Map();
const mount=$('atlasCanvas'),status=$('sceneStatus'),list=$('bundleList'),controls=$('lesionControls');
const drawer=$('evidenceDrawer'),dock=$('labDock'),sheetHandle=$('sheetHandle');
// The bottom-sheet layout; must match lesion-lab.css's sheet media query (phones, portrait tablets).
const SHEET_LAYOUT=matchMedia('(max-width:700px),(max-width:900px) and (orientation:portrait)');
const stageEl=mount.closest('.lab-stage'),hudTitle=document.querySelector('.lab-hud-title'),
  consoleEl=document.querySelector('.lab-console'),chipsEl=document.querySelector('.lab-chips'),scopeEl=document.querySelector('.lab-scope'),
  storyEl=document.querySelector('.lab-story'),stageLabelEl=$('stageLabel');

const fmt=value=>(value<0?'−':'')+Math.abs(value).toFixed(1);
const count=value=>value.toLocaleString('en-US');
const plural=(n,word)=>`${count(n)} ${word}${n===1?'':'s'}`;
// A share that rounds to 0 or 100 without being either reads "<1%" or ">99%", so the percentage never contradicts the count.
const percent=(part,total)=>{const value=part/total*100;return part>0&&value<.5?'<1%':part<total&&value>=99.5?'>99%':`${Math.round(value)}%`;};
const el=(tag,props={},...children)=>{const node=Object.assign(document.createElement(tag),props);node.append(...children.filter(c=>c!==null&&c!==undefined&&c!==false));return node;};
const layer=()=>layers.get(lab.hemi);
const radiusOuter=()=>lab.radius+(lab.marginOn?lab.margin:0);
const flags=()=>loadFlags(lab.load),tornDown=()=>lab.load.status==='torn-down';

function showStatus(message){status.textContent=message;status.hidden=!message;}
const FAILED_TEXT='The 3D atlas could not load. Retry it, or read the method and sources below.';
const LOAD_TEXT={slow:'The 3D atlas is taking longer than expected. Retry it, or read the method and sources below.',failed:FAILED_TEXT,'switch-failed':FAILED_TEXT};
// Every load event goes through loadStep (lesion_model.js); false when the move does not apply.
function sendLoad(event,error){
  const next=loadStep(lab.load,event,error);
  if(event==='error')console.error(error);else if(event==='slow'&&next!==lab.load)console.warn(error.message);
  if(next===lab.load)return false;
  lab.load=next;renderLoad();return true;
}
function renderLoad(){
  const {status}=lab.load,{ready,loading}=flags(),text=LOAD_TEXT[status];
  if(status==='torn-down')return;
  if(text)showStatus(text);else if(status==='ready')showStatus('');
  $('retryScene').hidden=!text;controls.disabled=!ready||loading;
  if(text&&!ready){$('labSummary').textContent='The bundle list needs the 3D atlas. Retry it above; the method, sources and limits below remain available.';$('labSummary').dataset.empty='true';}
  syncPointer();
}
$('retryScene').addEventListener('click',()=>location.reload());
$('skipLink').addEventListener('click',event=>{event.preventDefault();$('labMain').focus();});

// The full-bleed stage subtracts the site header's real height (it varies by breakpoint and can
// wrap); lesion-lab.css falls back to a literal estimate, this corrects it once measured.
function syncHeaderHeight(){
  const header=document.querySelector('.studio-header');
  if(header)document.documentElement.style.setProperty('--studio-header-h',`${header.getBoundingClientRect().height}px`);
}
if(document.querySelector('.studio-header')){new ResizeObserver(syncHeaderHeight).observe(document.querySelector('.studio-header'));syncHeaderHeight();}

// ---- Line layer: one geometry per hemisphere, three passes that each keep one state ------------

function buildLayer(pack){
  const n=pack.points.length/3,arc=new Float32Array(n),sid=new Float32Array(n);
  let segments=0;
  for(let s=0;s<pack.count;s++){
    const a=pack.start[s],b=pack.start[s+1],p=pack.points;
    let total=0;for(let i=a+1;i<b;i++)total+=Math.hypot(p[i*3]-p[i*3-3],p[i*3+1]-p[i*3-2],p[i*3+2]-p[i*3-1]);
    let run=0;arc[a]=0;sid[a]=s;
    for(let i=a+1;i<b;i++){run+=Math.hypot(p[i*3]-p[i*3-3],p[i*3+1]-p[i*3-2],p[i*3+2]-p[i*3-1]);arc[i]=total>0?run/total:0;sid[i]=s;}
    segments+=b-a-1;
  }
  const index=new Uint32Array(segments*2);let k=0;
  for(let s=0;s<pack.count;s++)for(let i=pack.start[s];i<pack.start[s+1]-1;i++){index[k++]=i;index[k++]=i+1;}
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(pack.points,3));
  geometry.setAttribute('arc',new THREE.BufferAttribute(arc,1));
  geometry.setAttribute('sid',new THREE.BufferAttribute(sid,1));
  geometry.setIndex(new THREE.BufferAttribute(index,1));geometry.computeBoundingSphere();
  // Per streamline: R = state, G = DEC family, B = bundle index, A = lens visibility (255 bright, 46 dimmed). Read with texelFetch, never filtered.
  const rows=Math.ceil(pack.count/TEX_WIDTH),data=new Uint8Array(TEX_WIDTH*rows*4);
  for(let s=0;s<pack.count;s++){const bundle=pack.bundles[pack.bundleOf[s]];data[s*4+1]=GROUPS.indexOf(bundle.group);data[s*4+2]=pack.bundleOf[s];data[s*4+3]=255;}
  const texture=new THREE.DataTexture(data,TEX_WIDTH,rows,THREE.RGBAFormat,THREE.UnsignedByteType);texture.needsUpdate=true;
  const shared={uState:{value:texture},uFocus:{value:-1},uLensActive:{value:0},uTint:{value:DEC.map(hex=>new THREE.Color(hex))},uGhost:{value:new THREE.Color(GHOST)},
    uCorridor:{value:[CORRIDOR_COLOR.A,CORRIDOR_COLOR.B,BOTH_COLOR].map(hex=>new THREE.Color(hex))}};
  const objects=PASSES.map(pass=>{
    const material=new THREE.ShaderMaterial({uniforms:{...shared,uShow:{value:pass.show},uAlpha:{value:pass.alpha}},
      vertexShader:`attribute float arc;attribute float sid;uniform highp sampler2D uState;uniform float uShow;uniform float uFocus;uniform float uLensActive;
        varying float vArc;varying float vGroup;varying float vFocus;
        void main(){int id=int(sid+.5);vec4 v=texelFetch(uState,ivec2(id%${TEX_WIDTH},id/${TEX_WIDTH}),0);
          if(abs(floor(v.r*255.+.5)-uShow)>.5){gl_Position=vec4(2.,2.,2.,1.);return;}
          vArc=arc;vGroup=floor(v.g*255.+.5)+(uLensActive>.5&&v.a<.5?4.:0.);vFocus=uFocus>-.5&&abs(floor(v.b*255.+.5)-uFocus)<.5?1.:0.;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`uniform vec3 uTint[3];uniform vec3 uGhost;uniform vec3 uCorridor[3];uniform float uShow;uniform float uAlpha;uniform float uFocus;uniform float uLensActive;
        varying float vArc;varying float vGroup;varying float vFocus;
        void main(){float feather=smoothstep(0.,.06,min(vArc,1.-vArc));
          float dim=step(3.5,vGroup);float grp=vGroup-dim*4.;
          vec3 tint=grp<.5?uTint[0]:grp<1.5?uTint[1]:uTint[2];float alpha=uAlpha;
          if(uShow>2.5)tint=uShow<3.5?uCorridor[0]:uShow<4.5?uCorridor[1]:uCorridor[2];
          if(uShow<.5){if(vFocus>.5)alpha=.16;else tint=uGhost;}
          else if(uFocus>-.5&&vFocus>.5){alpha*=1.6;}
          else{
            if(uLensActive>.5&&uShow>.5&&uShow<2.5){
              if(dim>.5){tint=mix(uGhost,tint,.2);alpha*=0.16;}
              else if(uShow>1.5){alpha=min(uAlpha*1.25,.85);}
            }
            if(uFocus>-.5)alpha*=.35;
          }
          if(uShow>1.5&&uShow<2.5&&(uLensActive<.5||dim<.5)){tint=min(tint*1.12+vec3(.04*feather),vec3(1.));}
          gl_FragColor=vec4(tint,min(alpha,1.)*feather);}`,
      transparent:true,depthWrite:false,blending:THREE.NormalBlending,toneMapped:false});
    const lines=new THREE.LineSegments(geometry,material);lines.renderOrder=pass.order;lines.userData.kind='lesion-lab';return lines;
  });
  return {pack,geometry,texture,shared,objects,state:new Uint8Array(pack.count),anchors:new Map(),
    hits:{A:new Uint8Array(pack.count),B:new Uint8Array(pack.count)}};
}

function disposeLayer(entry){
  for(const object of entry.objects){stage?.scene.remove(object);object.material.dispose();}
  entry.geometry.dispose();entry.texture.dispose();
}

async function loadLayer(hemi){
  if(layers.has(hemi))return layers.get(hemi);
  const bundles=labBundles(scene.tractMeta,hemi);
  if(lab.load.status!=='slow')showStatus(`Loading ${bundles.length} sampled bundles…`);
  // Prime the first bundle so if the host ignores Range and returns 200 (full tracts.bin),
  // tract_ranges caches the full ArrayBuffer once and slices the remaining bundles in memory.
  const bytes=new Map();
  if(bundles.length){
    const first=await stage.loadBundleBytes([bundles[0].id]);
    for(const [k,v] of first)bytes.set(k,v);
    if(bundles.length>1){
      const rest=await stage.loadBundleBytes(bundles.slice(1).map(b=>b.id));
      for(const [k,v] of rest)bytes.set(k,v);
    }
  }
  const entries=bundles.map(meta=>({id:meta.id,group:meta.group,lines:decodeAtlasBundle({...meta,offset:0},bytes.get(meta.id))}));
  const entry=buildLayer(packStreamlines(entries));
  layers.set(hemi,entry);return entry;
}

// ---- Sphere and its silhouette rings ---------------------------------------------------------

const svgNS='http://www.w3.org/2000/svg';
function createSphere(){
  const material=new THREE.MeshStandardMaterial({color:0x9be1f0,emissive:0x2b6f80,emissiveIntensity:.35,roughness:.55,metalness:0,
    transparent:true,opacity:.24,depthWrite:false});
  sphere=new THREE.Mesh(new THREE.SphereGeometry(1,48,32),material);
  sphere.renderOrder=3;sphere.frustumCulled=false;sphere.userData.kind='lesion-lab';
  // Rings follow the frame actually drawn: updated from the render call, not from input events.
  sphere.onBeforeRender=(renderer,s,camera)=>updateRings(camera);
  stage.scene.add(sphere);
  const svg=document.createElementNS(svgNS,'svg');svg.classList.add('lab-rings');svg.setAttribute('aria-hidden','true');
  const lesionRing=document.createElementNS(svgNS,'polygon'),marginRing=document.createElementNS(svgNS,'polygon');
  lesionRing.classList.add('lab-ring');marginRing.classList.add('lab-ring','lab-ring-margin');
  svg.append(marginRing,lesionRing);mount.append(svg);
  rings={svg,lesionRing,marginRing,size:{w:mount.clientWidth,h:mount.clientHeight}};
  rings.observer=new ResizeObserver(()=>{rings.size={w:mount.clientWidth,h:mount.clientHeight};stage?.requestDraw();});rings.observer.observe(mount);
}

const RING_POINTS=96;
const ringTmp={};
// Exact outline of a sphere under perspective: the circle of tangent points seen from the camera,
// centred C − u·R²/d with radius R·√(d² − R²)/d in the plane normal to the view ray u.
function silhouette(camera,radius){
  const {Vector3}=THREE,t=ringTmp;
  t.c??=new Vector3();t.u??=new Vector3();t.a??=new Vector3();t.b??=new Vector3();t.p??=new Vector3();t.v??=new Vector3();
  t.c.fromArray(lab.centre);t.u.subVectors(t.c,camera.position);
  const d=t.u.length();if(d<=radius*1.01)return null;
  t.u.divideScalar(d);
  const rho=radius*Math.sqrt(d*d-radius*radius)/d;
  t.c.addScaledVector(t.u,-radius*radius/d);
  t.a.crossVectors(t.u,camera.up);if(t.a.lengthSq()<1e-8)t.a.set(1,0,0).cross(t.u);
  t.a.normalize();t.b.crossVectors(t.a,t.u).normalize();
  const {w,h}=rings.size,out=[];
  for(let i=0;i<RING_POINTS;i++){
    const angle=i/RING_POINTS*Math.PI*2;
    t.p.copy(t.c).addScaledVector(t.a,rho*Math.cos(angle)).addScaledVector(t.b,rho*Math.sin(angle));
    if(t.v.copy(t.p).applyMatrix4(camera.matrixWorldInverse).z>-camera.near)return null;
    t.p.project(camera);out.push([(t.p.x+1)/2*w,(1-t.p.y)/2*h]);
  }
  return out;
}
const pointsAttr=points=>points.map(([x,y])=>`${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
function updateRings(camera){
  if(!rings||!lab.centre)return;
  const inner=silhouette(camera,lab.radius);
  rings.lesionRing.setAttribute('points',inner?pointsAttr(inner):'');
  const outer=lab.marginOn&&inner?silhouette(camera,radiusOuter()):null;
  rings.marginRing.setAttribute('points',outer?pointsAttr(outer):'');
  if(!inner){ringScreen=null;return;}
  const centre=ringTmp.v.fromArray(lab.centre).project(camera),{w,h}=rings.size;
  const x=(centre.x+1)/2*w,y=(1-centre.y)/2*h;
  ringScreen={x,y,r:Math.max(...inner.map(([px,py])=>Math.hypot(px-x,py-y)))};
}

// ---- Corridors: a cortical entry, a straight cylinder to the sphere's near surface ----------------

const corridorRadius=()=>lab.corridorMm/2;
function drawCorridors(){
  if(!scene)return;
  const specs=CORRIDOR_IDS.filter(id=>lab.corridors[id]?.axis).map(id=>{
    const {start,end}=lab.corridors[id].axis;
    return {id,label:`Corridor ${id}`,color:CORRIDOR_COLOR[id],start,end,radiusMm:corridorRadius()};
  });
  scene.setCorridors(specs);
}
// The cortex shells actually drawn (atlas_scene.js marks them with the atlas-cortex render role).
function visibleCortex(){
  const meshes=[],shown=node=>{for(let o=node;o;o=o.parent)if(!o.visible)return false;return true;};
  stage.scene.traverse(node=>{if(node.isMesh&&node.material?.userData?.renderRole==='atlas-cortex'&&shown(node))meshes.push(node);});
  return meshes;
}
function cortexHit(point){
  const {Vector2,Raycaster}=THREE,t=dragTmp,{w,h}=rings.size;
  t.ndc??=new Vector2();t.ray??=new Raycaster();
  t.ndc.set(point.x/w*2-1,-(point.y/h)*2+1);t.ray.setFromCamera(t.ndc,stage.camera);
  const hit=t.ray.intersectObjects(visibleCortex(),false)[0];
  return hit?[hit.point.x,hit.point.y,hit.point.z].map(v=>Math.round(v*10)/10):null;
}
function setEntry(id,point){
  lab.entries[id]=point;lab.corridors[id]=null;
  applyGeometry();settle();
}
function setPlacing(id){
  lab.placing=id;
  if(id){const panel=document.querySelector('.lab-corridors-panel');if(panel)panel.open=true;}
  for(const button of document.querySelectorAll('[data-entry]'))button.setAttribute('aria-pressed',String(button.dataset.entry===id));
  syncPointer();
  $('corridorHint').textContent=id?`Click the cortex where corridor ${id} enters. Drag still rotates the view; Esc cancels.`:
    'Choose an entry, then click the cortex where the corridor starts. The corridor runs straight to the sphere.';
}

function corridorRows(entry,id){
  if(!lab.corridors[id]?.axis)return null;
  return summarizeCorridor(entry.pack,entry.hits[id],entry.state);
}
function renderCorridors(entry){
  const results={};
  for(const id of CORRIDOR_IDS){
    const rows=corridorRows(entry,id),corridor=lab.corridors[id];
    const cut=rows?rows.filter(r=>r.cut>0):[];
    results[id]={rows,cut,lines:cut.reduce((n,r)=>n+r.cut,0),lengthMm:corridor?.axis?.lengthMm??null,
      inside:corridor?.state==='inside',placed:Boolean(lab.entries[id])};
  }
  lab.corridorResults=results;
  const items=CORRIDOR_IDS.map(id=>{
    const r=results[id],swatch=el('span',{className:'lab-corridor-swatch'});swatch.dataset.corridor=id;swatch.setAttribute('aria-hidden','true');
    let text;
    if(!r.placed)text='No entry yet.';
    else if(r.inside)text='The entry lies inside the sphere. Choose a point outside it.';
    else text=`${Math.round(r.lengthMm)} mm to the sphere · cuts ${plural(r.cut.length,'bundle')}, `+
      `${count(r.lines)} sampled streamline${r.lines===1?'':'s'} the sphere does not`;
    const clear=r.placed?el('button',{type:'button',className:'lab-corridor-clear',textContent:'Clear'}):null;
    clear?.addEventListener('click',()=>{if(lab.placing===id)setPlacing(null);setEntry(id,null);});
    const item=el('li',{},swatch,el('span',{className:'lab-corridor-name',textContent:`Corridor ${id}`}),el('span',{className:'lab-corridor-text',textContent:text}),clear);
    item.dataset.corridor=id;
    return item;
  });
  $('corridorList').replaceChildren(...items);
  const any=CORRIDOR_IDS.some(id=>results[id].rows);
  $('compareCorridors').hidden=!any;
  renderCompare(results);
}
function renderCompare(results){
  const section=$('corridorCompare'),drawn=CORRIDOR_IDS.filter(id=>results[id].rows);
  section.hidden=!drawn.length;
  if(!drawn.length)return;
  const ids=new Map();
  for(const id of drawn)results[id].rows.forEach((row,index)=>{if(row.cut>0)ids.set(index,row);});
  const order=[...ids.keys()].sort((a,b)=>{
    const total=index=>drawn.reduce((n,id)=>n+results[id].rows[index].cut/results[id].rows[index].total,0);
    return total(b)-total(a)||a-b;
  });
  const cell=(id,index)=>{
    const result=results[id];
    if(!result.rows)return el('td',{textContent:'not placed'});
    const row=result.rows[index];
    return el('td',{textContent:row.cut?`${count(row.cut)} (${percent(row.cut,row.total)})`:'0'});
  };
  const head=el('tr',{},el('th',{scope:'col',textContent:'Bundle'}),...CORRIDOR_IDS.map(id=>{
    const th=el('th',{scope:'col',textContent:id});th.dataset.corridor=id;return th;}));
  const length=el('tr',{className:'lab-compare-total'},el('th',{scope:'row',textContent:'Length to the sphere'}),
    ...CORRIDOR_IDS.map(id=>el('td',{textContent:results[id].rows?`${Math.round(results[id].lengthMm)} mm`:'not placed'})));
  const totals=el('tr',{className:'lab-compare-total'},el('th',{scope:'row',textContent:'Bundles · streamlines cut'}),
    ...CORRIDOR_IDS.map(id=>el('td',{textContent:results[id].rows?`${count(results[id].cut.length)} · ${count(results[id].lines)}`:'not placed'})));
  const body=order.map(index=>{
    const row=ids.get(index),name=el('th',{scope:'row'});
    const swatch=el('span',{className:'lab-swatch'});swatch.dataset.group=row.group;swatch.setAttribute('aria-hidden','true');
    name.append(swatch,bundleLabel(row.id));
    return el('tr',{},name,...CORRIDOR_IDS.map(id=>cell(id,index)));
  });
  $('compareTable').replaceChildren(el('thead',{},head),el('tbody',{},length,totals,...body));
  $('compareEmpty').hidden=order.length>0;
  const named=$('compareNamed');
  named.replaceChildren(...drawn.map(id=>{
    const list=namedDeficits(results[id].rows,lab.hemi);
    const item=el('li',{},el('strong',{textContent:`Corridor ${id}: `}),list.length?list.map(n=>n.object).join('; '):'none named for the bundles it cuts');
    item.dataset.corridor=id;return item;
  }));
}

// ---- State changes ---------------------------------------------------------------------------

let panelTimer=0,panelAt=0,announceTimer=0,urlTimer=0;
function applyGeometry(){
  const entry=layer();if(!entry||!lab.centre)return;
  const started=performance.now();
  const changed=classify(entry.pack,{centre:lab.centre,radius:lab.radius,margin:lab.marginOn?lab.margin:0},entry.state);
  const corridorChanged=classifyCorridors(entry.pack,{entries:lab.entries,centre:lab.centre,radius:lab.radius,corridorMm:lab.corridorMm,hemi:lab.hemi},lab.corridors,entry.hits);
  if(corridorChanged)drawCorridors();
  if(changed||corridorChanged){
    const data=entry.texture.image.data,{A,B}=entry.hits;
    for(let s=0;s<entry.pack.count;s++){
      const own=entry.state[s];
      data[s*4]=own===CUT?CUT:A[s]&&B[s]?CORRIDOR_BOTH:A[s]?CORRIDOR_A:B[s]?CORRIDOR_B:own;
    }
    entry.texture.needsUpdate=true;
  }
  lab.classifyMs=performance.now()-started;lab.classifyMax=Math.max(lab.classifyMax,lab.classifyMs);
  sphere.position.fromArray(lab.centre);sphere.scale.setScalar(lab.radius);
  stage.requestDraw();
  const [x,y,z]=lab.centre;
  $('positionReadout').textContent=`MNI x ${fmt(x)}, y ${fmt(y)}, z ${fmt(z)} mm`;
  for(const [axis,id] of [[0,'posX'],[1,'posY'],[2,'posZ']])if(document.activeElement!==$(id))$(id).value=String(lab.centre[axis]);
  $('midlineNote').hidden=Math.abs(x)>=radiusOuter();
  schedulePanel();
}
function schedulePanel(){
  const wait=PANEL_MS-(performance.now()-panelAt);
  if(wait<=0){clearTimeout(panelTimer);panelTimer=0;renderPanel();}
  else if(!panelTimer)panelTimer=setTimeout(()=>{panelTimer=0;renderPanel();},wait);
}
function settle(){
  clearTimeout(panelTimer);panelTimer=0;renderPanel();
  clearTimeout(urlTimer);urlTimer=setTimeout(writeURL,250);
  clearTimeout(announceTimer);announceTimer=setTimeout(announce,ANNOUNCE_MS);
}
function setCentre(next,{source='control'}={}){
  const entry=layer();if(!entry)return;
  const centre=clampCentre(next,lab.hemi,entry.pack.extent);
  if(lab.centre&&centre.every((v,i)=>v===lab.centre[i]))return;
  lab.centre=centre;
  if(source!=='anchor')$('anchor').value='';
  if(source!=='preset'&&lab.preset){lab.preset=null;syncPresetUI();}
  applyGeometry();
}

function writeURL(){
  if(!lab.centre)return;
  const params=new URLSearchParams({hemi:lab.hemi,x:String(lab.centre[0]),y:String(lab.centre[1]),z:String(lab.centre[2]),r:String(lab.radius)});
  if(lab.marginOn)params.set('margin',String(lab.margin));
  for(const id of CORRIDOR_IDS)if(lab.entries[id])params.set(id.toLowerCase(),lab.entries[id].join(','));
  if(CORRIDOR_IDS.some(id=>lab.entries[id])&&lab.corridorMm!==CORRIDOR_MM.initial)params.set('cd',String(lab.corridorMm));
  if(lab.lens==='custom'&&lab.customTasks.length)params.set('tasks',lab.customTasks.join(','));
  else if(lab.lens!=='all')params.set('lens',lab.lens);
  if(testMode)params.set('test','1');
  history.replaceState(null,'',`${location.pathname}?${params}`);
}
function announce(){
  if(!lab.centre)return;
  const cut=lab.reached.filter(r=>r.cut>0);
  const where=`Sphere at x ${fmt(lab.centre[0])}, y ${fmt(lab.centre[1])}, z ${fmt(lab.centre[2])} millimetres, radius ${lab.radius}.`;
  const corridors=CORRIDOR_IDS.filter(id=>lab.corridorResults?.[id]?.rows).map(id=>{
    const r=lab.corridorResults[id];return ` Corridor ${id}, ${Math.round(r.lengthMm)} millimetres, cuts ${plural(r.lines,'more sampled streamline')} in ${plural(r.cut.length,'bundle')}.`;
  }).join('');
  const presetInfo=lab.preset?` Preset ${presetOf(lab.preset)?.label}.`:'';
  const lensInfo=lab.lens==='custom'?` Custom battery ${lab.customTasks.length} tasks.`:lab.lens!=='all'?` Lens ${lensOf(lab.lens)?.label}.`:'';
  $('announce').textContent=(cut.length?`${where} It cuts ${plural(cut.length,'bundle')}: ${cut.slice(0,5).map(r=>bundleLabel(r.id)).join(', ')}${cut.length>5?', and more':''}.`:
    `${where} It cuts no sampled streamline.`)+corridors+presetInfo+lensInfo;
}

// ---- Story: the HUD sentence and chips, built only from composeStory's closed templates ------

function runNode(run){
  switch(run.type){
    case 'number':return el('span',{className:'lab-story-number',textContent:run.text});
    case 'bundle':{const span=el('span',{className:'lab-story-bundle',textContent:run.text});span.dataset.group=run.group;return span;}
    case 'deficit':{const button=el('button',{type:'button',className:'lab-story-chip',textContent:run.text});
      button.addEventListener('click',()=>openEvidenceFor(run.id));return button;}
    case 'more':{const button=el('button',{type:'button',className:'lab-story-chip',textContent:run.text});
      button.addEventListener('click',()=>openDrawer());return button;}
    default:return document.createTextNode(run.text);
  }
}
function renderStory(entry,marginLines){
  lastStory=composeStory({rows:lab.rows,hemi:lab.hemi,radius:lab.radius,marginOn:lab.marginOn,margin:lab.margin,
    marginLines,totalLines:entry.pack.count});
  $('storyText').replaceChildren(...lastStory.runs.map(runNode));
}
// The desktop story card and controls rail are capped to their grid rows and scroll; data-more fades
// the bottom edge while content remains below, so a cut-off line reads as "scroll for more", not as
// a clipped card.
function syncMore(card){if(card)card.dataset.more=String(card.scrollHeight-card.clientHeight-card.scrollTop>2);}
// The capped story card ends on a whole line: its height is snapped to padding plus a whole number of
// text lines, and scrolling settles on line boundaries (padding is one line, so both edges stay clean).
function storyLineHeight(){return parseFloat(getComputedStyle($('storyText')).lineHeight)||0;}
function snapStory(){
  const card=$('labStory');if(!card)return;
  card.style.maxHeight='';
  const cs=getComputedStyle(card),lh=storyLineHeight();
  if(cs.overflowY!=='auto'||!(lh>0)||card.scrollHeight<=card.clientHeight+1){syncMore(card);return;}
  const pt=parseFloat(cs.paddingTop),border=parseFloat(cs.borderTopWidth)+parseFloat(cs.borderBottomWidth);
  const k=Math.floor((card.clientHeight-pt)/lh);
  if(k>=1)card.style.maxHeight=`${pt+k*lh+border}px`;
  syncMore(card);
}
$('labStory')?.addEventListener('scrollend',()=>{
  const card=$('labStory'),lh=storyLineHeight();
  if(!lh||getComputedStyle(card).overflowY!=='auto')return;
  const max=card.scrollHeight-card.clientHeight,target=Math.min(Math.round(card.scrollTop/lh)*lh,Math.floor(max/lh)*lh);
  if(Math.abs(target-card.scrollTop)>1)card.scrollTo({top:target});
});
addEventListener('resize',()=>snapStory());
const syncStoryMore=()=>{snapStory();};
document.fonts?.ready.then(()=>snapStory());
for(const card of [$('labStory'),$('lesionControls')].filter(Boolean)){
  card.addEventListener('scroll',()=>syncMore(card),{passive:true});
  new ResizeObserver(()=>syncMore(card)).observe(card);
}
for(const details of $('lesionControls')?.querySelectorAll('details')??[]){
  details.addEventListener('toggle',event=>{
    const target=event.currentTarget,rail=SHEET_LAYOUT.matches?dock:$('lesionControls');
    syncMore($('lesionControls'));
    if(!target.open)return;
    const over=target.getBoundingClientRect().bottom-rail.getBoundingClientRect().bottom;
    if(over>0)rail.scrollBy({top:over+8,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  });
}
if($('labStory')){
  new MutationObserver(syncStoryMore).observe($('storyText'),{childList:true,subtree:true,characterData:true});
  new MutationObserver(syncStoryMore).observe($('storyTesting'),{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['hidden']});
}
function updateChips(bundles,linesCut,linesTotal){
  $('chipRadius').textContent=`${lab.radius} mm`;
  $('chipMargin').textContent=lab.marginOn?`${lab.margin} mm`:'Off';
  $('chipBundles').textContent=String(bundles);
  $('chipLines').textContent=count(linesCut);
  $('chipLinesTotal').textContent=count(linesTotal);
}
// A story chip names a bundle's first cited deficit; jump to that bundle's row and open it, the
// same target a reader would reach by scanning the drawer themselves.
function openEvidenceFor(id){
  openDrawer();
  const item=list.querySelector(`li[data-bundle="${id}"]`);
  if(!item)return;
  const details=item.querySelector('details');
  if(details)details.open=true;
  item.scrollIntoView({block:'nearest'});
}

// ---- Panel: summary, named deficits, one row per bundle reached ------------------------------

function rowFor(entry,index){
  const cache=rowsByHemi.get(lab.hemi)??new Map();rowsByHemi.set(lab.hemi,cache);
  if(cache.has(index))return cache.get(index);
  const bundle=entry.pack.bundles[index],{applying,other}=evidenceFor(bundle.id,lab.hemi);
  const name=el('span',{className:'lab-bundle-name',textContent:bundleLabel(bundle.id)});
  const counts=el('span',{className:'lab-bundle-count'});
  const bar=el('span',{className:'lab-bar'},el('span'),el('span'));bar.setAttribute('aria-hidden','true');
  const withPmid=applying.filter(c=>c.pmids.length).length;
  const evidence=el('span',{className:'lab-bundle-evidence',textContent:applying.length?
    `${plural(applying.length,'quoted statement')}${withPmid?` · ${count(withPmid)} with a PMID on the cited slide`:''}`:
    other.length?`No quoted evidence for a ${HEMI_NAME[lab.hemi]} hemisphere lesion`:'No quoted evidence'});
  if(!applying.length)evidence.dataset.none='true';
  const swatch=el('span',{className:'lab-swatch'});swatch.dataset.group=bundle.group;swatch.setAttribute('aria-hidden','true');
  const details=el('details',{className:'lab-bundle'},el('summary',{},swatch,name,counts,bar,evidence));
  details.dataset.group=bundle.group;
  const item=el('li',{},details);item.dataset.bundle=bundle.id;
  details.addEventListener('toggle',()=>{
    if(details.open&&!details.querySelector('.lab-bundle-body'))details.append(bundleBody(bundle,applying,other));
    openIndex=details.open?index:openIndex===index?-1:openIndex;setFocus();
  });
  item.addEventListener('pointerenter',()=>{focusIndex=index;setFocus();});
  item.addEventListener('pointerleave',()=>{if(focusIndex===index){focusIndex=-1;setFocus();}});
  const row={item,details,counts,bar};cache.set(index,row);return row;
}
// bundleFocus (lesion_model.js) decides; a hover whose row left the list ends here, so it does not come back with the row.
function setFocus(){
  const entry=layer();if(!entry)return;
  const focus=bundleFocus({hovered:focusIndex,open:openIndex},lab.reached.map(r=>r.index));
  focusIndex=focus.hovered;lastFocus=focus.state;
  if(entry.shared.uFocus.value!==focus.index){entry.shared.uFocus.value=focus.index;stage.requestDraw();}
}

const SLIDES=cites=>cites.map(c=>c.replace(/^m/,'')).join(', ');
function fact(claim){
  const article=el('article',{className:'fact'},
    el('p',{className:'fact-rel'},claim.subject,' ',el('span',{className:'verb',textContent:VERBS.INJURY_CAUSES}),' ',claim.object));
  if(claim.condition==='bilateral')article.append(el('p',{className:'lab-tag',textContent:'Stated for bilateral damage'}));
  if(claim.condition==='dominant')article.append(el('p',{className:'lab-tag',textContent:'Stated for dominant-hemisphere damage'}));
  if(claim.site)article.append(el('p',{className:'lab-tag',textContent:`Where the notes place the injury: “${claim.site}”`}));
  if(claim.contested)article.append(el('p',{className:'contested',textContent:'Contested in the notes'}));
  article.append(el('blockquote',{},el('p',{textContent:claim.quote}),
    el('cite',{textContent:`Teaching notes · ${claim.section}${claim.cites.length?` · master slide${claim.cites.length>1?'s':''} ${SLIDES(claim.cites)}`:''}`})));
  const sources=el('p',{className:'lab-sources'});
  if(claim.sources.length){
    sources.append(`Listed on the cited slide${claim.cites.length>1?'s':''}:`);
    for(const source of claim.sources)sources.append(el('span',{},
      el('a',{href:`https://pubmed.ncbi.nlm.nih.gov/${source.pmid}/`,target:'_blank',rel:'noopener noreferrer',textContent:`PMID ${source.pmid}`}),
      ` · ${source.citation}`));
  }else sources.textContent=claim.cites.length?'No PMID on the cited slides.':'No slide or PMID recorded for this statement.';
  article.append(sources);
  return article;
}
function bundleBody(bundle,applying,other){
  const body=el('div',{className:'lab-bundle-body'});
  if(!applying.length)body.append(el('p',{textContent:other.length?
    `No quoted evidence for a ${HEMI_NAME[lab.hemi]} hemisphere lesion. The notes state the following for the other side only.`:
    'No quoted evidence. The connections graph quotes no statement about injury to this bundle.'}));
  for(const claim of applying)body.append(fact(claim));
  if(other.length){
    const otherSide=HEMI_NAME[lab.hemi==='L'?'R':'L'];
    body.append(el('div',{className:'lab-other'},el('p',{textContent:`Stated for a ${otherSide} hemisphere lesion`}),...other.map(fact)));
  }
  return body;
}

const familyOfBundle=id=>(/_[LR]$/.test(id)?id.slice(0,-2):id);
function applyTestLensTexture(entry,hemi,lensId,customTasks=lab.customTasks){
  if(!entry)return;
  const customActive=lensId==='custom'&&customTasks.length>0;
  const lens=customActive?null:lensOf(lensId);
  const active=customActive||Boolean(lens&&lens.id!=='all');
  const data=entry.texture.image.data;
  if(!active){
    for(let s=0;s<entry.pack.count;s++)data[s*4+3]=255;
    entry.shared.uLensActive.value=0;
  }else{
    const interrogatedFamilies=customActive
      ?interrogatedFamiliesForTasks(hemi,customTasks)
      :interrogatedFamiliesForLens(hemi,lens.id);
    for(let s=0;s<entry.pack.count;s++){
      const fam=familyOfBundle(entry.pack.bundles[entry.pack.bundleOf[s]].id);
      data[s*4+3]=interrogatedFamilies.has(fam)?46:255;
    }
    entry.shared.uLensActive.value=1;
  }
  entry.texture.needsUpdate=true;
  stage?.requestDraw();
}
function syncBatteryUI(){
  const selected=new Set(lab.customTasks);
  for(const btn of document.querySelectorAll('[data-battery-task]')){
    btn.setAttribute('aria-pressed',String(selected.has(btn.dataset.batteryTask)));
  }
  const clearBtn=$('clearBattery');
  if(clearBtn)clearBtn.disabled=!lab.customTasks.length;
}
function syncLensUI(){
  setPressed('[data-lens]',lab.lens==='custom'?'':lab.lens,'lens');
  syncBatteryUI();
  const note=$('lensNote');
  if(!note)return;
  if(lab.lens==='custom'&&lab.customTasks.length){
    const ev=evaluateCustomBattery(lab.rows,lab.hemi,lab.customTasks);
    note.textContent=`Dimmed = interrogated (not spared). Bright = blind spots or uncurated. ${ev.lens.summary}`;
    return;
  }
  const lens=lensOf(lab.lens);
  if(!lens)return;
  const shortSummaries={
    'asleep-mep':'CST only; language, initiation & vision stay bright.',
    'awake-naming':'AF/IFOF/UF only; reading, FAT, SLF III & motor stay bright.',
    tailored:'Testable pathways dimmed; Fornix, TR_A & DRTT stay bright.',
  };
  note.textContent=lens.id==='all'?lens.summary:`Dimmed = interrogated (not spared). Bright = blind spots or uncurated. ${shortSummaries[lens.id]??lens.summary}`;
}
function syncPresetUI(){
  setPressed('[data-preset]',lab.preset??'','preset');
}
function setLens(lensId,{announceNow=true}={}){
  const next=lensOf(lensId)?lensId:'all';
  if(next===lab.lens&&!lab.customTasks.length)return;
  lab.customTasks=[];
  lab.lens=next;
  syncLensUI();
  applyTestLensTexture(layer(),lab.hemi,lab.lens,lab.customTasks);
  renderTestingProtocols(lab.rows,lab.hemi);
  clearTimeout(urlTimer);urlTimer=setTimeout(writeURL,250);
  if(announceNow){clearTimeout(announceTimer);announceTimer=setTimeout(announce,ANNOUNCE_MS);}
}
function toggleBatteryTask(taskId){
  const idx=lab.customTasks.indexOf(taskId);
  if(idx>=0)lab.customTasks.splice(idx,1);
  else lab.customTasks.push(taskId);
  lab.lens=lab.customTasks.length?'custom':'all';
  syncLensUI();
  applyTestLensTexture(layer(),lab.hemi,lab.lens,lab.customTasks);
  renderTestingProtocols(lab.rows,lab.hemi);
  clearTimeout(urlTimer);urlTimer=setTimeout(writeURL,250);
  clearTimeout(announceTimer);announceTimer=setTimeout(announce,ANNOUNCE_MS);
}
function clearBattery(){
  if(!lab.customTasks.length&&lab.lens==='all')return;
  lab.customTasks=[];
  lab.lens='all';
  syncLensUI();
  applyTestLensTexture(layer(),lab.hemi,lab.lens,lab.customTasks);
  renderTestingProtocols(lab.rows,lab.hemi);
  clearTimeout(urlTimer);urlTimer=setTimeout(writeURL,250);
  clearTimeout(announceTimer);announceTimer=setTimeout(announce,ANNOUNCE_MS);
}
function commitPresetState(preset){
  lab.preset=preset.id;
  lab.radius=preset.radius;
  $('radius').value=String(lab.radius);$('radiusValue').textContent=`${lab.radius} mm`;
  lab.customTasks=[];
  lab.lens=preset.defaultLens;
  syncPresetUI();
  syncLensUI();
}
async function applyPreset(presetId){
  const preset=presetOf(presetId);
  if(!preset)return;
  if(preset.hemi!==lab.hemi){
    await switchHemisphere(preset.hemi,{centre:[...preset.centre],source:'preset',onLoaded:()=>commitPresetState(preset)});
  }else{
    commitPresetState(preset);
    applyTestLensTexture(layer(),lab.hemi,lab.lens,lab.customTasks);
    const prev=lab.centre;
    setCentre([...preset.centre],{source:'preset'});
    if(prev&&lab.centre===prev)applyGeometry();
    settle();
  }
}

const protocolTag=p=>p.id==='fornix-bilateral'?'Fornix':p.id==='slf2-right'?'Right SLF II':p.families.join('/');

function updateTractLabels(){
  if(!tractLabels||labelFrame)return;
  labelFrame=requestAnimationFrame(()=>{
    labelFrame=0;
    if(!tractLabels)return;
    const entry=layer();
    tractLabels.update({
      reached:lab.reached,
      evalLens:lab.evalLens,
      entry,
      stage,
      THREE,
      anchorFor,
      isMobile:SHEET_LAYOUT.matches,
    });
  });
}

function formatHudTestingText(evalLens,hud){
  if(!evalLens.protocols.length&&!evalLens.unmatchedCutIds.length)return '';
  const extra=evalLens.unmatchedCutIds.length?` + ${evalLens.unmatchedCutIds.length} uncurated`:'';
  if(!evalLens.active){
    if(!evalLens.protocols.length)return `Testing: ${hud.unmatchedCount} uncurated cut bundle${hud.unmatchedCount===1?'':'s'}`;
    return `Testing: ${hud.mapCount} map, ${hud.monitorCount} monitor${hud.untestableCount?` · ${hud.untestableCount} corridor only`:''}`;
  }
  const blindTags=evalLens.blindSpotProtocols.map(protocolTag);
  const dimTags=evalLens.interrogatedProtocols.map(protocolTag);
  const cap=(list,n=3)=>list.length>n?`${list.slice(0,n).join(', ')}, more`:list.join(', ');
  if(blindTags.length&&dimTags.length){
    return `${evalLens.lens.shortLabel}: ${blindTags.length} blind spot${blindTags.length===1?'':'s'} (${cap(blindTags)})${extra} · ${dimTags.length} dimmed (${cap(dimTags)})`;
  }
  if(blindTags.length)return `${evalLens.lens.shortLabel}: ${blindTags.length} blind spot${blindTags.length===1?'':'s'} (${cap(blindTags)})${extra} · 0 dimmed`;
  if(dimTags.length)return `${evalLens.lens.shortLabel}: 0 blind spots${extra} · ${dimTags.length} dimmed (${cap(dimTags)})`;
  return `${evalLens.lens.shortLabel}: ${evalLens.unmatchedCutIds.length} uncurated cut bundle${evalLens.unmatchedCutIds.length===1?'':'s'} (bright)`;
}

function renderTestingProtocols(rows,hemi){
  const block=$('testingBlock'),listEl=$('testingList'),coverageEl=$('testingCoverage'),storyTesting=$('storyTesting');
  const evalLens=lab.lens==='custom'?evaluateCustomBattery(rows,hemi,lab.customTasks):evaluateTestLens(rows,hemi,lab.lens);
  const hud=hudTestingSummary(rows,hemi,lab.lens,lab.customTasks);
  lab.evalLens=evalLens;
  if(lab.lens==='custom')syncLensUI();
  const hudText=formatHudTestingText(evalLens,hud);
  lab.hudTestingText=hudText;
  if(storyTesting){storyTesting.textContent=hudText;storyTesting.hidden=!hudText;}
  const testingRoute=location.pathname.endsWith('.html')?'./testing.html':'./testing';
  const mapLink=$('openTestingMapLink');
  if(mapLink){
    const topTarget=evalLens.blindSpotProtocols[0]?.id??evalLens.protocols[0]?.id;
    mapLink.href=topTarget?`${testingRoute}?target=${topTarget}`:`${testingRoute}?hemi=${hemi}`;
  }
  updateTractLabels();
  if(!block||!listEl)return;
  const {protocols,unmatchedCutIds}=evalLens;
  const hasAny=protocols.length>0||unmatchedCutIds.length>0;
  block.hidden=!hasAny;
  if(!hasAny){listEl.replaceChildren();if(coverageEl)coverageEl.hidden=true;return;}
  const blindSet=new Set(evalLens.blindSpotProtocols.map(p=>p.id));
  const testingBase=`${testingRoute}?target=`;
  const entry=layer();
  listEl.replaceChildren(...protocols.map(item=>{
    const mapNames=item.mappingTaskList.map(t=>t.name);
    const monNames=item.monitoringTaskList.map(t=>t.name);
    const badge=el('span',{className:'lab-testing-badge',textContent:item.modeInfo?.badge??item.mode});
    badge.dataset.badge=item.modeInfo?.badge??'';
    const head=el('div',{className:'lab-testing-head'},el('strong',{textContent:item.name}),badge);
    let lensTag=null;
    if(evalLens.active){
      const isBlind=blindSet.has(item.id);
      lensTag=el('span',{className:'lab-testing-lens',textContent:isBlind?'Blind spot':'Interrogated (dimmed)'});
    }
    const bundles=el('p',{className:'lab-testing-bundles',textContent:item.matchedBundles.map(b=>bundleLabel(b.id)).join(', ')});
    const taskLines=[];
    if(mapNames.length)taskLines.push(el('p',{className:'lab-testing-tasks',textContent:`Map: ${mapNames.join(', ')}`}));
    if(monNames.length)taskLines.push(el('p',{className:'lab-testing-tasks',textContent:`Monitor: ${monNames.join(', ')}`}));
    if(!taskLines.length)taskLines.push(el('p',{className:'lab-testing-tasks',textContent:'No real-time probe; protect corridor geometry.'}));
    const warn=el('p',{className:'lab-testing-blindspot',textContent:item.blindSpot});
    const link=el('a',{className:'lab-testing-link',href:`${testingBase}${item.id}`,textContent:'Open testing card'});
    const li=el('li',{className:'lab-testing-item'},head,lensTag,bundles,...taskLines,warn,link);
    if(evalLens.active)li.dataset.lensStatus=blindSet.has(item.id)?'blind':'interrogated';
    const primaryBundleId=item.matchedBundles[0]?.id;
    const primaryIndex=entry&&primaryBundleId?entry.pack.bundles.findIndex(b=>b.id===primaryBundleId):-1;
    if(primaryIndex>=0){
      li.addEventListener('pointerenter',()=>{focusIndex=primaryIndex;setFocus();});
      li.addEventListener('pointerleave',()=>{if(focusIndex===primaryIndex){focusIndex=-1;setFocus();}});
    }
    return li;
  }));
  if(coverageEl){
    coverageEl.hidden=!unmatchedCutIds.length;
    if(unmatchedCutIds.length){
      coverageEl.textContent=`No curated testing card yet for: ${unmatchedCutIds.map(bundleLabel).join(', ')}. Absence of a card does not mean monitoring-silent or safe.`;
    }
  }
}

function renderPanel(){
  panelAt=performance.now();
  const entry=layer();if(!entry||!lab.centre)return;
  lab.rows=summarize(entry.pack,entry.state);
  const reached=lab.rows.map((row,index)=>({...row,index})).filter(r=>r.cut>0||r.margin>0)
    .sort((a,b)=>b.cut/b.total-a.cut/a.total||b.margin/b.total-a.margin/a.total||a.index-b.index);
  lab.reached=reached;
  const cutRows=reached.filter(r=>r.cut>0),cutLines=cutRows.reduce((n,r)=>n+r.cut,0),marginLines=reached.reduce((n,r)=>n+r.margin,0);
  const summary=$('labSummary');
  if(cutRows.length){
    summary.textContent=`Cuts ${plural(cutRows.length,'bundle')} · ${count(cutLines)} of ${count(entry.pack.count)} sampled streamlines`+
      (lab.marginOn&&marginLines?` · ${count(marginLines)} more within the ${lab.margin} mm margin`:'');
    delete summary.dataset.empty;
  }else{
    summary.textContent=lab.marginOn&&marginLines?
      `No sampled streamline passes through the sphere; ${count(marginLines)} run within the ${lab.margin} mm margin.`:
      'No sampled streamline passes through the sphere here. Move it into the white matter.';
    summary.dataset.empty='true';
  }
  lab.named=namedDeficits(lab.rows,lab.hemi);
  const named=$('namedList');
  // Bundle labels already contain " · left", so bundles are separated by commas.
  named.replaceChildren(...lab.named.map(n=>el('li',{},n.object,el('small',{textContent:
    [n.condition==='dominant'?'Dominant hemisphere':null,n.bundles.map(bundleLabel).join(', ')].filter(Boolean).join(' · ')}))));
  $('namedBlock').hidden=!lab.named.length;
  renderTestingProtocols(lab.rows,lab.hemi);
  const items=reached.map(r=>{
    const row=rowFor(entry,r.index);
    row.counts.textContent=`${count(r.cut)} of ${count(r.total)} sampled streamlines cut (${percent(r.cut,r.total)})`+
      (r.margin?` · ${count(r.margin)} more within the margin`:'');
    row.bar.style.setProperty('--share',`${(r.cut/r.total*100).toFixed(1)}%`);
    row.bar.style.setProperty('--margin-share',`${(r.margin/r.total*100).toFixed(1)}%`);
    return row.item;
  });
  const current=[...list.children];
  if(current.length!==items.length||current.some((node,i)=>node!==items[i]))list.replaceChildren(...items);
  setFocus();
  renderStory(entry,marginLines);
  updateChips(cutRows.length,cutLines,entry.pack.count);
  renderCorridors(entry);
}

// ---- Controls ---------------------------------------------------------------------------------

function setRanges(entry){
  const [lo,hi]=entry.pack.extent,down=v=>Math.floor(v*2)/2,up=v=>Math.ceil(v*2)/2;
  const x=lab.hemi==='L'?[down(lo[0]),0]:[0,up(hi[0])];
  for(const [id,[min,max]] of [['posX',x],['posY',[down(lo[1]),up(hi[1])]],['posZ',[down(lo[2]),up(hi[2])]]]){$(id).min=String(min);$(id).max=String(max);}
  const select=$('anchor');select.replaceChildren(el('option',{value:'',textContent:'Choose a bundle'}));
  for(const group of GROUPS){
    const members=entry.pack.bundles.map((b,index)=>({...b,index})).filter(b=>b.group===group)
      .sort((a,b)=>bundleLabel(a.id).localeCompare(bundleLabel(b.id)));
    if(members.length)select.append(el('optgroup',{label:group},...members.map(b=>el('option',{value:b.id,textContent:bundleLabel(b.id)}))));
  }
}
function anchorFor(entry,id){
  const index=entry.pack.bundles.findIndex(b=>b.id===id);if(index<0)return null;
  if(!entry.anchors.has(id))entry.anchors.set(id,bundleAnchor(entry.pack,index));
  return entry.anchors.get(id);
}
function setPressed(selector,value,attribute){for(const button of document.querySelectorAll(selector))button.setAttribute('aria-pressed',String(button.dataset[attribute]===value));}

async function showHemisphere(hemi,{first=false,centre=null,source='control',onLoaded=null}={}){
  const entry=await loadLayer(hemi);
  if(tornDown())return;
  onLoaded?.();
  const previous=layer();
  if(previous&&previous!==entry){
    for(const object of previous.objects)stage.scene.remove(object);
    for(const row of rowsByHemi.get(lab.hemi)?.values()??[])row.details.open=false;
  }
  const mirrored=lab.centre&&lab.hemi!==hemi?[-lab.centre[0],lab.centre[1],lab.centre[2]]:lab.centre;
  if(lab.hemi!==hemi)for(const id of CORRIDOR_IDS)if(lab.entries[id]){const [x,y,z]=lab.entries[id];lab.entries[id]=[-x,y,z];}
  for(const id of CORRIDOR_IDS)lab.corridors[id]=null;
  lab.hemi=hemi;
  applyTestLensTexture(entry,hemi,lab.lens,lab.customTasks);
  for(const object of entry.objects)if(!object.parent)stage.scene.add(object);
  scene.setHemisphere(hemi);
  $('stageLabel').textContent=`${HEMI_NAME[hemi][0].toUpperCase()}${HEMI_NAME[hemi].slice(1)} hemisphere · Grid 10 mm`;
  setPressed('[data-hemi]',hemi,'hemi');
  setRanges(entry);
  list.replaceChildren();focusIndex=-1;openIndex=-1;setFocus();
  lab.centre=null;
  const start=centre||(first&&initial.centre)||mirrored||anchorFor(entry,`AF_${hemi}`);
  setCentre(start,{source:centre?source:(first&&!initial.centre?'anchor':'control')});
  if(first&&!centre&&!initial.centre)$('anchor').value=`AF_${hemi}`;
  if(!first){scene.flyTo({view:hemi==='L'?'left':'right',tweenMs:350});setPressed('[data-view]','lateral','view');}
  settle();
}
// A switch is refused while one is in flight; success or failure ends it.
async function switchHemisphere(hemi,opts={}){
  if(!sendLoad('switch'))return false;
  try{await showHemisphere(hemi,opts);sendLoad('loaded');return true;}catch(error){sendLoad('error',error);return false;}
}

function renderBatteryChips(){
  const asleep=$('batteryAsleep'),awake=$('batteryAwake');
  if(!asleep||!awake)return;
  const makeChip=t=>{
    const btn=el('button',{type:'button',className:'lab-battery-chip',textContent:t.shortLabel});
    btn.dataset.batteryTask=t.id;
    btn.setAttribute('aria-pressed','false');
    btn.addEventListener('click',()=>toggleBatteryTask(t.id));
    return btn;
  };
  asleep.replaceChildren(...BATTERY_TASKS.filter(t=>t.group==='asleep').map(makeChip));
  awake.replaceChildren(...BATTERY_TASKS.filter(t=>t.group==='awake').map(makeChip));
}

function captureStagePng(){
  return new Promise(resolve=>{
    if(!stage?.canvas){resolve('');return;}
    stage.requestDraw();
    requestAnimationFrame(()=>{
      try{
        const url=stage.canvas.toDataURL('image/png');
        resolve(url&&url.startsWith('data:image/png')&&url.length>200?url:'');
      }catch{
        resolve('');
      }
    });
  });
}

function bindControls(){
  renderBatteryChips();
  syncBatteryUI();
  $('clearBattery')?.addEventListener('click',clearBattery);
  const toggleBtn=$('toggleLabLabels');
  if(toggleBtn&&tractLabels){
    toggleBtn.addEventListener('click',()=>{
      const next=!tractLabels.enabled;
      tractLabels.setEnabled(next);
      toggleBtn.setAttribute('aria-pressed',String(next));
      if(next)updateTractLabels();
    });
  }
  const sheetDialog=$('labTestingSheet');
  if(sheetDialog){
    bindTestingSheetDialog(sheetDialog,{getShareUrl:()=>{writeURL();return location.href;}});
    $('openTestingSheet')?.addEventListener('click',async()=>{
      if(!lab.centre||sheetDialog.open)return;
      const evalLens=lab.evalLens??evaluateTestLens(lab.rows,lab.hemi,lab.lens);
      const snapshotUrl=await captureStagePng();
      if(sheetDialog.open)return;
      const preset=lab.preset?presetOf(lab.preset):null;
      const coords=`MNI ${fmt(lab.centre[0])}, ${fmt(lab.centre[1])}, ${fmt(lab.centre[2])} mm, r=${lab.radius} mm`;
      const sheet=buildTestingSheetData({
        title:preset?preset.label:'Custom Lesion position',
        subtitle:`${evalLens.lens.label} (${coords})`,
        hemi:lab.hemi,
        protocols:evalLens.protocols,
        blindSpotIds:evalLens.blindSpotProtocols.map(p=>p.id),
        interrogatedIds:evalLens.interrogatedProtocols.map(p=>p.id),
        unmatchedCutIds:evalLens.unmatchedCutIds,
        note:evalLens.active
          ?'Dimmed pathways are interrogated by the selected battery; bright pathways are blind spots, untestable, or uncurated.'
          :'All cut pathways shown without battery filtering.',
      });
      renderTestingSheet(sheetDialog,sheet,{
        snapshotUrl,
        thirdColTitle:evalLens.active?'Blind spots & Corridor only':'False-reassurance trap & Corridor only',
        formatBundle:id=>bundleLabel(id).replace(/ · (left|right)$/,''),
      });
      sheetDialog.showModal();
    });
  }
  for(const button of document.querySelectorAll('[data-hemi]'))button.addEventListener('click',()=>{
    if(button.dataset.hemi!==lab.hemi){lab.preset=null;syncPresetUI();switchHemisphere(button.dataset.hemi);}
  });
  for(const button of document.querySelectorAll('[data-preset]'))button.addEventListener('click',()=>{
    applyPreset(button.dataset.preset);
  });
  for(const button of document.querySelectorAll('[data-lens]'))button.addEventListener('click',()=>{
    setLens(button.dataset.lens);
  });
  for(const button of document.querySelectorAll('[data-view]'))button.addEventListener('click',()=>{
    const view=button.dataset.view;
    scene.flyTo({view:view==='lateral'?(lab.hemi==='L'?'left':'right'):view,tweenMs:350});
  });
  const radius=$('radius'),margin=$('margin'),marginOn=$('marginOn');
  radius.addEventListener('input',()=>{lab.radius=Number(radius.value);$('radiusValue').textContent=`${lab.radius} mm`;if(lab.preset){lab.preset=null;syncPresetUI();}applyGeometry();});
  marginOn.addEventListener('change',()=>{lab.marginOn=marginOn.checked;margin.disabled=!lab.marginOn;applyGeometry();settle();});
  margin.addEventListener('input',()=>{lab.margin=Number(margin.value);$('marginValue').textContent=`${lab.margin} mm`;applyGeometry();});
  for(const input of [radius,margin])input.addEventListener('change',settle);
  for(const [axis,id] of [[0,'posX'],[1,'posY'],[2,'posZ']]){
    const input=$(id);
    input.addEventListener('input',()=>{const next=[...lab.centre];next[axis]=Number(input.value);setCentre(next);});
    input.addEventListener('change',settle);
  }
  const width=$('corridorWidth');
  width.addEventListener('input',()=>{lab.corridorMm=Number(width.value);$('corridorWidthValue').textContent=`${lab.corridorMm} mm`;applyGeometry();});
  width.addEventListener('change',settle);
  for(const button of document.querySelectorAll('[data-entry]'))button.addEventListener('click',()=>setPlacing(lab.placing===button.dataset.entry?null:button.dataset.entry));
  // escapeAction (lesion_model.js) owns the priority; one step per press.
  addEventListener('keydown',event=>{
    if(event.key!=='Escape'||$('labTestingSheet')?.open)return;
    switch(escapeAction({dragging:!!drag,placing:lab.placing,drawerOpen:!drawer.inert})){
      case 'cancel-placing':setPlacing(null);break;
      case 'close-drawer':closeDrawer();break;
    }
  });
  $('compareCorridors').addEventListener('click',()=>{openDrawer();$('corridorCompare').scrollIntoView({block:'start'});});
  $('anchor').addEventListener('change',()=>{
    const value=$('anchor').value,entry=layer();if(!value||!entry)return;
    const point=anchorFor(entry,value);if(point){setCentre(point,{source:'anchor'});settle();}
  });
}

// ---- Evidence drawer, frame insets and the phone sheet -----------------------------------------
// setFrameInsets (atlas_scene.js) reframes the camera around whatever chrome currently overlaps the
// stage; every element that can move or resize that chrome re-measures it here (contract 5.1/8).

function updateInsets(){
  if(!scene)return;
  const stageRect=stageEl.getBoundingClientRect();
  let insets;
  if(SHEET_LAYOUT.matches){
    const chipsRect=chipsEl.getBoundingClientRect(),dockRect=dock.getBoundingClientRect(),scopeRect=scopeEl.getBoundingClientRect();
    insets={top:chipsRect.bottom-stageRect.top+8,left:8,right:8,
      bottom:stageRect.bottom-Math.min(dockRect.top,scopeRect.top)+8};
  }else{
    // Frame the free middle column: left clears whichever of the title/story column runs wider,
    // bottom clears the label row (stageLabel/scope, whichever sits higher), right clears the
    // controls rail unless the drawer has slid over it (contract 5.1/8, reviewer correction 2).
    const titleRect=hudTitle.getBoundingClientRect(),storyRect=storyEl.getBoundingClientRect(),
      controlsRect=controls.getBoundingClientRect(),labelRect=stageLabelEl.getBoundingClientRect(),scopeRect=scopeEl.getBoundingClientRect();
    insets={top:32,left:Math.max(titleRect.right,storyRect.right)-stageRect.left+8,
      bottom:stageRect.bottom-Math.min(labelRect.top,scopeRect.top)+8,
      right:drawer.inert?stageRect.right-controlsRect.left+8:drawer.getBoundingClientRect().width};
  }
  const next={top:Math.max(0,Math.round(insets.top)),left:Math.max(0,Math.round(insets.left)),
    right:Math.max(0,Math.round(insets.right)),bottom:Math.max(0,Math.round(insets.bottom))};
  if(lastInsets&&['top','left','right','bottom'].every(side=>Math.max(0,Math.round(lastInsets[side]))===next[side])){updateTractLabels();return;}
  lastInsets=insets;
  // The midline note centres itself on the frame's top edge (lesion-lab.css .lab-stage-note).
  for(const side of ['top','left','right','bottom'])stageEl.style.setProperty(`--lab-frame-${side}`,`${next[side]}px`);
  scene.setFrameInsets(insets);
  updateTractLabels();
}
function openDrawer(){
  if(!drawer.inert)return;
  drawerReturnFocus=document.activeElement;
  drawer.inert=false;
  $('openEvidence').setAttribute('aria-expanded','true');
  $('drawerTitle').focus();
  updateInsets();
}
function closeDrawer(){
  if(drawer.inert)return;
  drawer.inert=true;
  $('openEvidence').setAttribute('aria-expanded','false');
  (drawerReturnFocus&&document.body.contains(drawerReturnFocus)?drawerReturnFocus:$('openEvidence')).focus();
  drawerReturnFocus=null;
  updateInsets();
}
function setSheet(stateName){
  dock.dataset.sheet=stateName;
  sheetHandle.setAttribute('aria-expanded',String(stateName==='expanded'));
  updateInsets();
}
function bindDrawer(){
  $('openEvidence').addEventListener('click',openDrawer);
  $('closeEvidence').addEventListener('click',closeDrawer);
  sheetHandle.addEventListener('click',()=>setSheet(dock.dataset.sheet==='expanded'?'peek':'expanded'));
  setSheet('peek');
  // The drawer's slide and the sheet's peek/expand both move by `transform`, which never fires
  // ResizeObserver (border-box size is unchanged); reframe explicitly once each finishes moving.
  insetsObserver=new ResizeObserver(updateInsets);
  for(const target of [stageEl,hudTitle,consoleEl,dock,controls,storyEl,stageLabelEl,scopeEl])insetsObserver.observe(target);
  for(const target of [dock,drawer])target.addEventListener('transitionend',event=>{if(event.propertyName==='transform')updateInsets();});
  updateInsets();
}

// ---- Drag: capture-phase listeners on the mount run before OrbitControls and the scene's picking --

const dragTmp={};
function localPoint(event,rect=mount.getBoundingClientRect()){return {x:event.clientX-rect.left,y:event.clientY-rect.top};}
function onSphere(point,pointerType){
  if(!ringScreen)return false;
  const slack=pointerType==='touch'?22:12;
  return Math.hypot(point.x-ringScreen.x,point.y-ringScreen.y)<=ringScreen.r+slack;
}
function rayHit(point,target){
  const {Vector2}=THREE,t=dragTmp,{w,h}=rings.size;
  t.ndc??=new Vector2();t.ray??=new THREE.Raycaster();
  t.ndc.set(point.x/w*2-1,-(point.y/h)*2+1);t.ray.setFromCamera(t.ndc,stage.camera);
  return t.ray.ray.intersectPlane(t.plane,target);
}
// The only writer of [data-lesion]: pointerState (lesion_model.js) names the state, lesion-lab.css maps it to a cursor.
function syncPointer(){
  const state=pointerState({dragging:!!drag,placePending:!!place,hover,placing:!!lab.placing},flags());
  if(state==='idle')delete mount.dataset.lesion;else mount.dataset.lesion=state;
}
function bindDrag(){
  mount.addEventListener('pointerdown',event=>{
    if(drag){event.stopPropagation();event.preventDefault();return;}
    const {ready,loading}=flags();if(!ready||loading||event.button!==0)return;
    const rect=mount.getBoundingClientRect(),point=localPoint(event,rect);
    // Placing an entry: a click (not a drag, which still rotates) on the cortex sets it on pointerup.
    if(lab.placing&&!onSphere(point,event.pointerType)){place={pointerId:event.pointerId,x:event.clientX,y:event.clientY,rect};syncPointer();return;}
    if(!onSphere(point,event.pointerType))return;
    event.stopPropagation();event.preventDefault();
    const {Vector3,Plane}=THREE,t=dragTmp;
    t.normal??=new Vector3();t.hit??=new Vector3();t.offset??=new Vector3();t.plane??=new Plane();
    stage.camera.getWorldDirection(t.normal);
    t.plane.setFromNormalAndCoplanarPoint(t.normal,new Vector3().fromArray(lab.centre));
    if(!rayHit(point,t.hit))return;
    t.offset.fromArray(lab.centre).sub(t.hit);
    drag={pointerId:event.pointerId,rect};
    // Holding the auto-frame camera fit for the drag's duration keeps the view still while this
    // panel's own live readouts (MNI coordinates, the story sentence) update and reflow; see the
    // matching note at atlas_scene.js's resize(). Only OUR sphere drag needs this; CameraControls'
    // own orbit drag already disables auto-frame via its own controlstart handler.
    // setInteracting resizes (and so clears) the drawing buffer: redraw now, or the canvas shows blank
    // until the first pointermove moves the sphere (the drag-start flicker).
    mount.setPointerCapture(event.pointerId);syncPointer();tractLabels?.setDragging(true);stage.setInteracting(true);stage.setFrameHold(true);stage.requestDraw();
  },true);
  mount.addEventListener('pointermove',event=>{
    if(drag){
      event.stopPropagation();
      if(event.pointerId!==drag.pointerId)return;
      event.preventDefault();
      const t=dragTmp;if(!rayHit(localPoint(event,drag.rect),t.hit))return;
      t.hit.add(t.offset);setCentre([t.hit.x,t.hit.y,t.hit.z],{source:'drag'});
      return;
    }
    // Without a button pressed, the atlas would hover-pick cortex parcels; the lab has none to show.
    if(event.buttons===0&&event.pointerType!=='touch'){
      event.stopPropagation();
      const next=flags().ready&&onSphere(localPoint(event),event.pointerType);
      if(next!==hover){hover=next;syncPointer();}
    }
  },true);
  mount.addEventListener('pointerup',event=>{
    if(!place||event.pointerId!==place.pointerId)return;
    const start=place;place=null;syncPointer();
    if(Math.hypot(event.clientX-start.x,event.clientY-start.y)>6||!lab.placing)return;
    const point=cortexHit(localPoint(event,start.rect));
    if(!point){$('corridorHint').textContent='That click missed the cortex. Click on the brain surface.';return;}
    event.stopPropagation();
    const id=lab.placing;setPlacing(null);setEntry(id,point);
  },true);
  mount.addEventListener('pointercancel',()=>{place=null;syncPointer();},true);
  const end=event=>{
    if(!drag||event.pointerId!==drag.pointerId)return;
    event.stopPropagation();drag=null;
    syncPointer();tractLabels?.setDragging(false);stage.setInteracting(false);stage.setFrameHold(false);stage.requestDraw();settle();
  };
  for(const type of ['pointerup','pointercancel','lostpointercapture'])mount.addEventListener(type,end,true);
  mount.addEventListener('pointerleave',()=>{if(!drag&&hover){hover=false;syncPointer();}});
}

// ---- Evidence notes and the test hook -----------------------------------------------------------

function fillNotes(){
  const [year,month,day]=EVIDENCE_SOURCES.pmidsResolved.split('-').map(Number);
  const checked=new Date(Date.UTC(year,month-1,day)).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  $('pmidNote').textContent=`${count(CLAIMS_WITH_PMID)} of ${count(CLAIMS.length)} statements cite a slide that lists a PMID; the others say so where they appear. `+
    `PMIDs are the ones listed on the cited slide. Each was checked to exist at NCBI on ${checked}; the papers were not re-read against each sentence.`;
  $('unplacedNote').textContent=`${plural(UNPLACED_CLAIMS,'statement')} about the sagittal stratum and the temporal stem ${UNPLACED_CLAIMS===1?'is':'are'} not placed, because the atlas has no single bundle for either.`;
  $('provenance').textContent=`Statements: ${EVIDENCE_SOURCES.graph}. Slides and PMIDs: ${EVIDENCE_SOURCES.deck}.`;
}

// Screen-space bounding box of the cortex shell (whichever meshes atlas_scene.js marks as the
// cortex render role), found by unioning their world-space boxes and projecting all 8 corners
// through the live camera; same NDC-to-viewport mapping the sphere silhouette (silhouette(), above)
// already uses. Test-only: the layout gate (tests/perf/lesion_lab.mjs) checks the brain still fills
// the frame and never spills under the phone sheet peek.
function computeBrainRect(){
  if(!stage||!THREE)return null;
  // A hemisphere is hidden by clearing its GROUP's `visible` (atlas_scene.js setHemisphere), never
  // the shell mesh's own flag, so node.visible alone reads true for a hidden hemisphere's shell too;
  // walk the ancestor chain (matches computeViewTarget's own frameGeometry.filter on host.group.visible).
  const effectivelyVisible=node=>{for(let o=node;o;o=o.parent)if(!o.visible)return false;return true;};
  const rect=mount.getBoundingClientRect();
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity,found=false;
  const world=new THREE.Vector3();
  stage.scene.traverse(node=>{
    if(node.material?.userData?.renderRole!=='atlas-cortex'||!effectivelyVisible(node)||!node.geometry)return;
    // Project every vertex (world space), not a world-axis-aligned box's 8 corners: computeViewTarget
    // itself fits the camera to the mesh's actual points, and under an oblique view the camera's
    // right/up basis is not aligned with world X/Y/Z, so an AABB's corners are phantom points off the
    // brain surface that overstate the true screen silhouette. Mirror the production fit exactly.
    node.updateWorldMatrix(true,false);
    const pos=node.geometry.attributes.position;
    for(let i=0;i<pos.count;i++){
      world.fromBufferAttribute(pos,i).applyMatrix4(node.matrixWorld).project(stage.camera);
      const x=rect.left+(world.x+1)/2*rect.width,y=rect.top+(1-world.y)/2*rect.height;
      if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y;
      found=true;
    }
  });
  if(!found)return null;
  return {left:minX,top:minY,right:maxX,bottom:maxY,width:maxX-minX,height:maxY-minY};
}

if(testMode)Object.defineProperty(window,'__lesionLabTest',{get:()=>{
  const rect=mount.getBoundingClientRect(),entry=layer(),sr=stageEl.getBoundingClientRect();
  return {...flags(),load:lab.load.status,hemi:lab.hemi,centre:lab.centre&&[...lab.centre],radius:lab.radius,
    marginOn:lab.marginOn,margin:lab.margin,rows:lab.rows.filter(r=>r.cut||r.margin).map(r=>({...r})),named:lab.named.map(n=>n.object),
    sphere:ringScreen?{x:rect.left+ringScreen.x,y:rect.top+ringScreen.y,r:ringScreen.r}:null,count:entry?.pack.count??0,
    extent:entry?entry.pack.extent.map(v=>[...v]):null,classifyMs:lab.classifyMs,classifyMax:lab.classifyMax,dragging:!!drag,
    pointer:mount.dataset.lesion||'idle',focus:lastFocus,focusIndex:entry?entry.shared.uFocus.value:-1,
    scene:scene?(({frames,view,hemisphere,camera,render})=>({frames,view,hemisphere,camera,pipeline:render.pipeline}))(scene.state):null,
    story:lastStory,insets:lastInsets,sheet:SHEET_LAYOUT.matches?(dock.dataset.sheet||'peek'):null,drawer:!drawer.inert,
    frame:lastInsets?{left:sr.left+lastInsets.left,top:sr.top+lastInsets.top,right:sr.right-lastInsets.right,bottom:sr.bottom-lastInsets.bottom}:null,
    brainRect:computeBrainRect(),corridorMm:lab.corridorMm,placing:lab.placing,entries:{A:lab.entries.A&&[...lab.entries.A],B:lab.entries.B&&[...lab.entries.B]},
    corridors:Object.fromEntries(CORRIDOR_IDS.map(id=>{const r=lab.corridorResults?.[id];
      return [id,r?.rows?{lengthMm:r.lengthMm,bundles:r.cut.length,lines:r.lines,cut:r.cut.map(({id:b,cut,crossed,total})=>({id:b,cut,crossed,total}))}:null];})),
    lens:lab.lens,customTasks:[...lab.customTasks],preset:lab.preset,labelCount:tractLabels?.count??0,
    blindSpotProtocols:(lab.evalLens?.blindSpotProtocols??[]).map(p=>p.id),
    interrogatedProtocols:(lab.evalLens?.interrogatedProtocols??[]).map(p=>p.id),
    hudTestingText:lab.hudTestingText};
}});
if(testMode)window.__lesionLabResetStats=()=>{lab.classifyMax=0;};
// Test-only: place an entry by screen point (as a click would) or by MNI point.
if(testMode)window.__lesionLabEntry=(id,{x,y,point}={})=>{
  const at=point??cortexHit(localPoint({clientX:x,clientY:y}));
  if(at)setEntry(id,at);return at;
};

addEventListener('pagehide',event=>{
  if(event.persisted)return;
  clearTimeout(labelRestTimer);cancelAnimationFrame(labelFrame);labelFrame=0;
  sendLoad('leave');rings?.observer.disconnect();insetsObserver?.disconnect();
  for(const entry of layers.values())disposeLayer(entry);layers.clear();
  scene?.dispose();scene=null;stage=null;
});

// ---- Start --------------------------------------------------------------------------------------

const startParams=new URLSearchParams(location.search);
const candidatePreset=initial.preset&&!initial.centre?presetOf(initial.preset):null;
const initialPreset=candidatePreset&&(!startParams.has('hemi')||candidatePreset.hemi===initial.hemi)?candidatePreset:null;
if(initialPreset){
  if(!startParams.has('hemi'))lab.hemi=initialPreset.hemi;
  if(!startParams.has('r'))lab.radius=initialPreset.radius;
  if(!startParams.has('lens')&&!initial.tasks.length)lab.lens=initialPreset.defaultLens;
}else{
  lab.preset=null;
}
fillNotes();
syncLensUI();syncPresetUI();
$('radius').value=String(lab.radius);$('radiusValue').textContent=`${lab.radius} mm`;
$('corridorWidth').value=String(lab.corridorMm);$('corridorWidthValue').textContent=`${lab.corridorMm} mm`;
$('marginOn').checked=lab.marginOn;$('margin').disabled=!lab.marginOn;$('margin').value=String(lab.margin);$('marginValue').textContent=`${lab.margin} mm`;
(async()=>{
  const slow=setTimeout(()=>sendLoad('slow',new Error('Atlas load exceeded 30 s')),SLOW_MS);
  try{
    const [sceneModule,three,data]=await Promise.all([import('./atlas_scene.js'),import('three'),import('./atlas_data.js')]);
    THREE=three;decodeAtlasBundle=data.decodeAtlasBundle;
    const created=await sceneModule.createAtlasScene(mount,{
      hover:false,
      onInteraction(){
        tractLabels?.setDragging(true);
        clearTimeout(labelRestTimer);
        labelRestTimer=setTimeout(()=>{
          if(!drag&&!stage?.controls?.currentAction){tractLabels?.setDragging(false);updateTractLabels();}
        },250);
      },
      // Before the lab is ready its own loading messages lead, and the scene's "Atlas ready" is not the lab's.
      onStatus(message,detail){
        if(flags().ready)showStatus(detail?.ready?'':message);
        else if(!detail?.ready&&lab.load.status==='booting')showStatus(message);
      },
      onView({view}){
        lab.view=view==='left'||view==='right'?'lateral':view;
        setPressed('[data-view]',lab.view,'view');$('viewStatus').textContent=VIEW_NAMES[lab.view]||VIEW_NAMES.free;
      }});
    if(tornDown()){created.dispose();return;}
    scene=created;stage=scene.stage;
    if(!stage)throw Error('This atlas build does not expose the lab stage');
    tractLabels=createTractLabelOverlay(stageEl,{
      onHover:(index,leavingIndex=-1)=>{
        if(index>=0)focusIndex=index;
        else if(focusIndex===leavingIndex)focusIndex=-1;
        setFocus();
      },
      onClick:bundleId=>openEvidenceFor(bundleId),
    });
    scene.onCameraRest(()=>{clearTimeout(labelRestTimer);tractLabels?.setDragging(false);updateTractLabels();});
    scene.setProfile('presenter');scene.setPlaying(false);scene.setDeep(false);scene.setSurface(.14);scene.setHemisphere(lab.hemi);
    scene.flyTo({view:'oblique',tweenMs:0});
    createSphere();
    await showHemisphere(lab.hemi,{first:true,centre:initialPreset?[...initialPreset.centre]:null,source:initialPreset?'preset':'control'});
    if(tornDown())return;
    bindControls();bindDrag();bindDrawer();
    updateTractLabels();
    sendLoad('loaded');
    stage.requestDraw();
  }catch(error){sendLoad('error',error);}
  finally{clearTimeout(slow);}
})();
