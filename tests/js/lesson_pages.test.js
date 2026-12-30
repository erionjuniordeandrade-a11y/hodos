import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildHodos} from '../../scripts/build-hodos.mjs';
import {LESSONS,SOURCES,sourceIdsForStep,relationshipStudies,recapStudies} from '../../viewer/lesson_content.js';
import {TEACHING_GUIDES} from '../../viewer/lesson_briefings.js';
import {extractSingleElement,rootAbsoluteMarkup,validateLessonKeys} from '../../scripts/lesson-pages.mjs';
import {withCurrent} from '../../scripts/site-shell.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const escapeHTML=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const read=async(out,name)=>readFile(path.join(out,name),'utf8');
const titleOf=html=>html.match(/<title>([^<]+)<\/title>/)?.[1];
const metaOf=(html,name)=>html.match(new RegExp(`<meta name="${name}" content="([^"]*)">`))?.[1];
const canonicalOf=html=>html.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
const jsonLd=html=>[...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(match=>JSON.parse(match[1]));

function publicPaths(receipt){
  const paths=new Set();
  for(const file of receipt.files){
    paths.add(`/${file.path}`);
    if(!file.path.endsWith('.html'))continue;
    const route=file.path.slice(0,-5);
    paths.add(route==='index'?'/':`/${route}`);
  }
  return paths;
}

test('lesson page build emits 20 pages and an index with complete static teaching content',async t=>{
  const temp=await mkdtemp(path.join(os.tmpdir(),'hodos-lesson-pages-'));
  t.after(()=>rm(temp,{recursive:true,force:true}));
  const out=path.join(temp,'site'),receipt=await buildHodos({root,out});
  const {plates}=JSON.parse(await read(out,'media/tracts/manifest.json'));
  const slugsByFamily=new Map(Object.entries(plates).flatMap(([slug,plate])=>
    plate.bundles.map(bundle=>[bundle.replace(/_[LR]$/,''),slug])));
  const index=await read(out,'lessons.html');
  assert.equal(LESSONS.length,20);
  assert.match(index,/<h1>Lessons<\/h1>/);
  assert.match(index,/Lesson text is an educational draft awaiting anatomical review\./);
  assert.equal((index.match(/<li><span class="lesson-ordinal">\d\d<\/span><h2>/g)||[]).length,20);
  const pages=await Promise.all(LESSONS.map(async lesson=>({lesson,html:await read(out,`lessons/${lesson.id}.html`)})));
  assert.equal(pages.length,20);
  const titles=pages.map(({html})=>titleOf(html)),descriptions=pages.map(({html})=>metaOf(html,'description')),canonicals=pages.map(({html})=>canonicalOf(html));
  assert.equal(new Set(titles).size,20);
  assert.equal(new Set(descriptions).size,20);
  assert.equal(new Set(canonicals).size,20);
  for(const {lesson,html} of pages){
    assert.match(html,/Clinical examples are fictional/);
    const readings=[...html.matchAll(/<div class="lesson-reading">([^]*?)<\/div>/g)].map(([,row])=>
      [...row.matchAll(/<a href="([^"]+)"/g)].map(([,url])=>url));
    const expectedReadings=[
      ...lesson.steps.map((_,index)=>relationshipStudies(lesson,index)),
      ...TEACHING_GUIDES[lesson.id].takeaways.map(point=>relationshipStudies(lesson,point.step)),
      recapStudies(lesson),
    ].map(ids=>ids.map(id=>SOURCES[id].url));
    assert.deepEqual(readings,expectedReadings,`relationship, takeaway and final explanation links: ${lesson.id}`);
    assert.equal(titleOf(html),`${escapeHTML(lesson.title)} · Hodos`);
    assert.equal(canonicalOf(html),`https://hodosatlas.com/lessons/${lesson.id}`);
    assert.match(html,new RegExp(`<h1>${escapeHTML(lesson.title)}<\\/h1>`));
    assert.match(html,new RegExp(`${escapeHTML(lesson.category)}, ${lesson.steps.length} relationships, about ${lesson.minutes} minutes`));
    assert.match(html,/<a class="stage-primary" href="\/atlas\?lesson=[a-z0-9-]+">Start this lesson in the atlas<\/a>/);
    assert.match(html,/Lesson text is an educational draft awaiting anatomical review\./);
    assert.match(html,new RegExp(`property="og:image" content="https://hodosatlas\\.com/brand/og/lesson-${lesson.id}\\.jpg"`));
    assert(receipt.files.some(f=>f.path===`brand/og/lesson-${lesson.id}.jpg`),`OG card exported: ${lesson.id}`);
    const families=lesson.steps.flatMap(({scene})=>scene?.bundles?.length?scene.bundles:[scene?.bundle]);
    const expected=[...new Set(families.filter(Boolean).map(id=>slugsByFamily.get(id.replace(/_[LR]$/,''))).filter(Boolean))].slice(0,4);
    const stage=html.match(/<section class="tract-stage"[\s\S]*?<\/section>/)?.[0];
    assert.equal(Boolean(stage),expected.length>0,`live opening: ${lesson.id}`);
    if(stage){
      assert.deepEqual(stage.match(/data-tracts="([^"]+)"/)[1].split(' '),expected,`the lesson's own tracts, in lesson order: ${lesson.id}`);
      assert.match(stage,new RegExp(`<img class="stage-plate" src="/media/tracts/${expected[0]}\\.webp[^"]*" alt="[^"]+"`),`still picture without script: ${lesson.id}`);
      assert.deepEqual([...stage.matchAll(/href="\/tracts\/([a-z0-9-]+)"/g)].map(match=>match[1]),expected,`matching tract pages: ${lesson.id}`);
    }
    for(const step of lesson.steps){
      assert(html.includes(escapeHTML(step.title)),`step title is present: ${lesson.id}/${step.title}`);
      for(const sourceId of sourceIdsForStep(step))assert(html.includes(SOURCES[sourceId].url),`source URL is present: ${lesson.id}/${sourceId}`);
    }
    assert.equal((html.match(/<details class="lesson-explanation"><summary>Explanation<\/summary>/g)||[]).length,lesson.steps.length);
    assert.doesNotMatch(html,/<details class="lesson-explanation" open>/);
    const graphs=jsonLd(html);
    assert.equal(graphs.length,1);
    assert(graphs[0]['@graph'].some(node=>node['@type']==='LearningResource'));
    assert(graphs[0]['@graph'].some(node=>node['@type']==='BreadcrumbList'));
  }
  const indexJSON=jsonLd(index)[0]['@graph'];
  const itemList=indexJSON.find(node=>node['@type']==='ItemList');
  assert.equal(itemList.numberOfItems,20);
  assert.equal(itemList.itemListElement.length,20);
  for(const lesson of LESSONS)assert(index.includes(`href="/lessons/${lesson.id}"`));
  const paths=publicPaths(receipt);
  for(const {lesson,html} of [...pages,{lesson:{id:'index'},html:index}]){
    for(const match of html.matchAll(/\b(?:href|src)="([^"]+)"/g)){
      const href=match[1];
      if(href.startsWith('#'))continue;
      const base=lesson.id==='index'?'https://hodosatlas.com/':`https://hodosatlas.com/lessons/${lesson.id}`;
      const url=new URL(href,base);
      if(url.origin==='https://hodosatlas.com')assert(paths.has(url.pathname),`generated link is exported: ${lesson.id} -> ${url.pathname}`);
    }
  }
});

test('generated shell, CSP surface and JSON-LD stay static and source-derived',async t=>{
  const temp=await mkdtemp(path.join(os.tmpdir(),'hodos-lesson-shell-'));
  t.after(()=>rm(temp,{recursive:true,force:true}));
  const out=path.join(temp,'site');
  await buildHodos({root,out});
  const sources=await read(out,'atlas-sources.html'),caseConference=await read(out,'case-conference.html');
  const expectedHeader=rootAbsoluteMarkup(withCurrent(extractSingleElement(sources,'header','atlas-sources header'),'lessons'));
  const expectedFooter=rootAbsoluteMarkup(extractSingleElement(caseConference,'footer','case-conference footer','source-footer'));
  for(const name of ['lessons.html',...LESSONS.map(lesson=>`lessons/${lesson.id}.html`)]){
    const html=await read(out,name);
    assert.equal(extractSingleElement(html,'header',`${name} header`),expectedHeader);
    assert.equal((extractSingleElement(html,'header',`${name} header`).match(/aria-current="page"/g)||[]).length,1,`${name} marks Lessons as the current mode`);
    assert.equal(extractSingleElement(html,'footer',`${name} footer`,'source-footer'),expectedFooter);
    assert.doesNotMatch(html,/<style\b|\sstyle=/i);
    // One script may run on a reading page: the live opening. Everything readable is in the HTML without it.
    const live=/<script type="module" src="\/tract_stage\.bundle\.js(?:\?v=[a-f0-9]{12})?"><\/script>/g;
    assert.equal((html.match(live)||[]).length,html.includes('data-tract-stage')?1:0,name);
    for(const match of html.replace(live,'').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
      assert.match(match[1],/\btype="application\/ld\+json"/i);
      assert.doesNotThrow(()=>JSON.parse(match[2]));
    }
  }
});

test('unknown lesson or step keys fail the explicit exclusion contract',()=>{
  const lessonExtra=structuredClone(LESSONS);
  lessonExtra[0].unexpectedText='must fail';
  assert.throws(()=>validateLessonKeys(lessonExtra),/Unknown lesson key: unexpectedText/);
  const stepExtra=structuredClone(LESSONS);
  stepExtra[0].steps[0].unexpectedText='must fail';
  assert.throws(()=>validateLessonKeys(stepExtra),/Unknown step motor-cst\/1 key: unexpectedText/);
  const targetExtra=structuredClone(LESSONS);
  targetExtra[0].steps[0].targets[0].unexpectedText='must fail';
  assert.throws(()=>validateLessonKeys(targetExtra),/Unknown target motor-cst\/1 key: unexpectedText/);
  assert.throws(()=>extractSingleElement('<header></header><header></header>','header','atlas-sources header'),/Expected exactly one atlas-sources header, found 2/);
  assert.throws(()=>extractSingleElement('<footer></footer>','footer','case-conference footer','source-footer'),/Expected case-conference footer to have class source-footer/);
});
