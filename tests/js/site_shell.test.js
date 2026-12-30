import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir,mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  SITE_NAV,SOURCES_LINK,PRACTICE_TOOLS,PAGE_CURRENT,RETIRED_LABELS,FOOTER_DESTINATIONS,HEADER_PATTERN,
  siteHeaderHTML,withCurrent,footerDestinationsHTML,
} from '../../scripts/site-shell.mjs';
import {expandHtmlIncludes,buildHodos} from '../../scripts/build-hodos.mjs';
import {rootAbsoluteMarkup} from '../../scripts/lesson-pages.mjs';
import {CURRICULUM} from '../../viewer/lesson_briefings.js';

const viewer=fileURLToPath(new URL('../../viewer/',import.meta.url));
const read=async name=>expandHtmlIncludes(viewer,await readFile(new URL(`../../viewer/${name}`,import.meta.url),'utf8'),name);
const PAGES=['index.html','atlas.html','atlas-sources.html','practice.html','testing.html','case-conference.html','mips.html','connections.html','labs/lesion-lab.html','labs/awake-sim.html','labs/drills.html'];
const pages=Object.fromEntries(await Promise.all(PAGES.map(async name=>[name,await read(name)])));
const glossary=await readFile(new URL('../../GLOSSARY.md',import.meta.url),'utf8');

test('the four modes, in order, with Sources at the right',()=>{
  assert.deepEqual(SITE_NAV.map(item=>item.label),['Lessons','Atlas','Tracts','Practice']);
  assert.deepEqual(SITE_NAV.map(item=>item.href),['./lessons','./atlas.html','./tracts.html','./practice.html']);
  assert.equal(SOURCES_LINK.label,'Sources');
  const header=siteHeaderHTML();
  const order=['class="brand"','class="draft-badge"','data-site-nav="lessons"','data-site-nav="atlas"','data-site-nav="tracts"','data-site-nav="practice"','data-site-nav="sources"'].map(part=>header.indexOf(part));
  assert(order.every(index=>index>=0),'every header part exists');
  assert.deepEqual(order,[...order].sort((a,b)=>a-b),'wordmark, badge, four modes, then Sources');
});

test('the badge reads "Educational draft" and links to the draft section of the Sources page',()=>{
  assert.match(siteHeaderHTML(),/<a class="draft-badge" href="\.\/atlas-sources\.html#draft">Educational draft<\/a>/);
  assert.match(pages['atlas-sources.html'],/<(?:section|h2)[^>]*\bid="draft"/,'the Sources page has the section the badge opens');
});

test('every page carries the one shared header, marked for its own mode only',()=>{
  for(const name of PAGES){
    const matches=pages[name].match(new RegExp(HEADER_PATTERN.source,'g'))||[];
    assert.equal(matches.length,1,`${name} has exactly one site header`);
    assert.equal(matches[0],siteHeaderHTML(PAGE_CURRENT[name]??null),`${name} header matches the shared header`);
    const current=[...matches[0].matchAll(/aria-current="page"/g)].length;
    assert.equal(current,PAGE_CURRENT[name]?1:0,`${name} marks ${PAGE_CURRENT[name]??'nothing'}`);
  }
});

test('withCurrent re-marks a header taken from another page',()=>{
  const sources=siteHeaderHTML('sources');
  const lessons=withCurrent(sources,'lessons');
  assert.match(lessons,/data-site-nav="lessons" aria-current="page"/);
  assert.doesNotMatch(lessons,/data-site-nav="sources"[^>]*aria-current/);
  assert.equal((lessons.match(/aria-current/g)||[]).length,1);
  assert.equal(withCurrent(sources,null),siteHeaderHTML());
  assert.throws(()=>withCurrent(sources,'nope'),/no item/);
});

test('the three "Lesion and testing views" sub-navs and every retired label are gone from the pages',async()=>{
  const files=[...PAGES,'partials/awake-footer.html','partials/index-main-a.html','partials/index-main-b.html','partials/index-tail.html','partials/lesion-seo.html'];
  for(const name of files){
    const text=await readFile(new URL(`../../viewer/${name}`,import.meta.url),'utf8');
    for(const label of RETIRED_LABELS)assert(!new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![A-Za-z])').test(text),`${name} still says "${label}"`);
    assert.doesNotMatch(text,/class="(?:pillar-links|sim-pillar-group|drills-pillars)"/,`${name} keeps a sub-nav`);
  }
});

