import {openBuiltSite, routeBuiltSite, localAssetResponse} from './built_site.mjs';
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {PNG} from 'pngjs';
import {createHash} from 'node:crypto';
import {chromium,request} from 'playwright';
import {LESSONS,CONTENT_VERSION} from '../../viewer/lesson_content.js';
import {lessonIdsInCurriculum} from '../../scripts/lesson-pages.mjs';
import {projectTracts} from '../../scripts/tract-data-projection.mjs';
import {tractHasEvidence} from '../../scripts/tract-pages.mjs';

// --local-dir exercises the built export when the runner cannot bind an HTTP port.
const localDir = process.argv.find(a => a.startsWith('--local-dir='))?.slice(12);
const localSite = localDir && await openBuiltSite(localDir);
const base=process.argv.find(v=>v.startsWith('--url='))?.slice(6) || (localSite && 'http://127.0.0.1');
assert(base,'Pass --url for the built or published Hodos site');
const {protocol,hostname}=new URL(base);
const remoteHttps=!localSite&&protocol==='https:'&&!['localhost','127.0.0.1','[::1]'].includes(hostname);
const out=process.argv.find(v=>v.startsWith('--out='))?.slice(6)||'output/hodos-publication-20260911/site';
const releasePath=process.argv.find(v=>v.startsWith('--release='))?.slice(10)||'dist/hodos/release.json';
const expected=JSON.parse(await readFile(releasePath,'utf8'));
await mkdir(out,{recursive:true});
const report={transport:localSite ? 'local files' : 'http',url:base,version:CONTENT_VERSION,assets:[],lessons:[],layouts:[],errors:[],failedRequests:[],externalRequests:[],checks:[]};
const CF_ANALYTICS_BEACON=/<!-- Cloudflare Pages Analytics --><script defer src='https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js' data-cf-beacon='\{"token": "[0-9a-f]+"\}'><\/script><!-- Cloudflare Pages Analytics -->/g;
const CF_EMAIL_LINK=/href="\/cdn-cgi\/l\/email-protection#([0-9a-f]{2})((?:[0-9a-f]{2})+)"/gi;
const CF_EMAIL_DECODER=/<script (?:defer )?data-cfasync="false" src="\/cdn-cgi\/scripts\/[0-9a-f]+\/cloudflare-static\/email-decode\.min\.js"(?: defer)?><\/script>/g;
function releaseBytes(served,path){
  if(!remoteHttps||!path.endsWith('.html'))return served;
  let html=served.toString('utf8');
  // The Pages edge can rewrite the 404 footer. Decode that href and remove the injected script
  // so the original link and the rest of the page still have to match the release SHA-256.
  if(path==='404.html'&&html.includes('/cdn-cgi/l/email-protection#')){
    html=html.replace(CF_EMAIL_LINK,(_,key,encoded)=>{
      const bytes=Buffer.from(encoded,'hex'),mask=parseInt(key,16);
      for(let i=0;i<bytes.length;i++)bytes[i]^=mask;
      return `href="mailto:${bytes.toString('utf8')}"`;
    }).replace(CF_EMAIL_DECODER,'');
  }
  // The decoder can be inserted inside the Pages Analytics comment block, so strip the beacon last.
  return Buffer.from(html.replace(CF_ANALYTICS_BEACON,''),'utf8');
}
const http=localSite ? null : await request.newContext({baseURL:base,timeout:30000});
async function get(url) {
  if (http) return http.get(url);
  const {status, body} = await localAssetResponse(localSite, url);
  return {status: () => status, body: async () => body, text: async () => body.toString(),
    json: async () => JSON.parse(body)};
}
const browser=await chromium.launch({headless:true});
try{
  const release=await get('/release.json');
  assert.equal(release.status(),200);
  assert.deepEqual(await release.json(),expected,'Published release must match the reviewed local build');
  const sitemap=await get('/sitemap.xml');
  assert.equal(sitemap.status(),200);
  const sitemapLocs=[...await sitemap.text().then(text=>text.matchAll(/<loc>([^<]+)<\/loc>/g))].map(match=>{const url=new URL(match[1]);return url.pathname+url.search;});
  const atlasTracts=JSON.parse(await readFile(new URL('../../viewer/atlas/tracts.json',import.meta.url),'utf8'));
  const indexedTracts=projectTracts(atlasTracts).filter(tractHasEvidence);
  assert.equal(sitemapLocs.length,33+indexedTracts.length);
  assert(sitemapLocs.includes('/practice'));
  assert(sitemapLocs.includes('/tracts'));
  assert.deepEqual(sitemapLocs.filter(pathname=>pathname.startsWith('/tracts/')).sort(),
    indexedTracts.map(tract=>'/tracts/'+tract.slug).sort());
  assert(sitemapLocs.includes('/connections'));
  assert(sitemapLocs.includes('/testing'));
  assert(sitemapLocs.includes('/labs/awake-sim'));
  assert(sitemapLocs.includes('/labs/drills'));
  assert(sitemapLocs.includes('/lessons'));
  assert.deepEqual(sitemapLocs.filter(pathname=>pathname.startsWith('/lessons/')),lessonIdsInCurriculum().map(id=>`/lessons/${id}`));
  assert(!sitemapLocs.some(pathname=>pathname.startsWith('/atlas?lesson=')));
  const assets=expected.files.filter(f=>f.path!=='_headers'&&f.path!=='_redirects');
  // A per-run query key misses the CDN cache: bare paths of unhashed-in-path files (landing.css) can
  // stay stale at the edge for max-age after a deploy while the page's ?v= URLs already serve the new bytes.
  const cacheKey=`gate=${Date.now().toString(36)}`;
  for(let start=0;start<assets.length;start+=6){
    await Promise.all(assets.slice(start,start+6).map(async asset=>{
      const response=await get(`/${asset.path}?${cacheKey}`);
      assert.equal(response.status(),200,asset.path);
      const bytes=releaseBytes(await response.body(),asset.path);
      assert.equal(bytes.length,asset.bytes,`${asset.path}: byte count`);
      assert.equal(createHash('sha256').update(bytes).digest('hex'),asset.sha256,`${asset.path}: SHA-256`);
      report.assets.push(asset.path);
    }));
  }
  report.assets.sort();
  for(const pathname of ['/data.json','/app.js','/api/preflight','/cases/','/handoff/','/.git/config']){
    const response=await get(pathname);
    assert.equal(response.status(),404,`Unpublished path must return 404: ${pathname}`);
  }
  report.checks.push('Exact release bytes and all public assets verified; nonpublic routes return 404');
  const context=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});
  if (localSite) await routeBuiltSite(context, new URL(base).origin, localSite);
  const page=await context.newPage();
  page.on('pageerror',e=>report.errors.push(e.message));
  page.on('requestfailed',r=>report.failedRequests.push(r.url()));
  page.on('request',r=>{const url=new URL(r.url());if(url.protocol.startsWith('http')&&url.origin!==new URL(base).origin)report.externalRequests.push(r.url());});
  // Landing page at the site root: loaded anatomy plate and exactly one deep link per lesson.
  await page.goto(new URL('/',base).href);
  assert.equal(await page.title(),'Hodos · Neuroanatomy coursebook for residents');
  assert.equal(await page.locator('[data-hero] img').count(),1);
  await page.waitForFunction(()=>{
    const img=document.querySelector('[data-hero] img');
    return img?.complete&&img.naturalWidth>0;
  });
  assert.equal(await page.locator('#open').getAttribute('href'),'./atlas?lesson=evidence-classes');
  assert.equal(await page.locator('#open').innerText(),'Start lesson 01');
  const lessonLinks=await page.locator('[data-lessons] a').evaluateAll(links=>links.map(a=>new URL(a.href).searchParams.get('lesson')));
  assert.deepEqual([...lessonLinks].sort(),[...LESSONS].map(lesson=>lesson.id).sort(),'Landing links one lesson each; display order is the landing\'s own');
  assert.equal(new Set(await page.locator('a[href*="?lesson="]').evaluateAll(as=>as.map(a=>new URL(a.href).searchParams.get('lesson')))).size,20);
  assert.match(await page.locator('.creator-credit').innerText(),/Created by Dr\. Erion de Andrade/);
  const lessonsIndex=await get('/lessons');
  assert.equal(lessonsIndex.status(),200);
  assert.equal(new Set((await lessonsIndex.text()).match(/href="\/lessons\/[a-z0-9-]+"/g)||[]).size,20);
  for(const lesson of LESSONS){
    const lessonPage=await get(`/lessons/${lesson.id}`);
    assert.equal(lessonPage.status(),200,`Static lesson route: ${lesson.id}`);
    const lessonHTML=await lessonPage.text();
    assert(lessonHTML.includes(`<h1>${lesson.title.replaceAll('&','&amp;')}</h1>`),`Static lesson heading: ${lesson.id}`);
  }
  for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
    await page.setViewportSize(viewport);
    await page.evaluate(()=>document.fonts.ready);
    // Scroll each lazy frame into view before making a full-page review artifact.
    for(const img of await page.locator('main img').all()){
      await img.scrollIntoViewIfNeeded();
      await img.evaluate(el=>el.decode());
    }
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.screenshot({path:`${out}/hodos-landing-${viewport.width}-viewport.png`});
    await page.screenshot({path:`${out}/hodos-landing-${viewport.width}.png`,fullPage:true});
  }
  report.landingLayouts=[];
  for(const width of [320,375,414,768,1024,1440]){
    await page.setViewportSize({width,height:900});
    const layout=await page.evaluate(()=>({
      width:document.documentElement.clientWidth,
      scrollWidth:document.documentElement.scrollWidth,
      wrappedLinks:[...document.querySelectorAll('a.cta,nav a,footer a')]
        .filter(a=>a.getClientRects().length>1).map(a=>a.textContent.trim()),
      wrappedText:[...document.querySelectorAll('a.cta,nav a,footer a')].filter(a=>{
        const range=document.createRange();range.selectNodeContents(a);
        return new Set([...range.getClientRects()].filter(r=>r.width&&r.height).map(r=>Math.round(r.top))).size>1;
      }).map(a=>a.textContent.trim()),
    }));
    assert(layout.scrollWidth<=layout.width,`Landing horizontal overflow at ${width}`);
    assert.deepEqual(layout.wrappedLinks,[],`Fragmented clickable links at ${width}`);
    assert.deepEqual(layout.wrappedText,[],`Wrapped clickable text at ${width}`);
    report.landingLayouts.push(layout);
  }
  await page.setViewportSize({width:1440,height:900});
  report.checks.push('Landing page at / with a loaded hero plate, twenty lesson links, loaded lazy frames, desktop/phone screenshots and six overflow/wrap checks');
  await page.goto(new URL('/atlas?test=1',base).href);
  await page.waitForFunction(()=>window.__atlasTest?.ready,null,{timeout:45000});
  assert.equal(await page.title(),'Hodos · The atlas and lessons');
  assert.equal(await page.locator('.curriculum-row').count(),LESSONS.length);
  assert(await page.locator('#atlasCanvas>canvas').isVisible());
  assert.equal(await page.locator('.corridor-labels').count(),0,'the ordinary atlas does not instantiate the optional MIPS overlay');
  const creator=page.locator('.creator-credit');
  assert.match(await creator.innerText(),/Created by Dr\. Erion de Andrade/);
  assert.equal(await creator.locator('a').getAttribute('href'),'https://www.dreriondeandrade.com.br/');
  assert.equal(await page.getByRole('link',{name:'Case reconstruction',exact:true}).count(),0);
  for(const lesson of LESSONS){
    if (await page.locator('#lessonSyllabus').count() && !(await page.locator('#lessonSyllabus').evaluate(el => el.open))) await page.locator('#lessonSyllabus > summary').click();
    await page.locator(`#lessonStart-${lesson.id}`).click();
    assert(await page.locator('.lesson-case').isVisible());
    await page.locator('#lessonNext').click();
    assert.equal(await page.evaluate(()=>window.__atlasTest.learningPhase),'orient');
    assert.equal(await page.locator('#lessonCurrentTitle').innerText(),lesson.steps[0].title);
    await page.locator('#lessonNext').click();
    assert.equal(await page.evaluate(()=>window.__atlasTest.learningPhase),'compare');
    await page.locator('#lessonNext').click();
    assert.equal(await page.evaluate(()=>window.__atlasTest.learningPhase),'explain');
    await page.locator('#lessonAnswer>summary').click();
    assert.equal(await page.locator('#lessonAnswer>p').innerText(),lesson.steps[0].answer);
    report.lessons.push(lesson.id);
    await page.locator('#learnHome').click();
  }
  for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
    await page.setViewportSize(viewport);
    await page.evaluate(()=>document.fonts.ready);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow');
    await creator.scrollIntoViewIfNeeded();
    assert(await creator.isVisible());
    await page.screenshot({path:`${out}/hodos-${viewport.width}.png`,fullPage:true});
    report.layouts.push(viewport);
  }
  // One header on every page: same height, one row (wordmark, badge, modes, Sources at 1440; wordmark, badge, Menu at 390), no overflow.
  const headerRoutes=['/','/atlas','/lessons','/lessons/motor-cst','/tracts','/tracts/af','/practice','/testing','/labs/lesion-lab','/labs/awake-sim','/labs/drills','/case-conference','/mips','/connections','/atlas-sources'];
  report.headers=[];
  for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
    await page.setViewportSize(viewport);
    const heights=new Set();
    for(const route of headerRoutes){
      await page.goto(new URL(route,base).href,{waitUntil:'domcontentloaded'});
      const m=await page.evaluate(()=>{
        const header=document.querySelector('.studio-header'),rect=el=>el.getBoundingClientRect();
        const visible=[...header.querySelectorAll('a,button')].filter(el=>el.offsetParent!==null&&rect(el).width>0);
        const links=[...header.querySelectorAll('nav a')].filter(a=>a.offsetParent!==null);
        return {height:Math.round(rect(header).height),tops:new Set(visible.map(el=>Math.round(rect(el).top+rect(el).height/2))).size,
          labels:links.map(a=>a.textContent.trim()),current:[...header.querySelectorAll('[aria-current]')].map(a=>a.textContent.trim()),
          badge:header.querySelector('.draft-badge')?.textContent.trim(),badgeHref:header.querySelector('.draft-badge')?.getAttribute('href'),
          sourcesRight:header.querySelector('.header-sources')?rect(header.querySelector('.header-sources')).right:null,
          overflow:document.documentElement.scrollWidth-innerWidth,menu:getComputedStyle(header.querySelector('.menu-button')).display!=='none'};
      });
      heights.add(m.height);
      assert.equal(m.tops,1,`${route} ${viewport.width}: header controls share one row ${JSON.stringify(m)}`);
      assert(m.overflow<=1,`${route} ${viewport.width}: no horizontal overflow ${JSON.stringify(m)}`);
      assert.equal(m.badge,'Educational draft');assert.match(m.badgeHref,/atlas-sources#draft$/);
      if(viewport.width>=1440){assert.deepEqual(m.labels,['Lessons','Atlas','Tracts','Practice']);assert(m.sourcesRight>=viewport.width-60,`${route}: Sources sits at the right`);}
      else assert(m.menu,`${route}: phones fold the modes behind Menu`);
      report.headers.push({route,viewport:viewport.width,height:m.height,current:m.current});
    }
    assert.equal(heights.size,1,`header height is identical on every page at ${viewport.width}: ${[...heights]}`);
  }
  await page.setViewportSize({width:390,height:844});
  await page.goto(new URL('/practice',base).href);
  await page.locator('.menu-button').click();
  assert.deepEqual(await page.locator('#siteMenu a').allInnerTexts(),['Lessons','Atlas','Tracts','Practice','Sources']);
  assert.equal(await page.locator('#siteMenu a[aria-current="page"]').innerText(),'Practice');
  report.checks.push('one shared header on 15 routes at 1440 and 390 with one height, one row, a Menu on phones');
  await page.setViewportSize({width:1440,height:900});
  await page.goto(new URL('/lessons',base).href);
  assert.equal(await page.title(),'Lessons · Hodos');
  assert.equal(await page.locator('.lessons-index-list>li').count(),20);
  await page.goto(new URL('/lessons/motor-cst',base).href);
  assert.equal(await page.title(),'Central region & descending motor pathways · Hodos');
  assert.equal(await page.locator('h1').innerText(),'Central region & descending motor pathways');
  assert.equal(await page.locator('details.lesson-explanation[open]').count(),0);
  // The full lesson can exceed the GPU's maximum texture height. Keep the
  // complete page at native resolution by stitching non-overlapping clips.
  const {width,height}=await page.evaluate(()=>({width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight}));
  const lessonImage=new PNG({width,height});
  for(let y=0;y<height;y+=4096){
    const clip={x:0,y,width,height:Math.min(4096,height-y)};
    const tile=PNG.sync.read(await page.screenshot({clip,fullPage:true}));
    PNG.bitblt(tile,lessonImage,0,0,width,clip.height,0,y);
  }
  await writeFile(`${out}/lesson-motor-cst.png`,PNG.sync.write(lessonImage));
  await page.goto(new URL('/atlas-sources.html',base).href);
  assert.match(await page.locator('main .creator-credit').innerText(),/neurosurgeon based in Porto Alegre/);
  assert.equal(await page.getByRole('link',{name:'Professional website'}).getAttribute('href'),'https://www.dreriondeandrade.com.br/');
  assert(await page.getByRole('link',{name:'Amy Sterling, human-brain'}).isVisible());
  assert.equal(await page.getByRole('link',{name:'Third-party notices and software licenses'}).getAttribute('href'),'./THIRD_PARTY_NOTICES.md');
  await page.screenshot({path:`${out}/sources.png`,fullPage:true});
  await page.goto(new URL('/testing',base).href);
  assert.equal(await page.title(),'Testing Guide · Hodos');
  assert.equal(await page.locator('h1').innerText(),'How to test it. Monitoring or mapping.');
  assert.equal(await page.locator('footer a[href="./labs/drills"]').first().getAttribute('href'),'./labs/drills');
  const drillsPage=await get('/labs/drills');
  assert.equal(drillsPage.status(),200);
  assert.match(await drillsPage.text(),/<title>90-Second Puzzles · Hodos<\/title>/);
  assert.deepEqual(report.errors,[]);
  assert.deepEqual(report.failedRequests,[]);
  // Pages can load its RUM beacon and send analytics from published HTTPS builds.
  // Local builds must make zero external requests.
  report.analyticsRequests=report.externalRequests.filter(value=>{
    const url=new URL(value);
    return remoteHttps && url.protocol==='https:' && (
      (url.hostname==='static.cloudflareinsights.com' && /^\/beacon\.min\.js(?:\/v[a-f0-9]+)?$/.test(url.pathname)) ||
      (url.hostname==='cloudflareinsights.com' && url.pathname==='/cdn-cgi/rum')
    );
  });
  assert.deepEqual(report.externalRequests.filter(value=>!report.analyticsRequests.includes(value)),[],'No unexpected external requests');
  report.checks.push('Root coursebook, 20 static lesson routes and JSON-LD pages, 20 lesson openings and phases, creator profile, source attribution, desktop and phone layouts');
  console.log(JSON.stringify({url:base,assets:report.assets.length,lessons:report.lessons.length,layouts:report.layouts.length,errors:report.errors.length}));
}finally{
  await writeFile(`${out}/report.json`,JSON.stringify(report,null,2)+'\n');
  await browser.close();
  await http?.dispose();
}
