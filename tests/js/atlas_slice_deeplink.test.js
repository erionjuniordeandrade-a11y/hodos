import test from 'node:test';
import assert from 'node:assert/strict';
import {mountSlicePanel} from '../../viewer/atlas_slice_panel.js';
import {sliceFromSearch,sliceToSearchValue} from '../../viewer/atlas_deeplink.js';

class Control extends EventTarget {
  attributes = new Map();
  setAttribute(name,value){this.attributes.set(name,value);}
  getContext(){return {};}
}

test('restored slice controls drive clipping and leave a supplied camera in place',async t=>{
  const globals={document:{createElement:()=>new Control()},ResizeObserver:class{
    observe(){}
    disconnect(){}
  },requestAnimationFrame:()=>1,cancelAnimationFrame:()=>{}};
  const saved=Object.fromEntries(Object.keys(globals).map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  let panel;
  t.after(()=>{
    panel?.dispose();
    for(const [k,descriptor] of Object.entries(saved)){
      if(descriptor)Object.defineProperty(globalThis,k,descriptor);else delete globalThis[k];
    }
  });
  Object.assign(globalThis,globals);

  const controls=new Map(),range='[data-slice-range]',clip='[data-slice-clip]',template='[data-slice-template]';
  const tab=Object.assign(new Control(),{dataset:{sliceAxis:'sagittal'}});
  const root={hidden:true,querySelector(selector){
    if(!controls.has(selector))controls.set(selector,new Control());
    return controls.get(selector);
  },querySelectorAll:()=>[tab]};
  const change=(selector,type='change')=>controls.get(selector).dispatchEvent(new Event(type));
  const cuts=[],views=[],updates=[];
  let loads=0,finishTemplate;
  const scene={setSlice:cut=>cuts.push(cut),flyTo:({view})=>views.push(view),onSceneChange:()=>()=>{},
    loadSliceTemplate:()=>{loads++;return new Promise(resolve=>{finishTemplate=resolve;});}};
  panel=mountSlicePanel(root,{scene,onChange:options=>updates.push(options.continuous)});

  panel.applyState(sliceFromSearch('coronal,-18,1,0,0'));
  assert.equal(root.hidden,false);
  assert.equal(sliceToSearchValue(panel.state()),'coronal,-18,1,0,0');
  assert.deepEqual(cuts.at(-1),{axis:'coronal',value:-18,keep:1,clip:false,crosshair:[0,-18,10]});
  assert.equal(controls.get(range).value,'-18');
  assert.deepEqual(views,[]);
  assert.equal(loads,0);

  tab.dispatchEvent(new Event('click'));
  assert.deepEqual(views,['left']);
  controls.get(range).value='21';
  change(range,'input');change(range);
  assert.deepEqual(updates.slice(-2),[true,false]);
  change('[data-slice-flip]','click');
  controls.get(clip).checked=true;change(clip);
  controls.get(template).checked=true;change(template);change(template);
  assert.equal(loads,1);
  assert.equal(panel.state().templateLoaded,false);
  assert.equal(sliceToSearchValue(panel.state()),'sagittal,21,-1,1,1');
  finishTemplate({});await Promise.resolve();
  assert.equal(panel.state().templateLoaded,true);

  panel.setOpen(false);
  assert.equal(root.hidden,true);
  assert.equal(cuts.at(-1),null);
  assert.equal(sliceToSearchValue(panel.state()),null);
});
