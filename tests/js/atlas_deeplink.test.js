import test from 'node:test';
import assert from 'node:assert/strict';
import {tractsToSearchValue,tractsFromSearch,cameraToSearchValue,cameraFromSearch,viewToSearchValue,viewFromSearch,bootCinematicFromSearch,LIT_DEFAULT_BLOCKERS} from '../../viewer/atlas_deeplink.js';
import {surfaceToSearchValue,surfaceFromSearch,sliceToSearchValue,sliceFromSearch} from '../../viewer/atlas_deeplink.js';
const known=['CST_L','CST_R','AF_L','OR_L','UF_R'];
test('tracts: empty selection writes nothing, picks keep order',()=>{
  assert.equal(tractsToSearchValue([]),null);assert.equal(tractsToSearchValue(undefined),null);
  assert.equal(tractsToSearchValue(['AF_L','CST_R']),'AF_L,CST_R');
});
test('tracts: round trip keeps pick order',()=>{
  assert.deepEqual(tractsFromSearch(tractsToSearchValue(['UF_R','CST_L','AF_L']),known,6),['UF_R','CST_L','AF_L']);
});
test('tracts: unknown ids, duplicates and garbage are dropped; cap applies',()=>{
  assert.deepEqual(tractsFromSearch('NOPE,,CST_L,CST_L,XX,AF_L',known,6),['CST_L','AF_L']);
  assert.deepEqual(tractsFromSearch('CST_L,CST_R,AF_L,OR_L',known,2),['CST_L','CST_R']);
  for(const g of ['',',,,','NOPE,,',null,undefined,42])assert.deepEqual(tractsFromSearch(g,known,6),[]);
});
test('camera: rounds position/target to 0.1 and up to 0.001',()=>{
  assert.equal(cameraToSearchValue({camera:[12.34,-56.78,300.04],target:[0.06,1,2],up:[0.00049,0.9996,0]}),'12.3,-56.8,300,0.1,1,2,0,1,0');
});
test('camera: negative zero is stripped',()=>{
  const v=cameraToSearchValue({camera:[-0.04,-0.001,5],target:[0,0,0],up:[-0.0002,1,-0]});
  assert.ok(!/-0(,|$)/.test(v),v);assert.equal(v,'0,0,5,0,0,0,0,1,0');
});
test('camera: round trip is stable',()=>{
  const c={camera:[120.5,-80.2,210.9],target:[0,-17.3,12],up:[0,0,1]},v=cameraToSearchValue(c);
  assert.deepEqual(cameraFromSearch(v),c);assert.equal(cameraToSearchValue(cameraFromSearch(v)),v);
});
test('camera: garbage and degenerate values are null',()=>{
  for(const g of [null,undefined,'','1,2,x','1,2,3,4,5,6,7,8','1,2,3,4,5,6,7,8,9,10','1,2,3,4,5,6,7,8,Infinity','1,2,3,4,5,6,,0,1',
    '1,2,3,4,5,6,0,0,0','5,5,5,5,5,5,0,0,1'])assert.equal(cameraFromSearch(g),null,String(g));
  assert.equal(cameraToSearchValue({camera:[NaN,0,0],target:[0,0,0],up:[0,0,1]}),null);assert.equal(cameraToSearchValue(null),null);
});
test('view: Cinematic view and the Layers opt-out are both written, and both round-trip',()=>{
  assert.equal(viewToSearchValue(true),'cinematic');
  assert.equal(viewToSearchValue(false),'layers','leaving Cinematic view must write view=layers, or a reload would light it again');
  assert.equal(viewFromSearch(viewToSearchValue(true)),true);
  assert.equal(viewFromSearch(viewToSearchValue(false)),false);
});
test('view: an absent value means Cinematic view; view=layers and any other value do not',()=>{
  for(const g of [null,undefined,'cinematic'])assert.equal(viewFromSearch(g),true,String(g));
  for(const g of ['layers','','Cinematic','Layers','cinematic ','slice','peel',42])assert.equal(viewFromSearch(g),false,String(g));
});
test('boot: a plain atlas link opens lit; view=layers opts out; an explicit view wins over scene params',()=>{
  const lit=search=>bootCinematicFromSearch(new URLSearchParams(search));
  assert.equal(lit(''),true,'plain /atlas');
  assert.equal(lit('?profile=teaching&hemi=both'),true,'the keys the atlas writes itself do not opt out');
  assert.equal(lit('?tracts=AF_L'),false,'an old shared link with a tract set stays layered, as on main');
  assert.equal(lit('?cam=-414,81,118,-8,-14,12,0,0,1'),false,'an old shared camera link stays layered');
  assert.equal(lit('?profile=teaching&hemi=both&cam=-414,81,118,-8,-14,12,0,0,1&tracts=AF_L'),false,'an old Copy link URL has no view and stays layered');
  assert.equal(lit('?tracts=AF_L&view=cinematic'),true,'tract pages and search results link with an explicit view=cinematic and stay lit');
  assert.equal(lit('?view=layers'),false);
  assert.equal(lit('?view=cinematic'),true);
  assert.equal(lit('?view=peel'),false,'an unknown value is not the default look');
  assert.equal(lit('?view=cinematic&slice=axial,10,1'),true,'an explicit view=cinematic keeps winning over a slice, as before');
  assert.equal(lit('?view=layers&tracts=AF_L'),false);
});
test('boot: links that describe a layered scene stay layered when view is absent',()=>{
  assert.deepEqual([...LIT_DEFAULT_BLOCKERS].sort(),['area','art','cam','deep','dissect','net','slice','surface','tracts']);
  const lit=search=>bootCinematicFromSearch(new URLSearchParams(search));
  for(const key of LIT_DEFAULT_BLOCKERS)assert.equal(lit(`?${key}=1`),false,`${key}= keeps the layered scene`);
  assert.equal(lit('?hemi=L'),false);assert.equal(lit('?hemi=R'),false);assert.equal(lit('?hemi=both'),true);
});
test('view: a full Cinematic link round-trips with tracts and cam',()=>{
  const c={camera:[-414,81,118],target:[-8,-14,12],up:[0,0,1]},p=new URLSearchParams();
  p.set('tracts',tractsToSearchValue(['CC','AF_L']));p.set('cam',cameraToSearchValue(c));p.set('view',viewToSearchValue(true));
  const q=new URLSearchParams(p.toString());
  assert.equal(viewFromSearch(q.get('view')),true);
  assert.deepEqual(tractsFromSearch(q.get('tracts'),['CC','AF_L'],12),['CC','AF_L']);
  assert.deepEqual(cameraFromSearch(q.get('cam')),c);
  q.set('view','unknown');assert.equal(viewFromSearch(q.get('view')),false,'an unknown view is not Cinematic view');
});

