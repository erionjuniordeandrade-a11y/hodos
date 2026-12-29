// Run against a built site. Use only public controls: the case and variant pickers,
// the pre-op card, the vitals panel and the exported log.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const arg = key => process.argv.find(a => a.startsWith('--' + key + '='))?.slice(key.length + 3);
const baseURL = arg('url');
assert(baseURL, 'Pass --url=http://127.0.0.1:PORT');
const out = arg('out') || 'output/awake-case-variants';
await mkdir(out, { recursive: true });
const launch = () => chromium.launch({ args: (arg('gl') || '--use-angle=swiftshader,--enable-unsafe-swiftshader').split(',') });

async function run(viewport, name) {
  // A fresh browser per layout: in CI the second page of one long-lived browser has stalled twice.
  const browser = await launch();
  const page = await browser.newPage({ baseURL, viewport, reducedMotion: 'reduce' });
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push('console: ' + m.text()));
  const text = id => page.locator('#' + id).innerText();
  const pick = variant => page.locator('#variantSelect').selectOption(variant);
  try {
    await page.goto('/labs/awake-sim?mode=graded&case=left-insular-opercular&seed=1337', { waitUntil: 'domcontentloaded' });
    await page.locator('#simViewport canvas').waitFor();
    await page.locator('#simViewportStatus').waitFor({ state: 'hidden' });
    assert.deepEqual(await page.locator('#variantSelect option').allInnerTexts(),
      ['Low-grade', 'High-grade', 'Redo']);
    assert.equal(await page.locator('#variantSelect').inputValue(), 'primary_lgg');
    assert.doesNotMatch(await text('caseVignette'), /Baseline deficit/);
    const baseTitle = await text('preopTitle');

    await pick('redo');
    await page.locator('#preopTitle', { hasText: /Redo/ }).waitFor();
    assert.match(await text('caseVignette'), /second operation/);
    assert.match(await text('caseVignette'), /Baseline deficit: occasional errors/);
    assert.doesNotMatch(await text('caseVignette'), /%|year-old/);
    await page.screenshot({ path: out + '/' + name + '-redo-preop.png' });

    await pick('hgg');
    await page.locator('#preopTitle', { hasText: /High-Grade/ }).waitFor();
    assert.match(await text('caseVignette'), /^Fictional teaching case.*necrotic core/s);
    assert.match(await text('caseVignette'), /Baseline deficit: occasional errors/);
    assert.doesNotMatch(await text('caseVignette'), /%|year-old/);
    await page.screenshot({ path: out + '/' + name + '-hgg-preop.png' });

    await page.locator('#scenarioSelect').selectOption('right-parietal');
    await page.locator('#preopTitle', { hasText: /High-Grade/ }).waitFor();
    assert.equal(await page.locator('#variantSelect').inputValue(), 'hgg', 'the variant survives a change of anatomy');
    await pick('primary_lgg');
    await page.locator('#scenarioSelect').selectOption('left-insular-opercular');
    await page.locator('#preopTitle', { hasText: baseTitle }).waitFor();
    await pick('hgg');
    await page.locator('#preopTitle', { hasText: /High-Grade/ }).waitFor();

    await page.locator('.sim-task-item[data-task-id="counting"]').click();
    await page.locator('#startMappingBtn').click();
    await page.locator('body[data-stage="CORTICAL_MAPPING"]').waitFor();
    assert.equal(await page.locator('#variantSelect').isDisabled(), true);
    const box = await page.locator('#variantSelect').boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= viewport.width + 1, 'variant picker fits the viewport');
    if (name === 'phone') {
      const brain = page.locator('#simViewport canvas');
      const response = page.locator('#responseFeed .sim-feed-text');
      assert.equal(await response.count(), 0);
      await brain.focus();
      await page.keyboard.press('ArrowRight');
      const cursor = await page.locator('.sim-aim[data-inside="true"]').boundingBox();
      const field = await brain.boundingBox();
      assert.ok(cursor.x + cursor.width / 2 > field.x + field.width / 2, 'arrow moves the cursor right');
      await page.keyboard.press('Enter');
      await response.waitFor({ timeout: 120000 });
      for (const element of [brain, page.locator('#stimAmplitudeUp'), response]) {
        const bounds = await element.boundingBox();
        assert.ok(bounds.y >= -1 && bounds.y + bounds.height <= viewport.height + 1,
          element + ' must fit alongside the other mapping controls without scrolling');
      }
      await page.locator('#stimAmplitudeUp').click();
      assert.equal(await text('stimAmplitudeVal'), '2.0 mA');
      await page.locator('#stimAmplitudeDown').click();
    }
    // Edema: two opioid boluses raise EtCO2 enough to bulge this brain.
    for (let i = 0; i < 2; i++) await page.locator('[data-anesthesia-request="opioid_bolus"]').click();
    await page.locator('#hudBrainShiftNote', { hasText: /edema/ }).waitFor({ state: 'attached', timeout: 180000 });
    await page.screenshot({ path: out + '/' + name + '-hgg-mapping.png' });

    await page.locator('#closeCavityBtn').click();
    await page.locator('#confirmCloseCavityBtn').click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#exportJsonBtn').click()]);
    const log = JSON.parse(await readFile(await download.path(), 'utf8'));
    assert.equal(log.caseVariant, 'hgg');
    assert.match(log.scenarioTitle, /High-Grade/);
    assert.deepEqual(errors, []);
    console.log('Verified case variants at', name);
  } catch (error) {
    await page.screenshot({ path: out + '/' + name + '-failure.png' }).catch(() => {});
    console.error('FAILED at', name, JSON.stringify({ errors }));
    throw error;
  } finally {
    await browser.close();
  }
}

await run({ width: 1440, height: 900 }, 'desktop');
await run({ width: 390, height: 844 }, 'phone');
