// Slow drawing must not turn a five-second observation into a minute of waiting.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const baseURL=process.argv.find(a=>a.startsWith('--url='))?.slice(6);
assert(baseURL,'Pass --url=http://127.0.0.1:PORT');
const browser=await chromium.launch();
try {
  const page=await browser.newPage({baseURL,reducedMotion:'reduce'});
  await page.addInitScript(()=>{
    const frame=window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame=fn=>frame(t=>{
      if (window.slowFrames) setTimeout(()=>fn(performance.now()),450);
      else fn(t);
    });
  });
  await page.goto('/labs/awake-sim?mode=graded&case=left-insular-opercular&seed=1337');
  await page.locator('#simViewport canvas').waitFor();
  await page.locator('#simViewportStatus').waitFor({state:'hidden'});
  await page.locator('.sim-task-item[data-task-id="counting"]').click();
  await page.locator('#startMappingBtn').click();
  await page.locator('body[data-stage="CORTICAL_MAPPING"]').waitFor();
  const elapsed=await page.evaluate(async()=>{
    const elapsedSeconds=()=>window.__awakeSimTest.getState().elapsedSec;
    if (document.querySelector('#hudTimer').textContent !== '0') throw Error('Expected trial count, no countdown');
    window.slowFrames=true;
    const bar=document.querySelector('#pacingBarFill');
    let last=bar.value, paced=0;
    const observe=new MutationObserver(()=>{
      paced+=(bar.value-last+100)%100*4/100;
      last=bar.value;
    });
    observe.observe(bar,{attributes:true,attributeFilter:['value']});
    const before=elapsedSeconds();
    await new Promise(resolve=>setTimeout(resolve,4700));
    observe.disconnect();
    return {clock:elapsedSeconds()-before,paced};
  });
  console.log('Visible simulator seconds during 4.7 seconds of slow frames:',elapsed);
  assert(elapsed.clock>=3&&elapsed.clock<=6,'The simulation clock should track elapsed time at two frames per second');
  assert(elapsed.paced>=3&&elapsed.paced<=6,'The pacing signal should follow the same clock');
} finally {await browser.close();}
