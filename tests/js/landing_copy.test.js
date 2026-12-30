import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {LESSONS} from '../../viewer/lesson_content.js';
import {ACTS} from '../../viewer/landing_story_state.js';
import {RHOTON_CREDIT} from '../../viewer/dissection_references.js';
import {expandHtmlIncludes} from '../../scripts/build-hodos.mjs';

const viewer=fileURLToPath(new URL('../../viewer/',import.meta.url));
const source=await readFile(new URL('../../viewer/index.html',import.meta.url),'utf8');
const html=await expandHtmlIncludes(viewer,source,'index.html');
const ctaId='evidence-classes';

test('landing duration copy matches lesson metadata and never says "ten minutes"',()=>{
  assert.equal(LESSONS.length,20);
  const minutes=LESSONS.map(l=>l.minutes);
  const min=Math.min(...minutes),max=Math.max(...minutes);
  const cta=LESSONS.find(l=>l.id===ctaId);
  assert.ok(cta,`CTA lesson ${ctaId} must exist in lesson metadata`);
  assert.match(html,new RegExp(`id="open"[^>]*href="\\./atlas\\.html\\?lesson=${ctaId}"`),
    'the primary CTA must still open the lesson these numbers describe');
  // Printed numbers must trace to freshly computed metadata, not a stale guess: this fails the
  // moment lesson durations drift without the landing copy being updated to match.
  assert.ok(html.includes(`${min} to ${max} minutes`),
    `landing must print the real duration range "${min} to ${max} minutes"`);
  assert.ok(html.includes(`${cta.minutes} minutes`),
    `landing must print the CTA lesson's real duration "${cta.minutes} minutes"`);
  assert.doesNotMatch(html,/ten minutes/i);
});

test('every landing lesson link prints that lesson\'s real duration',()=>{
  const lessons=html.slice(html.indexOf('data-lessons'),html.indexOf('</section>',html.indexOf('data-lessons')));
  const items=[...lessons.matchAll(/<li[^>]*>(.*?)<\/li>/gs)].map(m=>m[1]);
  assert.equal(items.length,20);
  for(const li of items){
    const id=li.match(/lesson=([a-z0-9-]+)/)[1];
    const lesson=LESSONS.find(l=>l.id===id);
    assert.ok(lesson,`unknown lesson ${id}`);
    assert.match(li,new RegExp(`class="lesson-min">${lesson.minutes} min<`),`${id} must print ${lesson.minutes} min`);
  }
});

test('practice grid has four flagship cards, names every tool canonically and keeps MIPS Corridors inside the Lesion Lab card',()=>{
  const grid=html.match(/<div class="practice-grid">(.*?)<\/section>/s)[1];
  assert.deepEqual([...grid.matchAll(/<article class="practice-([\w-]+)"/g)].map(m=>m[1]),['case','awake','lab','testing']);
  const awake=grid.match(/<article class="practice-awake">(.*?)<\/article>/s)[1];
  const lab=grid.match(/<article class="practice-lab">(.*?)<\/article>/s)[1];
  assert.match(awake,/<h3>Awake Mapping Simulator<\/h3>/);
  assert.match(awake,/href="\.\/labs\/awake-sim\.html">Open the Awake Mapping Simulator<\/a>/);
  assert.match(awake,/Educational draft, not a clinical tool\./);
  assert.match(lab,/href="\.\/mips\.html"/);
  assert.doesNotMatch(grid,/\sstyle\s*=/i);
});

test('Awake Mapping Simulator drawer footer shares the landing source and feedback links',async()=>{
  const path='labs/awake-sim.html';
  const sim=await expandHtmlIncludes(viewer,await readFile(new URL(`../../viewer/${path}`,import.meta.url),'utf8'),path);
  const termsLinks=page=>[...page.match(/<div class="foot-terms">(.*?)<\/footer>/s)[1].matchAll(/href="([^"]+)"/g)].map(m=>m[1]);
  const footer=sim.match(/<aside id="simClinicalDrawer".*?<footer class="source-footer">.*?<\/footer>/s)[0];
  assert.deepEqual(termsLinks(footer),termsLinks(html));
  assert.match(footer,/Educational draft, not a clinical tool\./);
  assert.doesNotMatch(footer,/\sstyle\s*=/i);
});

test('landing story: five acts in order, a real poster, and an index of 46 tract links that needs no script',async()=>{
  const acts=[...html.matchAll(/<section class="act [^"]*" data-act="(\w+)"/g)].map(m=>m[1]);
  assert.deepEqual(acts,[...ACTS]);
  const hero=html.match(/<section class="act act-hero"[\s\S]*?<\/section>/)[0];
  assert.match(hero,/<picture class="poster">/);
  const atlas=JSON.parse(await readFile(new URL('../../viewer/atlas/tracts.json',import.meta.url),'utf8'));
  const rows=[...html.matchAll(/<li data-bundles="([^"]+)" data-mm="([\d.]+)" data-family="\d"><a href="\.\/tracts\/([a-z0-9-]+)">/g)];
  assert.equal(rows.length,46);
  // Every bundle in the atlas lies in exactly one row, and the printed length is the atlas's own median.
  assert.deepEqual(rows.flatMap(r=>r[1].split(' ')).sort(),atlas.bundles.map(b=>b.id).sort());
  for(const [,ids,mm] of rows){
    const list=ids.split(' '),main=list.find(id=>id.endsWith('_L'))??list[0];
    assert.equal(Number(mm),atlas.bundles.find(b=>b.id===main).length_mm.median,main);
  }
});

test('landing story keeps the specimen credit and says the photograph is not registered',()=>{
  const act=html.match(/data-act="tissue"[\s\S]*?<\/section>/)[0];
  assert(act.includes(RHOTON_CREDIT));assert.match(act,/K\. Yagmurlu/);assert.match(act,/not registered to the atlas/);
});
