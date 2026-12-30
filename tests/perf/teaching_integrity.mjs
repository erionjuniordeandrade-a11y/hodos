// Exercise the actual renderer, deep links, reference lookups and persisted progress.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {KLINGLER_STRATA} from '../../viewer/klingler_dissection.js';
import {LESSONS} from '../../viewer/lesson_content.js';

const arg = key => process.argv.find(a => a.startsWith('--'+key+'='))?.slice(key.length+3);
const baseURL = arg('url'), out = arg('out') || 'output/teaching-integrity';
assert(baseURL,'Pass --url=http://127.0.0.1:PORT');
await mkdir(out,{recursive:true});
const browser = await chromium.launch();
const errors = [];
async function openPage(width) {
  const page = await browser.newPage({baseURL,viewport:{width,height:844},reducedMotion:'reduce'});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if (r.status()>=400) errors.push(r.status()+' '+r.url());});
  page.setDefaultTimeout(45000);
  return page;
}
const checkWidth = async page => assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),page.url());
try {
  const phone = await openPage(390);
  await phone.goto('/atlas?dissect=2&test=1');
  await phone.waitForSelector('#klinglerHud:not([hidden])');
  if (!await phone.locator('#klinglerNote').isVisible()) await phone.locator('#klinglerMore').click();
  for (const layer of KLINGLER_STRATA) {
    await phone.locator(`[data-klingler-step="${layer.step}"]`).click();
    const link = phone.locator('#klinglerNote a');
    assert(await link.isVisible());
    assert.equal(await link.getAttribute('href'), `https://pubmed.ncbi.nlm.nih.gov/${layer.pmid}/`);
    await checkWidth(phone);
  }
  await phone.goto('/');
  assert.match(await phone.locator('picture img').first().evaluate(el=>el.currentSrc),/story-poster-phone/);
  await phone.fill('#quickLookupInput','insular glioma');
  await phone.locator('#quickSearchResults a[href*="left-insular-glioma"]').first().click();
  await phone.waitForURL('**/practice#left-insular-glioma');
  await checkWidth(phone);
  const study=phone.locator('#left-insular-glioma');
  await study.scrollIntoViewIfNeeded();
  await phone.screenshot({path:out+'/practice.jpg'});
  assert(await study.locator('img').evaluate(el=>el.naturalWidth>0));
  await study.locator('a[href*="testing"]').click();
  await phone.waitForURL('**/testing?*');
  await phone.waitForSelector('#targetList button');
  assert.equal(await phone.inputValue('#targetSearch'),'left insular glioma');
  assert(await phone.locator('#targetList button').count()>=5);
  for(const q of ['BAEP','CN VIII','D-wave']) {
    await phone.fill('#targetSearch',q);
    const card=phone.locator('#monitoringReference');
    assert(await card.isVisible(),q);
    assert.match(await card.innerText(),q==='D-wave'?/Corticospinal/:/Auditory/);
    await checkWidth(phone);
  }
  await phone.fill('#targetSearch','Broca');
  assert(await phone.locator('#monitoringReference').isHidden());
  assert(await phone.locator('#targetList button').first().isVisible());
  const pdf=await phone.pdf({format:'A4'});
  const pages=pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length;
  console.log('Testing Guide A4 pages',pages);
  assert(pages>0 && pages<=4,'Print the selected card only');
  await phone.goto('/atlas?lesson=insular-floor&step=1&test=1');
  await phone.waitForFunction(()=>window.__atlasTest?.ready);
  await phone.waitForSelector('#lessonBundleKey span');
  assert.match(await phone.innerText('#lessonBundleKey'),/IFOF/);
  await checkWidth(phone);
  await phone.screenshot({path:out+'/insular.jpg'});
  await phone.close();
  console.log('Phone study path, testing references and colour key passed.');
  const page=await openPage(1440);
  await page.goto('/atlas?lesson=evidence-classes&test=1');
  await page.waitForFunction(()=>window.__atlasTest?.ready);
  let compared=0;
  for(const {id,steps} of LESSONS){
    await page.selectOption('#lessonSelect',id);
    // Each navigation re-renders the panel. Resolve every button afresh and
    // wait for a painted frame before measuring the live camera.
    const count=await page.evaluate(async n=>{
      const stepFrame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const click=id=>document.getElementById(id).click();
      for(let i=0;i<n;i++){
        click('lessonStep-'+i);
        await stepFrame();
        const a=window.__atlasTest;
        click('phase-compare');
        await stepFrame();
        const b=window.__atlasTest;
        if(a.learningPhase!=='orient'||b.learningPhase!=='compare'||a.lesson.step!==i||b.lesson.step!==i||
            a.view===b.view||Math.hypot(...a.camera.map((x,j)=>x-b.camera[j]))<1e-3||b.tractError){
          throw Error(JSON.stringify({id:a.lesson.lessonId,i,from:a.view,to:b.view,error:b.tractError}));
        }
        click('phase-explain');
        if(window.__atlasTest.learningPhase!=='explain') throw Error('Explain unavailable');
      }
      return n;
    },steps.length);
    compared+=count;
    console.log(id,count);
  }
  assert.equal(compared,LESSONS.reduce((sum,l)=>sum+l.steps.length,0));
  await page.goto('/atlas?lesson=evidence-classes&step=3&phase=explain&test=1');
  await page.waitForFunction(()=>window.__atlasTest?.ready);
  await page.locator('#lessonNext').click();
  await page.locator('#lessonReview').click();
  await page.goto('/');
  assert.match(await page.innerText('#resumeTitle'),/1 reviewed/);
  assert.match(await page.getAttribute('#open','href'),/lesson=sampling-support/);
  assert.deepEqual(errors,[]);
  console.log('Compared',compared,'relationships across',LESSONS.length,'lessons. Reviewed and resumed.');
} finally {
  await browser.close();
}
