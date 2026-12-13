// Stage 3 (Subcortical Resection + Brain Shift + MEP) & Stage 4 (Debrief + Replay + Print/JSON) E2E assertions.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  nextFrames,
  setRangeValue,
  sleep,
  triggerAfterdischarge,
} from './awake_sim_helpers.mjs';

export async function verifySubcorticalAndDebrief(page, { scenario, slf3Site, cstSite, base, out, report, captureWindowScreenshot }) {
  // 4. Stage 3 (Subcortical Resection)
  await page.locator('#advanceStageBtn').click();
  await page.waitForFunction(() => window.__awakeSimTest.stage === 'SUBCORTICAL_RESECTION');

  await page.locator('#simMain').focus();
  for (const [key, tool] of [['1', 'bipolar'], ['2', 'monopolar'], ['3', 'aspirator'], ['4', 'tag']]) {
    await page.keyboard.press(key);
    assert.equal(await page.evaluate(() => window.__awakeSimTest.getState().tool), tool);
  }

  // 4a. Monopolar HF CST current-distance rule (1 mA ≈ 1 mm, cathodal subcortical, 0–20.0 mA range)
  await page.locator('.sim-tool-btn[data-tool="monopolar"]').click();
  await page.locator('#stimModeTaniguchi').click();
  assert.equal(await page.locator('#stimAmplitude').getAttribute('max'), '20', 'HF Train-of-5 must allow up to 20.0 mA');
  assert.equal(await page.locator('#stimPulseWidth').inputValue(), '500', 'HF Train-of-5 must auto-set 0.5 ms (500 µs)');
  assert(await page.locator('#stimPulseWidth').isDisabled(), 'HF pulse width is fixed at 0.5 ms in the console');
  assert.equal(
    await page.locator('#stimPolarityCathodal').getAttribute('aria-pressed'),
    'true',
    'Subcortical HF Train-of-5 must auto-select Cathodal (−) polarity',
  );
  assert.match(await page.locator('#stimModeHint').innerText(), /cathodal.*CST|PLIC/i);
  const isiSelect = page.locator('#stimIsi');
  assert.equal(await isiSelect.inputValue(), '4');
  await isiSelect.selectOption('2');
  assert.match(await page.locator('#stimModeHint').innerText(), /ISI 2 ms \(500 Hz\)/);
  const viewport = page.viewportSize();
  for (const size of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    await nextFrames(page);
    const fits = await isiSelect.evaluate((select) => {
      const control = select.getBoundingClientRect();
      const row = select.parentElement.getBoundingClientRect();
      return control.width > 0 && control.right <= row.right + 1 && control.right <= innerWidth + 1;
    });
    assert(fits, `HF ISI control must fit at ${size.width} × ${size.height}`);
  }
  await page.setViewportSize(viewport);
  await page.locator('#activeTaskSelect').selectOption('double_task');

  const cstProbePoint = [cstSite.point[0] - 4.5, cstSite.point[1], cstSite.point[2]];
  await setRangeValue(page, '#stimAmplitude', 1.5);
  await page.evaluate(
    (pt) => window.__awakeSimTest.simulateClickAtWorldPoint(pt, { durationSec: 2.0, surface: 'subcortical' }),
    cstProbePoint,
  );
  const lowMepState = await page.evaluate(() => window.__awakeSimTest.getState());
  assert(lowMepState.lastStimResult?.mepReadout, 'Expected monopolar HF MEP readout');
  const distToCst = lowMepState.lastStimResult.mepReadout.minDistanceMm;
  assert.equal(
    lowMepState.lastStimResult.mepReadout.mepTriggered,
    false,
    `Expected negative MEP at 1.5 mA when CST distance is ${distToCst} mm`,
  );
  if (lowMepState.simState === 'RESPONSE_WINDOW') {
    await page.evaluate(() => window.__awakeSimTest.dispatch({ type: 'FINISH_RESPONSE_WINDOW' }));
  }

  const supraMa = Math.min(10.0, Math.ceil((distToCst + 1.5) * 2) / 2);
  await setRangeValue(page, '#stimAmplitude', supraMa);
  await page.evaluate(
    (pt) => window.__awakeSimTest.simulateClickAtWorldPoint(pt, { durationSec: 2.0, surface: 'subcortical' }),
    cstProbePoint,
  );
  const highMepState = await page.evaluate(() => window.__awakeSimTest.getState());
  assert.equal(
    highMepState.lastStimResult?.mepReadout?.mepTriggered,
    true,
    `Expected positive MEP at ${supraMa} mA for CST distance ${distToCst} mm`,
  );
  assert.equal(highMepState.lastStimResult.deficitType, 'mep_twitch');
  assert(
    highMepState.lastStimResult.adProbability <= 0.04,
    `HF Monopolar AD risk must stay <=0.04 (Raabe/Szelenyi), got ${highMepState.lastStimResult.adProbability}`,
  );
  const topMepMeta = await page.locator('#responseFeed .sim-feed-item .sim-feed-meta').first().innerText();
  assert.match(topMepMeta, /MEP \+.*\d+\.\d ms, \d+ µV/, `Expected MEP + readout in feed meta, got: ${topMepMeta}`);
  assert.doesNotMatch(
    topMepMeta,
    new RegExp(`\\(${distToCst.toFixed(1)} mm\\)`),
    `Graded Mode must hide exact ground-truth CST distance (${distToCst.toFixed(1)} mm), got: ${topMepMeta}`,
  );

  await page.locator('#deficitClassifierChips [data-classify-deficit="mep_twitch"]').click();
  if (highMepState.simState === 'RESPONSE_WINDOW') {
    await page.evaluate(() => window.__awakeSimTest.dispatch({ type: 'FINISH_RESPONSE_WINDOW' }));
  }

  const allFeedText = await page.locator('#responseFeed').innerText();
  assert.doesNotMatch(allFeedText, /\bNaN\b|\bundefined\b/, `Feed must not contain NaN/undefined: ${allFeedText}`);

  // 4b. Wave 4 Zero Silent Transection: aspirating intact cortex outside tumor must NOT damage any tract!
  await page.locator('.sim-tool-btn[data-tool="aspirator"]').click();
  const intactDamageBefore = await page.evaluate(() => JSON.stringify(window.__awakeSimTest.getState().tractDamage));
  const intactResect = await page.evaluate(
    (pt) => window.__awakeSimTest.dispatch({ type: 'RESECT_VOXELS', point3: pt, radiusMm: 5 }),
    slf3Site.point,
  );
  assert.equal(intactResect.event.removedCount, 0, 'Clicking intact cortex far from tumor must remove 0 voxels');
  assert.equal(
    await page.evaluate(() => JSON.stringify(window.__awakeSimTest.getState().tractDamage)),
    intactDamageBefore,
    'Clicking intact cortex with 0 tumor voxels removed must NOT cause silent tract transection',
  );

  // Resection Aspirator -> EoR%, Sunken Cavity, Progressive Brain Shift > 0 mm, Direct Cortical MEP
  const beforeResect = await page.evaluate(() => ({
    eor: window.__awakeSimTest.getState().eorPercent,
    resected: window.__awakeSimTest.getState().resectedVoxelIds.length,
    visible: window.__awakeSimTest.getViewportDebug().visibleVoxelCount,
    coreVoxels: window.__awakeSimTest
      .getScenario()
      .tumor_mesh.voxels.filter((v) => v.zone === 'core')
      .slice(0, 8)
      .map((v) => [v.x, v.y, v.z]),
  }));

  for (const vPt of beforeResect.coreVoxels) {
    await page.evaluate(
      (pt) => window.__awakeSimTest.simulateClickAtWorldPoint(pt, { surface: 'tumor' }),
      vPt,
    );
  }
  await nextFrames(page, 4);

  const afterResect = await page.evaluate(() => ({
    eor: window.__awakeSimTest.getState().eorPercent,
    resected: window.__awakeSimTest.getState().resectedVoxelIds.length,
    visible: window.__awakeSimTest.getViewportDebug().visibleVoxelCount,
    brainShiftMm: window.__awakeSimTest.getState().brainShift.magnitudeMm,
    vpBrainShiftMm: window.__awakeSimTest.getViewportDebug().brainShiftMm,
    monitoring: window.__awakeSimTest.getState().monitoring,
  }));
  assert(afterResect.resected > beforeResect.resected, `Expected voxels resected: ${afterResect.resected}`);
  assert(afterResect.eor > beforeResect.eor, `Expected EoR% to increase: ${afterResect.eor}%`);
  assert(
    afterResect.visible < beforeResect.visible,
    `Expected viewport visibleVoxelCount to decrease: ${beforeResect.visible} -> ${afterResect.visible}`,
  );
  assert.equal(await page.locator('#hudEorVal').innerText(), `${afterResect.eor}%`);
  assert(afterResect.brainShiftMm > 0, `Expected progressive brain shift > 0 mm after resection, got ${afterResect.brainShiftMm}`);
  assert(afterResect.vpBrainShiftMm > 0, `Expected viewport brainShiftMm > 0 mm, got ${afterResect.vpBrainShiftMm}`);
  assert.notEqual(await page.locator('#hudBrainShiftVal').innerText(), '0.0 mm', 'HUD Brain Shift must update > 0.0 mm');
  assert(afterResect.monitoring.mepHistory.length >= 2, 'Continuous MEP history must record resection updates');

  assert.equal(await triggerAfterdischarge(page, slf3Site.point), true, 'Expected AD during subcortical stage for visual proof');
  await sleep(250);

  await captureWindowScreenshot(
    page,
    'awake-sim-03-ad-resection.png',
    'Sunken resection cavity, brain shift, and ECoG afterdischarge alert',
  );

  await page.locator('#coldIrrigationBtn').click();
  await page.evaluate(() => window.__awakeSimTest.dispatch({ type: 'TICK_TIME', deltaSec: 6 }));

  report.checks.push(
    `Stage 3 Subcortical Resection: Monopolar HF CST (${distToCst.toFixed(1)} mm: neg@1.5mA, pos@${supraMa}mA), Aspirator (${afterResect.resected} voxels, EoR ${afterResect.eor}%), Brain Shift (${afterResect.brainShiftMm.toFixed(2)} mm), Continuous MEP (${afterResect.monitoring.mepAmplitudePct}%) verified`,
  );

  // 5. Stage 4 (Debrief): 2-click Close Cavity confirmation -> X-ray reveal, 4+1 Scorecard, 3D Timeline Scrubber, Print Audit, JSON export
  await page.locator('#closeCavityBtn').click();
  assert.equal(await page.evaluate(() => window.__awakeSimTest.stage), 'SUBCORTICAL_RESECTION', '1st click on #closeCavityBtn must arm confirmation');
  await page.locator('#cancelCloseCavityBtn').click();
  assert.equal(await page.evaluate(() => window.__awakeSimTest.stage), 'SUBCORTICAL_RESECTION');
  assert.equal(await page.locator('#confirmCloseCavityBtn').isVisible(), false);
  await page.locator('#closeCavityBtn').click();
  await page.waitForTimeout(4200);
  assert.equal(await page.locator('#cancelCloseCavityBtn').isVisible(), true);
  await page.locator('#confirmCloseCavityBtn').click();
  await page.waitForFunction(() => window.__awakeSimTest.stage === 'DEBRIEF');
  await page.locator('#debriefOverlay').waitFor({ state: 'visible' });
  await nextFrames(page, 8);
  await sleep(350);

  const debriefCheck = await page.evaluate(() => ({
    state: window.__awakeSimTest.getState(),
    vp: window.__awakeSimTest.getViewportDebug(),
    replayFrames: window.__awakeSimTest.getReplayFrames(),
  }));
  assert.equal(debriefCheck.state.xrayVisible, true, 'Debrief must unlock and enable X-ray tracts');
  assert.equal(debriefCheck.vp.xrayVisible, true, 'Viewport X-ray must be visible in Debrief');
  assert.equal(debriefCheck.vp.debriefReveal, true, 'Viewport debrief pial-strip reveal must be active');
  assert.equal(await page.locator('#hemostasisBanner').isVisible(), false, 'Field actions must leave the viewport on closure');

  assert.equal(await page.locator('#debriefScorecard .sim-score-card').count(), 4, 'Expected 4 primary scorecard dimensions');
  const cardTitles = await page.locator('#debriefScorecard .sim-score-name').allInnerTexts();
  assert.deepEqual(cardTitles, [
    'Onco-Functional Balance',
    'Mapping Efficiency',
    'Task Appropriateness',
    'Complication Management',
  ]);
  assert.equal(await page.locator('#debriefDiagnosticScore').isVisible(), true, 'Diagnostic Accuracy card must be visible in Debrief');
  assert.match(await page.locator('#debriefDiagnosticScore').innerText(), /Diagnostic Accuracy/i);
  assert.equal(await page.locator('#debriefFalseNegatives').isVisible(), true, 'False Negative callout must be shown in Debrief');
  assert.equal(
    await page.locator('#debriefTracts .sim-tract-audit-row').count(),
    Object.keys(scenario.tract_thresholds).length,
    'Every scenario tract must appear in HCP1065 ground-truth audit',
  );

  assert.equal(await page.locator('#debriefReplayBar').isVisible(), true, '#debriefReplayBar must be visible');
  assert(debriefCheck.replayFrames.length >= 5, `Expected >=5 replay keyframes, got ${debriefCheck.replayFrames.length}`);
  const scrubTargetIdx = Math.min(3, debriefCheck.replayFrames.length - 1);
  await setRangeValue(page, '#debriefScrubber', scrubTargetIdx);
  await nextFrames(page, 4);
  const scrubbedVp = await page.evaluate(() => window.__awakeSimTest.getViewportDebug());
  assert.equal(scrubbedVp.replayFrameIndex, scrubTargetIdx, 'Scrubbing #debriefScrubber must update viewport replayFrameIndex');
  const replayCaption = await page.locator('#debriefReplayCaption').innerText();
  assert(replayCaption.trim().length > 0, 'Replay caption must describe scrubbed event');

  await page.locator('#debriefPlayBtn').click();
  await sleep(120);
  await page.locator('#debriefPlayBtn').click();
  await page.evaluate(() => window.__awakeSimTest.scrubReplay(null));
  await nextFrames(page, 6);

  assert.equal(await page.locator('#printAuditBtn').isVisible(), true, '#printAuditBtn must be visible');
  await page.evaluate(() => {
    window.__printInvoked = false;
    window.print = () => {
      window.__printInvoked = true;
    };
  });
  await page.locator('#printAuditBtn').click();
  assert.equal(await page.evaluate(() => window.__printInvoked), true, 'Clicking #printAuditBtn must invoke window.print()');

  assert.equal(await page.locator('#patientPanel').isVisible(), false);
  assert.equal(await page.locator('#stimEcogPanel').isVisible(), false);
  const debriefText = await page.locator('#debriefOverlay').innerText();
  assert.doesNotMatch(debriefText, /\bNaN\b|\bundefined\b/, 'Debrief must not contain NaN/undefined');

  await page.locator('#simClinicalDrawer').evaluate(drawer => { drawer.scrollTop = 0; });
  await page.locator('#debriefBody').evaluate((el) => {
    el.scrollTop = 0;
  });
  await captureWindowScreenshot(
    page,
    'clean-04-debrief-xray-1440.png',
    'Debrief X-ray tracts, 3D timeline scrubber, and diagnostic scorecard',
  );

  await page.locator('#toggleDebriefCompact').click();
  assert.equal(await page.locator('#simDrawerToggle').getAttribute('aria-expanded'), 'false');
  assert.equal(await page.locator('#simClinicalDrawer').evaluate(drawer => drawer.inert), true);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'simDrawerToggle');
  await page.locator('#simDrawerToggle').click();
  assert.equal(await page.locator('#simClinicalDrawer').evaluate(drawer => drawer.inert), false);
  assert.equal(await page.locator('#simDrawerToggle').getAttribute('aria-expanded'), 'true');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#exportJsonBtn').click(),
  ]);
  assert.match(download.suggestedFilename(), /^hodos-awake-sim-left-insular-opercular-seed-\d+\.json$/);
  const downloadPath = path.join(out, download.suggestedFilename());
  await download.saveAs(downloadPath);
  const exportedLog = JSON.parse(await readFile(downloadPath, 'utf8'));
  assert.equal(exportedLog.scenarioId, 'left-insular-opercular');
  assert.equal(typeof exportedLog.seed, 'number');
  assert(exportedLog.timeline.length >= 6, `Expected populated timeline, got ${exportedLog.timeline.length}`);
  assert(exportedLog.tags.length >= 1);
  assert(exportedLog.resectedVoxelCount === afterResect.resected);
  assert(exportedLog.eorPercent === afterResect.eor);
  assert(exportedLog.falseNegatives.length >= 1);
  assert(exportedLog.complications.seizures.length >= 1);
  assert(exportedLog.complications.irrigations.length >= 2);
  assert(exportedLog.complications.afterdischarges.length >= 2);
  assert.equal(exportedLog.calibration?.calibrated, true);
  assert(exportedLog.classifications?.length >= 2);
  assert(exportedLog.brainShift?.magnitudeMm > 0);
  assert(exportedLog.monitoring?.mepHistory?.length >= 2);
  assert.equal(exportedLog.monitoring?.modality, 'dMEP_strip');
  assert.equal(typeof exportedLog.debrief?.diagnosticAccuracy?.score, 'number');
  for (const key of ['oncoFunctionalBalance', 'mappingEfficiency', 'taskAppropriateness', 'complicationManagement']) {
    const sc = exportedLog.debrief?.[key]?.score;
    assert(typeof sc === 'number' && sc >= 0 && sc <= 100, `Invalid debrief score for ${key}: ${sc}`);
  }

  report.checks.push(
    `Stage 4 Debrief: X-ray reveal, 4+1 Scorecard (overall ${exportedLog.debrief.overall}/100, diag ${exportedLog.debrief.diagnosticAccuracy.score}/100), 3D Timeline Scrubber (${debriefCheck.replayFrames.length} frames), Print Audit, and Wave 2 JSON export verified`,
  );

  // 6. Practice Mode X-ray toggle, multi-case switch (right-parietal), & awake-window expiry -> auto-DEBRIEF
  await page.locator('#modePractice').click();
  assert.equal(await page.locator('#xrayToggle').isDisabled(), false, 'X-ray toggle must be unlocked in Practice Mode');
  await page.locator('#scenarioSelect').selectOption('right-parietal');
  await page.waitForFunction(
    () => window.__awakeSimTest.scenarioId === 'right-parietal' && window.__awakeSimTest.stage === 'PREOP_BATTERY',
  );
  await page.locator('#xrayToggle').click();
  assert.equal(
    await page.evaluate(() => window.__awakeSimTest.getViewportDebug().xrayVisible),
    true,
    'Practice Mode X-ray toggle updates 3D viewport',
  );
  await page.locator('#startMappingBtn').click();
  await page.waitForFunction(() => window.__awakeSimTest.stage === 'CORTICAL_MAPPING');
  await page.evaluate(() => window.__awakeSimTest.dispatch({ type: 'TICK_TIME', deltaSec: 3000 }));
  assert.equal(await page.evaluate(() => window.__awakeSimTest.stage), 'DEBRIEF', 'Awake window expiry must auto-transition to DEBRIEF');

  // Verify Lesion Lab #limitsTitle clean anchor under <base href="/">
  await page.goto(new URL('/labs/lesion-lab', base).href, { waitUntil: 'domcontentloaded' });
  const limitsHref = await page.locator('a[href*="limitsTitle"]').first().getAttribute('href');
  assert.equal(limitsHref, './labs/lesion-lab#limitsTitle', `Expected Lesion Lab #limitsTitle anchor fix, got ${limitsHref}`);

  report.checks.push('Practice Mode X-ray, multi-case switch, awake expiry -> Debrief, and Lesion Lab #limitsTitle anchor verified');
}
