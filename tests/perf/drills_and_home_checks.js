import { verifyPuzzleFeedback } from './drills_feedback_checks.js';
import assert from 'node:assert/strict';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { openBuiltSite, routeBuiltSite } from './built_site.mjs';
import { watch, canvasPng, changedPixels, outputValue, assertNonBlank } from './drills_and_home_utils.js';

export async function verifyDrillsAndHome(host, options = {}) {
const dir = path.resolve(options.dir || 'dist/hodos-next');
const out = path.resolve(options.out || 'output/hodos-next');
assert((await stat(path.join(dir, 'release.json'))).isFile(), `Missing release at ${dir}`);
await mkdir(out, { recursive: true });
const site = await openBuiltSite(dir);
const base = 'http://127.0.0.1';
const report = { dir, out, checks: [], consoleErrors: [], pageErrors: [], failedRequests: [], screenshots: [] };
const context = await host.context().browser().newContext({
  viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true, reducedMotion: 'reduce',
});
await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
await routeBuiltSite(context, base, site);

try {
  const page = await context.newPage();
  page.setDefaultTimeout(45000);
  watch(page, report);
  await page.goto(`${base}/`, { waitUntil: 'networkidle' });
  await page.locator('#heroModeMap').click();
  await page.evaluate(() => window.__heroAtlasTest.ready);
  await page.waitForFunction(() => {
    const debug = window.__heroAtlasTest?.state?.().debug;
    return debug?.ready === true && debug?.spatialIndexReady === true;
  }, null, { timeout: 120000 });
  const heroState = await page.evaluate(() => window.__heroAtlasTest.state().debug);
  assert(heroState.tractCount > 0, 'Hero has no rendered tract bundles');
  assert(heroState.spatialIndexReady, 'Hero has no HCP1065 spatial index');
  assert.equal(await page.locator('#heroAtlasCanvas canvas').count(), 1);
  assertNonBlank(await canvasPng(page, '#heroAtlasCanvas'), 'Homepage 3D brain');
  await page.locator('#heroModeExplore').click();
  await page.locator('#heroPeelRange').evaluate((input) => {
    input.value = '0';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(250);
  const unpeeled = await canvasPng(page, '#heroAtlasCanvas');
  await page.locator('#heroPeelRange').evaluate((input) => {
    input.value = '85';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForFunction(() => window.__heroAtlasTest.state().debug.peel >= 0.84, null, { timeout: 10000 });
  const peeled = await canvasPng(page, '#heroAtlasCanvas');
  const peelDiff = changedPixels(unpeeled, peeled);
  assert(peelDiff > 1000, `Peel 0% to 85% changed only ${peelDiff} pixels`);
  assert.equal(await page.locator('#heroPeelValue').innerText(), '85%');
  await page.locator('#heroPeelRange').evaluate((input) => {
    input.value = '85';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.locator('#heroModeMap').click();
  await page.waitForFunction(() => window.__heroAtlasTest.state().status === 'map');
  const canvasBounds = await page.locator('#heroAtlasCanvas canvas').boundingBox();
  assert(canvasBounds, 'Homepage 3D canvas has no visible bounds');
  await page.mouse.click(canvasBounds.x + canvasBounds.width * 0.52, canvasBounds.y + canvasBounds.height * 0.58);
  await page.waitForFunction(() => !document.querySelector('#heroProbeReadout').hidden);
  const probeState = await page.evaluate(() => window.__heroAtlasTest.state());
  const mapResult = probeState.probeResult;
  assert.equal(mapResult?.outcome, 'positive', 'Canvas DES click did not produce a positive functional readout');
  assert.equal(mapResult.tractId, 'SLF3_L', `Expected the clicked HCP1065 bundle, got ${mapResult?.tractId}`);
  assert(heroState.tractIds.includes(mapResult.tractId), 'DES result did not resolve to an indexed HCP1065 bundle');
  const readout = await page.locator('#heroProbeReadout').innerText();
  assert.match(readout, /Map It.*DES.*HCP1065/i);
  assert.match(readout, /Speech Arrest/i);
  assert(mapResult.tract?.name && readout.includes(mapResult.tract.name), 'DES readout does not name the mapped HCP1065 tract');
  await page.screenshot({ path: path.join(out, 'home-explore-map.png') });
  report.screenshots.push(path.join(out, 'home-explore-map.png'));
  report.checks.push(`Homepage 3D canvas rendered ${heroState.tractCount} tracts. Peel changed ${peelDiff} pixels. A canvas click produced an SLF3_L Speech Arrest readout from the live HCP1065 index.`);

  await page.goto(`${base}/labs/drills`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__drillsTest?.ready === true, null, { timeout: 120000 });
  assert.equal(await page.locator('#puzzleSwitch [data-puzzle]').count(), 6);
  assert.equal(await page.locator('.drills-choice').count(), 4);
  assert.match(await page.locator('#promptTitle').innerText(), /.+/);
  assert.match(await page.locator('#promptEcog').innerText(), /.+/);
  assert.match(await page.locator('#promptUtterance').innerText(), /.+/);
  const practicePromptTitle = await page.locator('#promptTitle').innerText();
  for (let puzzle = 1; puzzle <= 6; puzzle++) {
    await page.locator(`#puzzleSwitch [data-puzzle="${puzzle}"]`).click();
    await page.waitForFunction((number) => window.__drillsTest.state().puzzleNumber === number, puzzle);
    assert.equal(await page.locator('.drills-choice').count(), 4);
    assert((await page.locator('#promptTitle').innerText()).trim().length > 0);
    assert((await page.locator('#promptEcog').innerText()).trim().length > 0);
    assert((await page.locator('#promptUtterance').innerText()).trim().length > 0);
    if (puzzle === 1 || puzzle === 3) {
      assert.doesNotMatch(await page.locator('#promptPanel').innerText(), /4\.5\s*mm/i,
        `Puzzle ${puzzle} prompt unexpectedly includes a 4.5 mm premise`);
    }
    assert.equal(await page.locator('.drills-choice-detail').count(), 0, `Practice puzzle ${puzzle} must not argue one option before the answer`);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const layout = await page.evaluate(() => ({
        pageWidth: document.documentElement.scrollWidth,
        viewportWidth: document.documentElement.clientWidth,
        choices: [...document.querySelectorAll('.drills-choice')].map((button) => ({
          width: button.getBoundingClientRect().width,
          right: button.getBoundingClientRect().right,
          clipped: [...button.querySelectorAll('.drills-choice-label,.drills-choice-detail')]
            .some((part) => part.scrollWidth > part.clientWidth + 1),
        })),
      }));
      assert(layout.pageWidth <= layout.viewportWidth + 1, `Puzzle ${puzzle} page overflows at ${width}px`);
      assert(layout.choices.every((choice) => choice.width > 0 && choice.right <= width + 1 && !choice.clipped),
        `Puzzle ${puzzle} choice text is clipped at ${width}px: ${JSON.stringify(layout.choices)}`);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('#puzzleSwitch [data-puzzle="1"]').click();
  await page.waitForFunction(() => window.__drillsTest.state().puzzleNumber === 1);
  await page.waitForTimeout(300);
  assertNonBlank(await canvasPng(page, '#drillsCanvas'), 'Puzzle prompt viewport');
  await page.screenshot({ path: path.join(out, 'drills-puzzle1-prompt.png') });
  report.screenshots.push(path.join(out, 'drills-puzzle1-prompt.png'));

  await page.keyboard.press('1');
  await page.waitForFunction(() => document.querySelector('#revealPanel')?.hidden === false);
  assert.match(await outputValue(page, '#scoreYou'), /^\d\.\d{2}$/);
  assert.equal(await outputValue(page, '#scoreOracle'), '1.00');
  const completedPracticePuzzles = await page.locator('#puzzleSwitch [data-done]').evaluateAll((buttons) => buttons.map((button) => button.dataset.puzzle));
  assert.deepEqual(completedPracticePuzzles, ['1'], 'Practice choice must mark only puzzle 1 complete');
  assert((await page.locator('#day7Text').innerText()).trim().length > 0, 'Day 7 outcome is missing');
  assert((await page.locator('#month6Text').innerText()).trim().length > 0, 'Month 6 outcome is missing');
  assert.equal(await page.locator('#day7Text').evaluate((element) => element.parentElement.querySelector('h4')?.textContent.trim()), 'Day 7');
  assert.equal(await page.locator('#month6Text').evaluate((element) => element.parentElement.querySelector('h4')?.textContent.trim()), 'Month 6');
  assert.doesNotMatch(await page.locator('#revealPanel').innerText(), /\d+%/, 'Never present synthetic outcome probabilities as case feedback');
  assert.match(await page.locator('#evidenceLink').getAttribute('href'), /^https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/\d+\/$/);
  assert.equal(await page.locator('#tractLink').getAttribute('href'), '/tracts/ifof');
  const practiceChoiceOrder = await page.locator('.drills-choice').evaluateAll((buttons) => buttons.map((button) => ({
    id: button.dataset.choice,
    label: button.querySelector('.drills-choice-label')?.textContent.trim(),
  })));
  assert.equal(practiceChoiceOrder.length, 4);
  const revealed = await canvasPng(page, '#drillsCanvas');
  assertNonBlank(revealed, 'Puzzle reveal viewport');
  const revealDebug = await page.evaluate(() => window.__drillsTest.viewportDebug());
  assert(revealDebug.revealed, 'The 3D viewport did not enter reveal mode');
  assert(revealDebug.visiblePatientTracts?.length > 0, 'The reveal has no patient shifted tract');
  assert(revealDebug.ghostVisible && revealDebug.patientVisible, 'The 3D reveal must show both group atlas and shifted patient tracts');
  assert(revealDebug.glassMix > 0, 'The 3D viewport did not blend into the Fresnel glass reveal');
  await page.screenshot({ path: path.join(out, 'drills-puzzle1-reveal.png') });
  report.screenshots.push(path.join(out, 'drills-puzzle1-reveal.png'));

  const preSculpt = await canvasPng(page, '#drillsCanvas');
  const priorRisk = await page.locator('#sculptRisk').innerText();
  const priorDay7 = await page.locator('#day7Text').innerText();
  const priorMonth6 = await page.locator('#month6Text').innerText();
  await page.locator('#sculptDepthRange').evaluate((input) => {
    input.value = '10';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForFunction(() => document.querySelector('#sculptDepthValue')?.textContent.includes('10'));
  const postSculpt = await canvasPng(page, '#drillsCanvas');
  const cavityDiff = changedPixels(preSculpt, postSculpt);
  assert(cavityDiff > 100, `Sculptor changed only ${cavityDiff} cavity pixels`);
  assert.notEqual(await page.locator('#sculptRisk').innerText(), priorRisk, 'Sculptor did not update risk');
  assert.equal(await page.locator('#day7Text').innerText(), priorDay7, 'The geometry slider rewrote the Day 7 vignette');
  assert.equal(await page.locator('#month6Text').innerText(), priorMonth6, 'The geometry slider rewrote the Month 6 vignette');
  assert.doesNotMatch(await page.locator('#geometryPanel').innerText(), /\d+%/, 'Geometry must not predict deficits');
  assert.match(await page.locator('#sculptRisk').innerText(), /Sphere radius 20.0 mm/);
  report.checks.push(`Puzzle 1 revealed feedback and fictional follow-up. Moving the radius changed ${cavityDiff} pixels and the geometric readout without inventing clinical risks.`);

  await page.locator('#openQrBtn').click();
  await page.locator('#qrDialog[open]').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#qrSvgHost svg').count(), 1, 'Tumor Board QR did not render inline SVG');
  const canonicalQrUrl = new URL(await page.locator('#qrUrlText').innerText());
  assert.equal(canonicalQrUrl.origin, 'https://hodosatlas.com');
  assert.equal(canonicalQrUrl.pathname, '/labs/drills');
  assert.equal(canonicalQrUrl.searchParams.get('puzzle'), '1');
  assert.match(canonicalQrUrl.searchParams.get('seed') || '', /^\d{1,10}$/);
  assert.equal(canonicalQrUrl.searchParams.get('mode'), 'conference');
  await page.screenshot({ path: path.join(out, 'drills-qr-benchmark.png') });
  report.screenshots.push(path.join(out, 'drills-qr-benchmark.png'));
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  await page.locator('#copyQrLinkBtn').click();
  await page.waitForFunction(() => /copied/i.test(document.querySelector('#qrCopyStatus')?.textContent || ''));
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), canonicalQrUrl.href);
  report.checks.push('Tumor Board QR rendered an inline SVG and copied its deterministic challenge link.');
  await page.locator('#closeQrBtn').click();
  await page.locator('#qrDialog[open]').waitFor({ state: 'hidden' });

  await verifyPuzzleFeedback(page, report);

  await page.locator('#trainingLevelSelect').selectOption('senior-resident');
  await page.locator('#benchmarkModeBtn').click();
  for (let puzzle = 1; puzzle <= 6; puzzle++) {
    await page.waitForFunction((number) => {
      const state = window.__drillsTest.state();
      return state.mode === 'benchmark' && state.puzzleNumber === number && document.querySelector('#promptPanel')?.hidden === false;
    }, puzzle);
    assert.equal(await page.locator('.drills-choice').count(), 4, `Blind puzzle ${puzzle} must show four choices`);
    assert.equal(await page.locator('.drills-choice-detail').count(), 0, `Blind puzzle ${puzzle} exposed a pedagogical rationale`);
    if (puzzle === 6) assert.equal(await page.locator('#promptTitle').innerText(), 'Left posterior temporal, arcuate fasciculus', 'Blind Puzzle 6 title must expose only its corridor');
    await page.keyboard.press(String((puzzle % 4) + 1));
    if (puzzle < 6) {
      await page.waitForFunction((number) => {
        const state = window.__drillsTest.state();
        return state.puzzleNumber === number + 1 && document.querySelector('#promptPanel')?.hidden === false;
      }, puzzle);
    }
  }
  await page.locator('#benchmarkPanel:not([hidden])').waitFor({ state: 'visible', timeout: 30000 });
  assert.match(await outputValue(page, '#benchYou'), /^\d\.\d{2}$/);
  assert.equal(await outputValue(page, '#benchOracle'), '1.00');
  assert.equal(await outputValue(page, '#benchInfo'), '0.76');
  assert.equal(await outputValue(page, '#benchAtlas'), '0.00');
  assert.equal(await page.locator('#benchmarkRows li').count(), 6);
  const miss = page.locator('#benchmarkRows details').filter({ hasText: 'Preferred response' }).first();
  await miss.locator('summary').click();
  assert.match(await miss.innerText(), /Your choice/);
  assert.match(await miss.locator('a').getAttribute('href'), /mode=practice/);
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#exportBenchmarkBtn').click();
  const download = await downloadPromise;
  const benchmarkPath = path.join(out, 'hodos-bench.json');
  await download.saveAs(benchmarkPath);
  const exported = JSON.parse(await readFile(benchmarkPath, 'utf8'));
  assert.equal(exported.trainingLevel, 'senior-resident', 'Benchmark export lost the selected training level');
  assert(Array.isArray(exported.perPuzzle) && exported.perPuzzle.length === 6, 'Benchmark export lacks six puzzle rows');
  assert(exported.perPuzzle.every((row) => row.answered && Number.isFinite(row.normalizedScore)), 'Benchmark export has a missing decision or invalid score');
  const exportedMean = exported.perPuzzle.reduce((sum, row) => sum + row.normalizedScore, 0) / 6;
  assert(Math.abs(exported.meanNormalizedScore - exportedMean) < 0.001, 'Benchmark export score does not match its per-puzzle rows');
  report.checks.push('Hodos-Bench completed six blind choices, displayed all reference scores, and exported valid six-row JSON.');

  const publicPage = await context.newPage();
  watch(publicPage, report);
  await routeBuiltSite(context, 'https://hodosatlas.com', site);
  await publicPage.goto('https://hodosatlas.com/', { waitUntil: 'networkidle' });
  await publicPage.locator('#heroModeExplore').click();
  await publicPage.locator('#heroAtlasCanvas canvas').waitFor({ state: 'visible', timeout: 120000 });
  await publicPage.waitForTimeout(500);
  assertNonBlank(await canvasPng(publicPage, '#heroAtlasCanvas'), 'Public-host Explore canvas');
  assert.equal(await publicPage.evaluate(() => window.__heroAtlasTest), undefined, 'Hero test hook leaked to the public hostname');
  await publicPage.goto(canonicalQrUrl.href, { waitUntil: 'networkidle' });
  await publicPage.locator('#drillsCanvas canvas').waitFor({ state: 'visible', timeout: 120000 });
  await publicPage.waitForTimeout(300);
  assert.equal(await publicPage.evaluate(() => window.__drillsTest), undefined, 'Drills test hook leaked to the public hostname');
  assert.equal(await publicPage.locator('body').getAttribute('data-mode'), 'conference', 'Copied QR challenge did not restore conference mode');
  assert.equal(await publicPage.locator('body').getAttribute('data-phase'), 'prompt');
  assert.equal(await publicPage.locator('#promptPanel').isVisible(), true);
  assert.equal(await publicPage.locator('#promptTitle').innerText(), practicePromptTitle, 'Conference URL did not restore the original Puzzle 1 title');
  const publicChoiceOrder = await publicPage.locator('.drills-choice').evaluateAll((buttons) => buttons.map((button) => ({
    id: button.dataset.choice,
    label: button.querySelector('.drills-choice-label')?.textContent.trim(),
  })));
  assert.deepEqual(publicChoiceOrder, practiceChoiceOrder, 'Conference link changed the seeded choice order');
  const publicTitle = await publicPage.locator('#promptTitle').innerText();
  assert.match(publicTitle, /Silent Negative Map/, 'Conference URL did not restore Puzzle 1');
  await publicPage.locator('.drills-choice').nth(0).click();
  await publicPage.locator('#revealPanel:not([hidden])').waitFor({ state: 'visible' });
  report.checks.push('Both localhost-only hooks are absent on the public hostname. The canonical QR link restored Puzzle 1 conference mode, preserved ordered choices, and accepted a choice.');
  assert.deepEqual(report.pageErrors, [], `Page errors: ${report.pageErrors.join('; ')}`);
  assert.deepEqual(report.consoleErrors, [], `Console errors: ${report.consoleErrors.join('; ')}`);
  assert.deepEqual(report.failedRequests, [], `Failed requests: ${report.failedRequests.join('; ')}`);
  report.passed = true;
} catch (error) {
  report.failure = error.stack || String(error);
} finally {
  await context.close();
  report.pageErrors = [...new Set(report.pageErrors)];
  report.consoleErrors = [...new Set(report.consoleErrors)];
  report.failedRequests = [...new Set(report.failedRequests)];
  await writeFile(path.join(out, 'drills-and-home-report.json'), JSON.stringify(report, null, 2) + '\n');
  report.summary = { passed: report.passed, checks: report.checks.length, screenshots: report.screenshots, errors: report.pageErrors.length + report.consoleErrors.length + report.failedRequests.length, failure: report.failure };
}
return report;
}
