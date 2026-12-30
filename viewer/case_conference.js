import {previousChoice,CASES,CASE_VERSION} from './case_content.js';
import {createCaseStore,historyEntry} from './case_state.js';
import {ACTIVE_STATUSES,createCaseAudio} from './case_audio.js';
import {CASE_IMAGES,IMAGE_CAPTION} from './case_images.js';
import {CASE_LESIONS,LESION_NOTE} from './case_lesions.js';

const $=id=>document.getElementById(id),main=$('caseMain');
let storage;try{storage=localStorage;}catch{}
const store=createCaseStore(storage);
const STAGE_TITLES={Case:'Read the case',Interpret:'State your interpretation',Explore:'Explore the relationships',Reconsider:'Consider the new finding',Decide:'Make the call',Respond:'Prepare your response',Debrief:'Compare your reasoning'};
const lastStage=id=>store.stages(id).length-1;
let active=null,audio=null,audioURL=null,referenceTrigger=null;
// The history entry on screen (canonical hash, index history.state.at), and an entry whose navigation the learner cancelled.
let shown={hash:null,at:-1},refused=null;
const el=(tag,attrs={},text='')=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(text)n.textContent=text;return n;};
const p=(text,cls='')=>el('p',cls?{class:cls}:{},text);
const button=(text,fn,attrs={})=>{const n=el('button',{type:'button',...attrs},text);n.addEventListener('click',fn);return n;};
const list=items=>{const n=el('ul');for(const t of items)n.append(el('li',{},t));return n;};
function busy(){return ACTIVE_STATUSES.includes(audio?.state.status);}
function cleanupAudio(){audio?.dispose();audio=null;if(audioURL)URL.revokeObjectURL(audioURL);audioURL=null;}
function canMove(){if(!busy())return true;if(!confirm('Stop recording and continue? The current recording will be discarded.'))return false;cleanupAudio();if(active)initAudio();return true;}
function initAudio(){audio=createCaseAudio({onChange:s=>{if(active&&['ready','requesting'].includes(s.status))store.update(active.id,{spokenDone:s.status==='ready'});renderAudio();}});}
function openCase(id){const c=CASES.find(c=>c.id===id)||null;if(c?.id===active?.id)return;cleanupAudio();pendingChoice=null;active=c;if(active)initAudio();}
function show(at,push){
 const r=active&&store.get(active.id),hash=active?`#${active.id}/${r.reviewOnly?'review':r.stage}`:push?'':location.hash;
 shown={hash,at};history[push?'pushState':'replaceState']({at},'',`${location.pathname}${location.search}${hash}`);render(true);
}
function navigate(id='',stage=0,{review=false}={}){
 if(!canMove())return;
 openCase(id);if(active)store.move(active.id,review?'review':stage,{reach:true});
 refused=null;show(shown.at+1,true);
}
// popstate and its paired hashchange both land here and decide once. A cancelled navigation returns with
// history.go, so no entry is overwritten.
function route(){
 const {entry,kind}=historyEntry(shown,refused,location.hash,history.state);
 if(kind!=='refused')refused=null;if(kind!=='new')return;
 if(!canMove()){refused=entry;if(entry.at!==shown.at)history.go(shown.at-entry.at);else history.replaceState({at:entry.at},'',`${location.pathname}${location.search}${shown.hash}`);return;}
 const [id,part]=location.hash.slice(1).split('/');
 openCase(id);if(active)store.move(active.id,part);
 show(entry.at,false);
}
function sourceLink(c,id){const s=c.sources.find(s=>s.id===id);return s?el('a',{href:s.url,target:'_blank',rel:'noopener noreferrer',class:'source-link'},s.title):document.createTextNode('');}
function diagram(c){
 const f=el('figure'),ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 560 330');svg.setAttribute('role','img');svg.setAttribute('aria-label',c.diagram.description);
 function shape(tag,attrs){const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);svg.append(n);return n;}
 shape('path',{d:'M78 207 C45 167 81 98 133 78 C183 37 298 30 392 77 C468 112 502 192 462 237 C427 277 365 284 312 259 C273 286 215 268 185 249 C134 254 97 239 78 207 Z',fill:'#252e33',stroke:'#72858c','stroke-width':2});
 shape('ellipse',{cx:c.diagram.cx,cy:c.diagram.cy,rx:55,ry:38,fill:'#9be1f033',stroke:'#9be1f0','stroke-width':2,'stroke-dasharray':'5 5'});
 const t=shape('text',{x:30,y:312,fill:'#b6c0c5','font-size':15});t.textContent='Anterior';const t2=shape('text',{x:455,y:312,fill:'#b6c0c5','font-size':15});t2.textContent='Posterior';
 f.append(svg,el('figcaption',{},`Schematic fictional lesion. ${c.diagram.view}. Not to scale; no individual anatomy or safe margin is represented.`));return f;
}
function caseImage(c){
 const data=CASE_IMAGES[c.id],figure=el('figure',{class:'case-mri'});
 if(!data?.length){figure.append(p('No illustration is installed for this case. The written case and schematic remain available.'));return figure;}
 for(const image of data){
  const panel=el('div',{class:'case-mri-panel'}),img=el('img',{src:image.src,alt:image.alt,width:1254,height:1254,decoding:'async',loading:'lazy'});
  img.addEventListener('error',()=>{img.hidden=true;panel.prepend(p(`${image.sequence} illustration unavailable. The written case and schematic remain available.`));});
  panel.append(el('p',{class:'case-mri-label'},image.sequence),img,el('a',{href:image.src,target:'_blank',rel:'noopener'},`Open full-size ${image.sequence}`));figure.append(panel);
 }
 figure.append(el('figcaption',{},IMAGE_CAPTION));return figure;
}
function openReference(ref,trigger){
 if(!canMove())return;referenceTrigger=trigger;
 $('referenceTitle').textContent=ref.label;
 const frame=el('iframe',{title:`Reference atlas: ${ref.label}`,src:ref.case?`./atlas.html?caseReference=1&case=${encodeURIComponent(ref.case)}&profile=teaching`:`./atlas.html?caseReference=1&lesson=${encodeURIComponent(ref.lesson)}&step=${ref.step}&phase=orient&profile=teaching`,allow:'microphone \'none\'; camera \'none\''});
 $('referenceFrame').replaceChildren(frame);$('referenceDialog').showModal();$('closeReference').focus();
}
function closeReference(){if($('referenceDialog').open)$('referenceDialog').close();$('referenceFrame').replaceChildren();referenceTrigger?.focus();}
$('closeReference').addEventListener('click',closeReference);
$('referenceDialog').addEventListener('cancel',e=>{e.preventDefault();closeReference();});
$('referenceDialog').addEventListener('close',()=>$('referenceFrame').replaceChildren());
window.addEventListener('message',event=>{
 if(event.origin===location.origin&&event.source===$('referenceFrame').querySelector('iframe')?.contentWindow&&event.data?.type==='hodos:close-reference')closeReference();
});
function referenceButtons(c){const box=el('div',{class:'reference-links'});
 if(CASE_LESIONS[c.id]){const ref={label:`Lesion marker · ${CASE_LESIONS[c.id].label}`,case:c.id},b=button(ref.label,()=>openReference(ref,b));b.title=LESION_NOTE;box.append(b);}
 for(const ref of c.references){const b=button(ref.label,()=>openReference(ref,b));box.append(b);}return box;}