test('surface writes a clamped integer and omits the slider default',()=>{
  for(const [level,encoded] of [[-2,'8'],[8,'8'],[24.6,'25'],[95,'95'],[100,'95'],[60,null],[59.8,null],
    [Infinity,null],[NaN,null],[undefined,null],[null,null]])assert.equal(surfaceToSearchValue(level),encoded);
});

test('surface reads only valid levels in the slider range',()=>{
  for(const [input,level] of [['8',8],['95',95],['60',60],['31.6',32],[32,32]])assert.equal(surfaceFromSearch(input),level);
  for(const input of [null,undefined,'',' ','7.9','95.1','0x40','42x','NaN',Infinity,true,[]]){
    assert.equal(surfaceFromSearch(input),null,String(input));
  }
});

const coronal={open:true,axis:'coronal',value:-18,keep:-1,clip:true,template:true};
test('slice preserves all open-panel flags and supports the three-field shorthand',()=>{
  assert.equal(sliceToSearchValue(coronal),'coronal,-18,-1,1,1');
  assert.deepEqual(sliceFromSearch('coronal,-18,-1'),coronal);
  for(const clip of [false,true])for(const template of [false,true]){
    const state={...coronal,keep:1,clip,template};
    assert.deepEqual(sliceFromSearch(sliceToSearchValue(state)),state);
  }
  for(const state of [null,undefined,{}, {...coronal,open:false}])assert.equal(sliceToSearchValue(state),null);
});

test('slice rounds coordinates and clamps both ends of every MNI axis',()=>{
  for(const [axis,min,max] of [['axial',-74,86],['coronal',-112,78],['sagittal',-76,76]]){
    for(const [value,mm] of [[-500,min],[500,max],[-18.6,-19],[18.6,19],[-0.1,0]]){
      assert.equal(sliceToSearchValue({...coronal,axis,value}),`${axis},${mm},-1,1,1`);
      const parsed=sliceFromSearch(`${axis},${value},-1,1,1`);
      assert.equal(parsed.value,mm);
    }
  }
});

test('slice rejects invalid axes, coordinates, flags and incomplete tuples',()=>{
  for(const input of [null,undefined,[],true,'','toString,0,1','Axial,0,1',' axial,0,1','axial,,1',
    'axial, ,1','axial,Infinity,1','axial,0xff,1','axial,0,0','axial,0,+1','axial,0,1,1',
    'axial,0,1,2,0','axial,0,1,1,true','axial,0,1,,1','axial,0,1,1,1,0']){
    assert.equal(sliceFromSearch(input),null,String(input));
  }
  for(const invalid of [{axis:'toString'},{value:NaN},{keep:0},{clip:2},{template:'false'}]){
    assert.equal(sliceToSearchValue({...coronal,...invalid}),null);
  }
});

test('surface, slice and camera survive one URL round trip',()=>{
  const c={camera:[120.5,-80.2,210.9],target:[0,-17.3,12],up:[0,0,1]};
  const p=new URLSearchParams({surface:surfaceToSearchValue(35),slice:sliceToSearchValue(coronal),cam:cameraToSearchValue(c)});
  const q=new URLSearchParams(p.toString());
  assert.equal(surfaceFromSearch(q.get('surface')),35);
  assert.deepEqual(sliceFromSearch(q.get('slice')),coronal);
  assert.deepEqual(cameraFromSearch(q.get('cam')),c);
});
