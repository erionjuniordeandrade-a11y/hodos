import test from 'node:test';
import assert from 'node:assert/strict';
import {CORTEX_MODES,GLASS_RANGE,BOOT_GLASS,BOOT_PEEL,INITIAL_CORTEX,cortexTransition,cortexLook,cortexSummary} from '../../viewer/atlas_cinematic.js';
import {cortexToSearch,cortexFromSearch,bootCinematicFromSearch,LIT_DEFAULT_BLOCKERS} from '../../viewer/atlas_deeplink.js';

const send=(state,...events)=>events.reduce(cortexTransition,state);
test('cortex: three modes, opening on Peel 85 with a Glass default near 22 percent',()=>{
  assert.deepEqual([...CORTEX_MODES],['peel','glass','solid']);
  assert.deepEqual({...INITIAL_CORTEX},{mode:'peel',peel:BOOT_PEEL,glass:BOOT_GLASS,open:false});
  assert.equal(BOOT_PEEL,85);assert(BOOT_GLASS>=20&&BOOT_GLASS<=25);
});
test('cortex: every mode and event pair, as a table',()=>{
  const at=(mode,over={})=>({...INITIAL_CORTEX,mode,...over});
  const table=[
    // [state, event, expected]
    [at('peel'),{type:'mode',mode:'glass'},at('glass')],
    [at('peel'),{type:'mode',mode:'solid'},at('solid')],
    [at('glass'),{type:'mode',mode:'peel'},at('peel')],
    [at('solid'),{type:'mode',mode:'glass'},at('glass')],
    [at('peel'),{type:'level',value:40},at('peel',{peel:40})],
    [at('glass'),{type:'level',value:30},at('glass',{glass:30})],
    [at('solid'),{type:'level',value:30},at('solid')],
    [at('peel'),{type:'toggle'},at('peel',{open:true})],
    [at('peel',{open:true}),{type:'toggle'},at('peel')],
  ];
  for(const [state,event,expected] of table)assert.deepEqual(cortexTransition(state,event),expected,`${state.mode} + ${JSON.stringify(event)}`);
});
test('cortex: a level belongs to its mode and survives a trip through another mode',()=>{
  const s=send(INITIAL_CORTEX,{type:'level',value:30},{type:'mode',mode:'glass'},{type:'level',value:40},{type:'mode',mode:'solid'},{type:'mode',mode:'peel'});
  assert.equal(s.peel,30);assert.equal(s.glass,40);assert.equal(s.mode,'peel');
});
test('cortex: levels clamp to their range and bad values leave the state alone',()=>{
  assert.equal(send(INITIAL_CORTEX,{type:'level',value:-9}).peel,0);
  assert.equal(send(INITIAL_CORTEX,{type:'level',value:140}).peel,100);
  const glass=send(INITIAL_CORTEX,{type:'mode',mode:'glass'});
  assert.equal(send(glass,{type:'level',value:0}).glass,GLASS_RANGE.min);
  assert.equal(send(glass,{type:'level',value:99}).glass,GLASS_RANGE.max);
  assert.equal(send(glass,{type:'level',value:'33.4'}).glass,33);
  for(const bad of [NaN,undefined,'abc']){assert.equal(cortexTransition(glass,{type:'level',value:bad}),glass);}
  assert.equal(cortexTransition(glass,{type:'mode',mode:'nope'}),glass);
  assert.equal(cortexTransition(glass,{type:'mode',mode:'glass'}),glass,'the same mode returns the same state');
  assert.equal(cortexTransition(glass,{type:'nope'}),glass);assert.equal(cortexTransition(glass,undefined),glass);
});
test('cortex: a load event takes the link mode and Glass opacity and keeps the Peel percent and the disclosure',()=>{
  const open=send(INITIAL_CORTEX,{type:'toggle'},{type:'level',value:40});
  const loaded=cortexTransition(open,{type:'load',state:{mode:'glass',glass:31}});
  assert.deepEqual({...loaded},{mode:'glass',peel:40,glass:31,open:true});
  assert.deepEqual({...cortexTransition(loaded,{type:'load',state:{mode:'nope',glass:900}})},{mode:'glass',peel:40,glass:70,open:true},'bad values never leave the closed set');
  assert.equal(cortexTransition(loaded,{type:'load'}),loaded);
});
test('cortex look: what the scene draws and what the slider means in each mode',()=>{
  const peel=cortexLook(INITIAL_CORTEX),glass=cortexLook({...INITIAL_CORTEX,mode:'glass',glass:22}),solid=cortexLook({...INITIAL_CORTEX,mode:'solid'});
  assert.deepEqual([peel.peel,peel.ghost,peel.slider.label,peel.slider.enabled,peel.slider.value],[85,0,'Peel',true,85]);
  assert.deepEqual([glass.peel,glass.ghost,glass.slider.label,glass.slider.enabled,glass.slider.value,glass.slider.text],[100,.22,'Opacity',true,22,'22%']);
  assert.deepEqual([solid.peel,solid.ghost,solid.slider.enabled],[0,0,false],'Solid draws the whole cortex and has no slider');
  assert.equal(cortexSummary(INITIAL_CORTEX),'Peel 85%');
  assert.equal(cortexSummary({...INITIAL_CORTEX,mode:'glass'}),'Glass 22%');
  assert.equal(cortexSummary({...INITIAL_CORTEX,mode:'solid'}),'Solid');
});
test('cortex URL: Peel is the default and writes nothing; Glass and Solid write their keys',()=>{
  assert.deepEqual(cortexToSearch(INITIAL_CORTEX),{cortex:null,opacity:null});
  assert.deepEqual(cortexToSearch({...INITIAL_CORTEX,peel:10}),{cortex:null,opacity:null},'the Peel percent is never written');
  assert.deepEqual(cortexToSearch({...INITIAL_CORTEX,mode:'glass',glass:22}),{cortex:'glass',opacity:'22'});
  assert.deepEqual(cortexToSearch({...INITIAL_CORTEX,mode:'solid'}),{cortex:'solid',opacity:null});
});
test('cortex URL: a state survives write then read, for every mode and a spread of opacities',()=>{
  const roundTrip=state=>{const keys=cortexToSearch(state),p=new URLSearchParams();for(const [k,v] of Object.entries(keys))if(v!==null)p.set(k,v);return cortexFromSearch(new URLSearchParams(p.toString()));};
  for(const mode of CORTEX_MODES)for(const glass of [GLASS_RANGE.min,10,22,50,GLASS_RANGE.max]){
    const back=roundTrip({...INITIAL_CORTEX,mode,glass});
    assert.equal(back.mode,mode);
    if(mode==='glass')assert.equal(back.glass,glass);
  }
});
test('cortex URL: garbage falls back to Peel, a bad opacity to the default, an extreme one to the nearest end',()=>{
  const read=q=>cortexFromSearch(new URLSearchParams(q));
  assert.equal(read('').mode,'peel');assert.equal(read('cortex=nope').mode,'peel');assert.equal(read('cortex=GLASS').mode,'peel');
  assert.equal(read('cortex=glass').glass,BOOT_GLASS);assert.equal(read('cortex=glass&opacity=abc').glass,BOOT_GLASS);assert.equal(read('cortex=glass&opacity=').glass,BOOT_GLASS);
  assert.equal(read('cortex=glass&opacity=1').glass,GLASS_RANGE.min);assert.equal(read('cortex=glass&opacity=900').glass,GLASS_RANGE.max);
  assert.equal(read('opacity=50').mode,'peel','an opacity without Glass is ignored');assert.equal(read('opacity=50').glass,BOOT_GLASS);
  assert.equal(read('cortex=solid&opacity=50').mode,'solid');
});
test('cortex URL: the keys neither block the lit default nor opt out of it',()=>{
  assert(!LIT_DEFAULT_BLOCKERS.includes('cortex')&&!LIT_DEFAULT_BLOCKERS.includes('opacity'));
  assert.equal(bootCinematicFromSearch(new URLSearchParams('cortex=glass&opacity=22')),true);
  assert.equal(bootCinematicFromSearch(new URLSearchParams('view=layers&cortex=glass')),false,'view=layers keeps the layered scene');
});
