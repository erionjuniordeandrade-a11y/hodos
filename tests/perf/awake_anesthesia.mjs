// Run against a built site. Use only public controls: the Anesthesia · Vitals panel,
// one real pointer hit on a simulated frontal speech site, and the exported log.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const arg = key => process.argv.find(a => a.startsWith('--' + key + '='))?.slice(key.length + 3);
const baseURL = arg('url');
assert(baseURL, 'Pass --url=http://127.0.0.1:PORT');
const out = arg('out') || 'output/awake-anesthesia';
await mkdir(out, { recursive: true });
const launch = () => chromium.launch({ args: (arg('gl') || '--use-angle=swiftshader,--enable-unsafe-swiftshader').split(',') });
const site = [437, 495];

async function run(viewport, name, withStimulation) {
  // A fresh browser per layout: in CI the second page of one long-lived browser has stalled twice.
  const browser = await launch();
  const page = await browser.newPage({ baseURL, viewport, reducedMotion: 'reduce' });
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push('console: ' + m.text()));
  page.on('crash', () => errors.push('page crashed'));
  const click = selector => page.locator(selector).click();
  const ask = request => click('[data-anesthesia-request="' + request + '"]');
  const text = id => page.locator('#' + id).innerText();
  const level = value => page.locator('#vitalsBox[data-sedation="' + value + '"]').waitFor();
  try {
    await page.goto('/labs/awake-sim?mode=graded&case=left-insular-opercular&seed=1337', { waitUntil: 'domcontentloaded' });
    await page.locator('#simViewport canvas').waitFor();
    await page.locator('#simViewportStatus').waitFor({ state: 'hidden' });
    await click('.sim-task-item[data-task-id="counting"]');
    await click('#startMappingBtn');
    await page.locator('body[data-stage="CORTICAL_MAPPING"]').waitFor();
    await level('cooperative');
    assert.deepEqual([await text('vitalsMap'), await text('vitalsHr'), await text('vitalsEtco2'), await text('vitalsPain')],
      ['75', '72', '38', '0/10']);
    assert.match(await text('vitalsNote'), /comfortable/i);

    await ask('opioid_bolus');
    await ask('opioid_bolus');
    await level('drowsy');
    assert.match(await text('vitalsNote'), /drowsy/i);
    await page.locator('#vitalsBox').screenshot({ path: out + '/' + name + '-drowsy.png' });

    if (withStimulation) {
      await page.mouse.move(...site);
      await page.mouse.click(...site);
      await page.locator('#responseFeed .sim-feed-text', { hasText: /drowsy from sedation/i }).first().waitFor();
      assert.equal(await page.locator('#deficitClassifier[data-awaiting=true]').count(), 0);
    }

    await ask('opioid_bolus');
    await level('oversedated');
    await page.locator('#vitalsMap[data-alarm="true"]').waitFor();
    assert.match(await text('vitalsMap'), /^\d+ ↓$/);
    assert.ok(parseInt(await text('vitalsMap'), 10) < 65);
    await ask('coach_breathing');
    await page.locator('#simAlertBanner', { hasText: /too sedated/i }).waitFor();
    await ask('vasopressor');
    await page.locator('#vitalsMap[data-alarm="false"]').waitFor();
    await page.screenshot({ path: out + '/' + name + '-oversedated.png' });

    await ask('lighten_sedation');
    await ask('lighten_sedation');
    await level('cooperative');
    const box = await page.locator('#vitalsBox').boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= viewport.width + 1, 'vitals panel fits the viewport');

    if (withStimulation) {
      await page.locator('body[data-sim-state="IDLE"]').waitFor();
      await page.mouse.move(...site);
      await page.mouse.click(...site);
      await page.locator('#deficitClassifier[data-awaiting=true]').waitFor();
    }
    await click('#closeCavityBtn');
    await click('#confirmCloseCavityBtn');
    const [download] = await Promise.all([page.waitForEvent('download'), click('#exportJsonBtn')]);
    const log = JSON.parse(await readFile(await download.path(), 'utf8'));
    assert.deepEqual(log.anesthesia.requests.map(r => r.request), [
      'opioid_bolus', 'opioid_bolus', 'opioid_bolus', 'vasopressor', 'lighten_sedation', 'lighten_sedation',
    ]);
    assert.ok(log.anesthesia.nadirMapMmHg < 65);
    if (withStimulation) {
      const trials = log.timeline.filter(t => t.action === 'COMPLETE_STIMULATION');
      assert.equal(trials.length, 2);
      assert.match(trials[0].summary, /Unreadable task trial/);
      assert.equal(log.anesthesia.confoundedTrials, 1);
    }
    assert.deepEqual(errors, []);
    console.log('Verified anesthesia requests, vitals and exported record at', name);
  } catch (error) {
    await page.screenshot({ path: out + '/' + name + '-failure.png' }).catch(() => {});
    const seen = await page.evaluate(() => {
      const sim = window.__awakeSimTest?.getState();
      return sim && { stage: sim.stage, simState: sim.simState, elapsedSec: sim.elapsedSec, anesthesia: sim.anesthesia };
    }).catch(e => 'state unreadable: ' + e.message);
    console.error('FAILED at', name, JSON.stringify({ errors, seen }));
    throw error;
  } finally {
    await browser.close();
  }
}

await run({ width: 1440, height: 900 }, 'desktop', true);
await run({ width: 390, height: 844 }, 'phone', false);