function draftField(container,id,label,key,placeholder){
 container.append(el('label',{for:id,class:'field-label'},label));const field=el('textarea',{id,maxlength:10000,placeholder},store.get(active.id)[key]);
 field.addEventListener('input',()=>{store.update(active.id,{[key]:field.value});updateSaveStatus();});container.append(field);
}
function updateSaveStatus(){const n=$('saveStatus');if(n&&active)n.textContent=store.persistent(active.id)?'Text and self-assessment saved on this device. Audio is never saved here.':store.notice||'Session only. Download your text before leaving, or choose device saving.';const cb=$('rememberCase');if(cb&&active)cb.checked=store.persistent(active.id);}
function download(blob,name){const url=URL.createObjectURL(blob),a=el('a',{href:url,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);}
function exportText(){const r=store.get(active.id);download(new Blob([`${active.title}\nFictional teaching case | ${CASE_VERSION}\n\nInitial interpretation\n${r.initial}\n\nAfter the finding\n${r.revision}${decisionText(r)}\n\nWritten response\n${r.response}\n\nResponse modality: ${r.mode}\nAudio is downloaded separately.\n\nSelf-assessment\n${active.rubric.map((v,i)=>`${v.title}: ${r.ratings[i]||'not assessed'}`).join('\n')}\n`],{type:'text/plain'}),`hodos-${active.id}-response.txt`);}
function earlierAnswer(r){
 const label=previousChoice(active,r);
 return label?'Previous edition · '+label:'';
}
function decisionText(r){if(!active.decision)return '';const o=active.decision.options.find(o=>o.id===r.decision?.optionId);return `\n\n${earlierAnswer(r)}\nDecision: ${active.decision.question}\n${o?o.label:'No choice committed.'}`;}
let pendingChoice=null;
function sourceLine(c,ids){if(!ids?.length)return null;const line=el('p',{class:'option-sources'});for(const id of ids)line.append(sourceLink(c,id));return line;}
function decide(body){
 const d=active.decision,r=store.get(active.id),chosen=r.decision?.optionId;
 if(r.previousDecision){
  body.append(p(earlierAnswer(r),'response-copy'));
  if(!chosen)body.append(p('This question has changed. Choose again for the current edition.','muted'));
 }
 body.append(p(d.question,'prompt'),p('Commit to one option. Your choice is locked for this attempt; afterwards the author’s rationale for every option is shown. Reset this case to choose again.','muted'));
 const set=el('fieldset',{class:'decision-options'});set.append(el('legend',{class:'sr-only'},d.question));
 d.options.forEach((o,i)=>{const id=`decision-${i}`,row=el('div',{class:'decision-option'}),input=el('input',{type:'radio',name:'decision',id,value:o.id});
  input.checked=chosen?chosen===o.id:pendingChoice===o.id;input.disabled=Boolean(chosen);
  input.addEventListener('change',()=>{pendingChoice=o.id;commit.disabled=false;});
  row.append(input,el('label',{for:id},o.label));set.append(row);});
 body.append(set);
 const commit=button('Commit choice',()=>{const pick=set.querySelector('input:checked')?.value;if(!pick)return;store.decide(active.id,pick);pendingChoice=null;updateSaveStatus();render(true);},{class:'primary'});
 commit.disabled=!pendingChoice||Boolean(chosen);
 if(chosen){commit.hidden=true;body.append(p('Choice committed. The rationale for every option follows.','status'));
  for(const o of d.options){const section=el('section',{class:`debrief-block decision-rationale${o.id===chosen?' chosen':''}`});section.append(el('h3',{},o.id===chosen?`${o.label} · your choice`:o.label),p(o.rationale));const src=sourceLine(active,o.sourceIds);if(src)section.append(src);body.append(section);}
  body.append(p('These options and rationales are teaching interpretations of a fictional case. The links identify the studies behind the clinical observations. Awaiting independent clinical review.','draft-note'));
 }else body.append(commit);
}
function saveTools(body){
 const label=el('label',{class:'save-label',for:'rememberCase'}),cb=el('input',{type:'checkbox',id:'rememberCase'});cb.checked=store.persistent(active.id);
 cb.addEventListener('change',()=>{store.remember(active.id,cb.checked);updateSaveStatus();});label.append(cb,document.createTextNode('Save this case’s text on this device'));
 body.append(label,el('p',{id:'saveStatus',class:'save-status',role:'status'}));
 const tools=el('div',{class:'session-tools'});tools.append(button('Download text',exportText),button('Reset this case',()=>{if(confirm('Clear this case’s responses and self-assessment? Other cases and atlas lessons will remain.')){cleanupAudio();store.clear(active.id);pendingChoice=null;initAudio();navigate(active.id,0);}}));
 if(store.notice)tools.append(button('Clear saved drafts',()=>{if(confirm('Clear all saved Case Conference drafts? Atlas lesson progress will remain.')){store.clearSaved();updateSaveStatus();}}));body.append(tools);updateSaveStatus();
}
function renderAudio(){
 const box=$('audioPanel');if(!box||!audio)return;box.replaceChildren();const s=audio.state;box.dataset.status=s.status;
 box.append(p('Record locally, or rehearse aloud without recording. Audio stays in this tab until you change cases or leave; download it if you want to keep it.','muted'));
 const controls=el('div',{class:'audio-controls'});
 controls.append(button(s.blob?'Record again':'Record response',()=>{if(!s.blob||confirm('Replace the current recording?'))audio.start().catch(()=>{/* The module reports the error through onChange. */});}));
 controls.firstChild.disabled=busy();
 const stop=button('Stop recording',()=>audio.stop());stop.disabled=s.status!=='recording';controls.append(stop);
 if(s.blob){controls.append(button('Download audio',()=>download(s.blob,`hodos-${active.id}-response.${s.blob.type.includes('mp4')?'m4a':'webm'}`)),button('Discard audio',()=>{audio.discard();store.update(active.id,{spokenDone:false});}));}
 box.append(controls,el('p',{class:'status',role:'status'},s.error||({idle:'Microphone off.',requesting:'Waiting for microphone permission…',recording:'Recording locally. Stop whenever you are ready.',stopping:'Finishing recording…',ready:'Recording ready. Replay it before comparing your reasoning.'}[s.status]||'Microphone unavailable. You can write or rehearse aloud.')));
 if(audioURL){URL.revokeObjectURL(audioURL);audioURL=null;}
 if(s.blob){audioURL=URL.createObjectURL(s.blob);box.append(el('audio',{controls:'',src:audioURL,'aria-label':'Your recorded response'}));}
 const label=el('label',{class:'save-label'}),cb=el('input',{type:'checkbox'});cb.checked=store.get(active.id).spokenDone;cb.addEventListener('change',()=>store.update(active.id,{spokenDone:cb.checked}));label.append(cb,document.createTextNode('I have rehearsed my response aloud'));box.append(label);
}
function respond(body){
 const r=store.get(active.id);body.append(p('Explain your interpretation, the key relationships, what the new finding changes, and what remains uncertain. Aim for about a minute aloud or a concise written response. There is no countdown.','prompt'));
 const checklist=el('details',{class:'response-checklist'});
 checklist.append(el('summary',{},'Four points to check before you finish'));
 const points=el('ul');
 for(const item of active.rubric)points.append(el('li',{},item.prompt));
 checklist.append(points);
 body.append(checklist);
 const choices=el('div',{class:'response-choice','aria-label':'Response format'});for(const [mode,title] of [['written','Write'],['spoken','Speak']])choices.append(button(title,()=>{if(canMove()){store.update(active.id,{mode});render(true);}},{'aria-pressed':String(r.mode===mode)}));body.append(choices);
 if(r.mode==='written')draftField(body,'finalResponse','Your conference response','response','Make your reasoning explicit.');
 else{body.append(el('div',{id:'audioPanel'}));renderAudio();}
}
function debrief(body){
 const r=store.get(active.id),practiced=r.initial.trim()&&r.revision.trim()&&(r.mode==='spoken'?r.spokenDone:r.response.trim());
 body.append(p(practiced&&!r.reviewOnly?'Practice response completed. Compare your reasoning below.':'Review mode. You can read the debrief without completing a practice response.','status'));
 body.append(p('The discussion applies published observations to a fictional case. The proposed responses are teaching interpretations awaiting independent clinical review.','draft-note'));
 const mine=el('details');mine.append(el('summary',{},'Your interpretation and response'),p(r.initial||'No initial interpretation entered.','response-copy'),p(r.revision||'No reconsideration entered.','response-copy'),p(r.response||'No written final response entered.','response-copy'));
 if(r.previousDecision)mine.append(p(earlierAnswer(r),'response-copy'));
 if(active.decision){const o=active.decision.options.find(o=>o.id===r.decision?.optionId);mine.append(p(o?`Decision: ${o.label}`:'No decision was committed.','response-copy'));}
 if(r.mode==='spoken')mine.append(p(audio?.state.blob?'Use your local recording below to compare.':'No replayable audio is available in this session. Any saved spoken-practice check is a self-report.'));
 body.append(mine);if(r.mode==='spoken'){body.append(el('div',{id:'audioPanel'}));renderAudio();}
 for(const b of active.debrief){const section=el('section',{class:'debrief-block'});section.append(el('h3',{},b.title),p(b.text));for(const id of b.sourceIds)section.append(sourceLink(active,id));body.append(section);}
 body.append(el('h2',{},'Assess your reasoning'),p('Use these prompts to identify what to revisit. This is self-assessment, not a score of clinical competence.','muted'));
 active.rubric.forEach((item,i)=>{const row=el('div',{class:'rubric-row'}),copy=el('div'),select=el('select',{id:`rubric-${i}`});copy.append(el('label',{for:`rubric-${i}`},item.title),p(item.prompt));for(const [value,label] of [['','Choose…'],['addressed','Addressed'],['partly','Partly addressed'],['revisit','Revisit']])select.append(el('option',{value},label));select.value=r.ratings[i]||'';select.addEventListener('change',()=>{store.update(active.id,{ratings:{...store.get(active.id).ratings,[i]:select.value}});updateSaveStatus();});row.append(copy,select);body.append(row);});
 const sources=el('details',{class:'sources'});sources.append(el('summary',{},'Evidence and study limits'));const ul=el('ul');for(const s of active.sources){const li=el('li');li.append(sourceLink(active,s.id),p(s.scope));ul.append(li);}sources.append(ul);body.append(sources);
 body.append(el('h3',{},'Revisit a relationship'),referenceButtons(active));
}
function render(focus=false){
 main.replaceChildren();
 if(!active){
  main.dataset.stage='catalogue';const intro=el('section',{class:'catalog-intro'});intro.append(el('h1',{tabindex:'-1'},'Bring your reasoning to the conference.'),p('Four staged glioma cases for senior neurosurgical residents. Interpret the findings, explore the relationships, then defend what you think and what you still need to know.'),p('About ten minutes per case. Speak or write. No account or automated grading.','muted'),p('Fictional teaching pilot. Schematics are not patient imaging. Debriefs are drafts awaiting independent clinical review.','draft-note'));main.append(intro);
  const catalogue=el('div',{class:'case-list'});for(const c of CASES){const r=store.get(c.id),row=el('article',{class:'case-row'}),copy=el('div'),actions=el('div',{class:'row-actions'});copy.append(p(c.location),el('h2',{},c.title),p(c.summary));actions.append(button(r.maxStage?'Continue case':'Begin case',()=>navigate(c.id,r.reviewOnly?r.maxStage:r.stage),{class:'primary'}),button('Review debrief',()=>navigate(c.id,lastStage(c.id),{review:true}),{class:'text-button'}));row.append(copy,actions);catalogue.append(row);}main.append(catalogue);
  const exercise=el('article',{class:'case-row'}),copy=el('div');copy.append(p('MIPS Corridors'),el('h2',{},'One target, two corridors'),p('Orient in the reference atlas, compare two illustrative access volumes, then explain the trade-offs.'));exercise.append(copy,el('a',{href:'./mips.html'},'Open MIPS Corridors'));main.append(exercise);
 }else{
  const r=store.get(active.id),top=el('div',{class:'case-top'});top.append(button('All cases',()=>navigate(),{class:'text-button'}),p(`Fictional teaching case ${active.number} · Senior level`));main.append(top);
  const stages=store.stages(active.id),name=stages[r.stage],last=stages.length-1;main.dataset.stage=r.reviewOnly?'review':name;
  const nav=el('ol',{class:`stage-nav${stages.length===7?' has-decision':''}`,'aria-label':'Case stages'});stages.forEach((name,i)=>{const li=el('li'),b=button(name,()=>navigate(active.id,i));if(i===r.stage)b.setAttribute('aria-current','step');b.disabled=i>r.maxStage;li.append(b);nav.append(li);});main.append(nav);
  const work=el('div',{class:'case-workbench'}),aside=el('aside',{class:'case-aside','aria-label':'Case context'}),body=el('section',{class:'stage-body'});
  const schematic=el('details',{class:'schematic'});schematic.open=!CASE_IMAGES[active.id]&&matchMedia('(min-width:851px)').matches;schematic.append(el('summary',{},'Schematic location'),diagram(active));
  const panels=[];
  if(CASE_IMAGES[active.id]){const imaging=el('details',{class:'case-imaging'});imaging.open=r.stage===0||matchMedia('(min-width:851px)').matches;imaging.append(el('summary',{},'Fictional MRI-style illustrations'),caseImage(active));panels.push(imaging);}
  aside.append(p(active.location,'location'),el('h1',{class:'case-name'},active.title),...panels,schematic);const context=el('details');context.append(el('summary',{},'Case context'),p(active.vignette),p(active.diagram.description));aside.append(context,p('Fictional scenario. Reference relationships, not individual anatomy.','draft-note'),referenceButtons(active));work.append(aside,body);main.append(work);
  body.append(p(`Stage ${r.stage+1} of ${stages.length}`,'stage-index'),el('h2',{id:'stageTitle',tabindex:'-1'},STAGE_TITLES[name]));
  if(name==='Case'){body.append(p(active.vignette,'lead'));const cols=el('div',{class:'fact-columns'});for(const [title,items] of [['What is supplied',active.known],['What remains unknown',active.unknown]]){const c=el('section');c.append(el('h3',{},title),list(items));cols.append(c);}body.append(cols,p('The exercise asks you to explain relationships and uncertainty. It does not ask you to choose a surgical margin.','draft-note'));}
  if(name==='Interpret'){body.append(p(active.prompt,'prompt'));draftField(body,'initialResponse','Your initial interpretation','initial','State your interpretation and one important uncertainty.');}
  if(name==='Explore'){body.append(list(active.explore),referenceButtons(active),p('Open a reference, inspect the anatomy, then close it to return here. These views use session-only lesson progress.','muted'));}
  if(name==='Reconsider'){body.append(p(active.finding.text,'finding'),p(active.finding.prompt,'prompt'));const prev=el('details');prev.append(el('summary',{},'Your initial interpretation'),p(r.initial||'No initial interpretation was entered.','response-copy'));body.append(prev);draftField(body,'revisedResponse','What changes, or remains defensible?','revision','You may revise or defend your interpretation. Explain why.');}
  if(name==='Decide')decide(body);
  if(name==='Respond')respond(body);
  if(name==='Debrief')debrief(body);
  saveTools(body);
  const actions=el('div',{class:'stage-actions'}),back=button('Previous',()=>navigate(active.id,r.stage-1));back.disabled=r.stage===0||r.reviewOnly;actions.append(back);if(r.reviewOnly)actions.append(button('Practice this case',()=>navigate(active.id,r.maxStage),{class:'primary'}));
  actions.append(r.stage<last?button(name==='Respond'?'View debrief':'Continue',()=>navigate(active.id,r.stage+1),{class:'primary'}):button('Return to cases',()=>navigate(),{class:'primary'}));if(name==='Decide'&&active.decision?.requiresCommit&&!r.decision){
    const forward=actions.querySelector('.primary');
    forward.disabled=true;
    forward.textContent='Commit a choice to continue';
  }
  body.append(actions);
 }
 if(focus)(document.getElementById('stageTitle')||main.querySelector('h1'))?.focus({preventScroll:true});
 const ann=$('caseAnnounce');
 if(ann){
  if(!active)ann.textContent='Case Conference catalogue.';
  else{const r=store.get(active.id),stages=store.stages(active.id),name=stages[r.stage];ann.textContent=`${active.title}, stage ${r.stage+1} of ${stages.length}: ${STAGE_TITLES[name]}.`;}
 }
}
window.addEventListener('popstate',route);window.addEventListener('hashchange',route);
window.addEventListener('pagehide',()=>{cleanupAudio();closeReference();});
window.addEventListener('pageshow',e=>{if(e.persisted&&active){initAudio();render();}});
window.addEventListener('beforeunload',e=>{if(busy()){e.preventDefault();e.returnValue='';}});
// The skip link moves focus itself: following its fragment would route to a case named "caseMain", the catalogue.
document.querySelector('.skip-link').addEventListener('click',e=>{e.preventDefault();main.focus();});
// Only a link that would leave the stage can discard a recording; one whose own handler kept the page in place cannot.
document.addEventListener('click',e=>{const a=e.target.closest?.('a');if(a&&!e.defaultPrevented&&!a.hasAttribute('download')&&!a.target&&busy()){if(!canMove())e.preventDefault();}});
route();