test('every practice tool has the Practice back link',()=>{
  for(const {name,href} of PRACTICE_TOOLS)assert.match(pages[href.slice(2)],/<a class="practice-crumb" href="\.\/practice\.html">Practice<\/a>/,`${name} lacks the Practice back link`);
});

test('the glossary table names the same tools as the Practice index, the footer and the header',()=>{
  const table=glossary.slice(glossary.indexOf('## Canonical interface names'),glossary.indexOf('## Open questions'));
  for(const {label} of SITE_NAV)assert.match(table,new RegExp(`\\| ${label} \\| Mode \\|`),`${label} is a mode in the glossary`);
  for(const {name,href} of PRACTICE_TOOLS){
    const route='/'+href.replace(/^\.\//,'').replace(/\.html$/,'');
    assert(table.includes(`| ${name} | Practice tool | \`${route}\``),`${name} (${route}) is in the glossary table`);
  }
  assert.match(table,/\| Sources \| Page \| `\/atlas-sources`/);
});

test('/practice is an index: one row per tool, canonical name, one-line purpose, existing route',()=>{
  const html=pages['practice.html'];
  const list=html.match(/<ol class="practice-index"[^>]*>([\s\S]*?)<\/ol>/)?.[1];
  assert(list,'practice index list exists');
  const rows=[...list.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map(m=>m[1]);
  assert.equal(rows.length,PRACTICE_TOOLS.length);
  for(const [index,tool] of PRACTICE_TOOLS.entries()){
    const row=rows[index];
    assert(row.includes(`href="${tool.href}"`),`${tool.name} links ${tool.href}`);
    assert(row.includes(`>${tool.name}</a>`),`${tool.name} uses its canonical name`);
    assert(row.includes(tool.purpose.replaceAll('&','&amp;')),`${tool.name} states its purpose`);
    if(tool.duration)assert(row.includes(tool.duration),`${tool.name} states its duration`);
  }
  assert.match(html,/<h1[^>]*>Practice<\/h1>/);
  assert.doesNotMatch(html,/\sstyle\s*=|<script(?![^>]*\bsrc=)(?![^>]*ld\+json)/,'CSP: no inline style or script');
});

test('the shared footer lists the same destinations on every page, in one order',()=>{
  const block=footerDestinationsHTML();
  assert.equal(FOOTER_DESTINATIONS.length,4+PRACTICE_TOOLS.length);
  for(const name of PAGES.filter(name=>name!=='practice.html'||pages[name].includes('source-footer'))){
    const html=pages[name];
    const footers=html.match(/<footer class="source-footer"[^>]*>[\s\S]*?<\/footer>/g)||[];
    assert(footers.length>=1,`${name} has the shared footer`);
    for(const footer of footers)assert(footer.replace(/>\s+</g,'><').includes(block),`${name} footer lists the canonical destinations`);
  }
  assert.doesNotMatch(pages['labs/drills.html'],/drills-foot/,'the 90-Second Puzzles page uses the shared footer');
});

test('one start: every start-a-lesson entry opens lesson 01 as "Start lesson 01"',()=>{
  const home=pages['index.html'];
  const hero=home.match(/<section class="act act-hero"[\s\S]*?<\/section>/)[0];
  assert.match(hero,/<a id="open" class="cta cta-primary" href="\.\/atlas\.html\?lesson=evidence-classes">Start lesson 01<\/a>/);
  assert.match(hero,/<a class="cta cta-secondary" href="\.\/atlas\.html">Open the atlas<\/a>/);
  assert.equal((hero.match(/class="cta /g)||[]).length,2,'one filled primary and one outline secondary');
  assert.doesNotMatch(hero,/hero-labs/,'the four boxed tiles left the hero');
  assert.doesNotMatch(home,/Start a lesson|lesson=motor-cst">Start/);
  const closing=home.match(/<section class="closing"[\s\S]*?<\/section>/)[0];
  assert.match(closing,/href="\.\/atlas\.html\?lesson=evidence-classes">Start lesson 01<\/a>/);
  const featured=home.match(/<ol class="lesson-list"[\s\S]*?<\/ol>/)[0];
  assert.match(featured.match(/<li[^>]*>[\s\S]*?href="([^"]+)"/)[0],/lesson=evidence-classes/,'the lesson list opens with lesson 01');
});

test('lesson 01 is the evidence-classes lesson everywhere a start is offered',async()=>{
  assert.equal(CURRICULUM[0].ids[0],'evidence-classes');
  const player=await readFile(new URL('../../viewer/anatomy_lesson_player.js',import.meta.url),'utf8');
  assert.match(player,/button\('Start lesson 01','lessonStart'/,'the Atlas library button carries the same label as the landing page');
});

test('the Learn and Explore switch lives in the atlas workspace, not in the site header',()=>{
  const atlas=pages['atlas.html'];
  const header=atlas.match(HEADER_PATTERN)[0];
  assert.doesNotMatch(header,/learnHome|toggleLesson/);
  const workspace=atlas.slice(atlas.indexOf('id="atlasWorkspace"'));
  assert.match(workspace,/id="learnHome"/);
  assert.match(workspace,/id="toggleLesson"[^>]*aria-controls="lessonPanel"/);
});

test('the built site: one header on every HTML page, current mode per section, /practice routed, searchable and in the sitemap',async t=>{
  const temp=await mkdtemp(path.join(os.tmpdir(),'hodos-shell-'));
  t.after(()=>rm(temp,{recursive:true,force:true}));
  const out=path.join(temp,'site');
  await buildHodos({root:fileURLToPath(new URL('../../',import.meta.url)),out});
  const walk=async dir=>(await Promise.all((await readdir(dir,{withFileTypes:true})).map(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]))).flat();
  const htmlFiles=(await walk(out)).map(file=>path.relative(out,file)).filter(name=>name.endsWith('.html')).sort();
  assert(htmlFiles.length>=70,`built ${htmlFiles.length} pages`);
  const canonical=rootAbsoluteMarkup(siteHeaderHTML()).replace(/href="\/atlas-sources#draft"/,'href="/atlas-sources#draft"');
  const strip=header=>header.replaceAll(' aria-current="page"','');
  for(const name of htmlFiles){
    const html=await readFile(path.join(out,name),'utf8');
    const headers=html.match(new RegExp(HEADER_PATTERN.source,'g'))||[];
    assert.equal(headers.length,1,`${name} has one site header`);
    const publicHeader=strip(headers[0]);
    // Exported pages use the clean public routes; the 404 and generated pages use root-absolute links.
    const norm=value=>value.replace(/href="\.\//g,'href="/').replace(/href="\/(?=")/g,'href="/').replace(/href="\/atlas\.html/g,'href="/atlas').replace(/href="\/index\.html"/g,'href="/"').replace(/href="\/(lessons|tracts|practice|atlas-sources)\.html/g,'href="/$1');
    assert.equal(norm(publicHeader),norm(strip(canonical)),`${name} header matches the shared header`);
    const current=[...headers[0].matchAll(/data-site-nav="([a-z]+)" aria-current="page"/g)].map(m=>m[1]);
    const section=name==='lessons.html'||name.startsWith('lessons/')?'lessons':name==='tracts.html'||name.startsWith('tracts/')?'tracts':PAGE_CURRENT[name];
    assert.deepEqual(current,section?[section]:[],`${name} marks ${section??'nothing'}`);
  }
  assert(htmlFiles.includes('practice.html')&&htmlFiles.includes('404.html'));
  const sitemap=await readFile(path.join(out,'sitemap.xml'),'utf8');
  assert.match(sitemap,/<loc>https:\/\/hodosatlas\.com\/practice<\/loc>/);
  const index=JSON.parse(await readFile(path.join(out,'search-index.json'),'utf8')).filter(hit=>hit.k==='practice');
  assert.deepEqual(index.map(hit=>hit.t),PRACTICE_TOOLS.map(tool=>tool.name));
  for(const hit of index)assert(sitemap.includes(`<loc>https://hodosatlas.com${hit.u}</loc>`),`${hit.t} (${hit.u}) is a public route`);
  const practice=await readFile(path.join(out,'practice.html'),'utf8');
  for(const tool of PRACTICE_TOOLS)assert(practice.includes(`>${tool.name.replaceAll('&','&amp;')}</a>`));
  assert.doesNotMatch(practice,/href="\.\/[a-z/-]+\.html/,'public links use clean routes');
  assert.match(await readFile(path.join(out,'lessons.html'),'utf8'),/<a class="start-link" href="\/atlas\?lesson=evidence-classes">Start lesson 01<\/a>/);
});
