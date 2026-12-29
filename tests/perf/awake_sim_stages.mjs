// Stage 2 (Cortical Mapping: five-value HUD, LF-DES 6.0 mA cap, Pseudowords, Calibration, Blind Classifier, AD Tag Block, Step-Down, Seizure) E2E checks.
import { captureMapping } from './awake_sim_layout.mjs';
import assert from 'node:assert/strict';
import {
  measureCanvasStats,
  nextFrames,
  setRangeValue,
  sleep,
  triggerAfterdischarge,
} from './awake_sim_helpers.mjs';

export { verifyNavigationAndPreop } from './awake_sim_preop_stage.mjs';

export async function verifyCorticalMapping(page, { report, captureWindowScreenshot }) {
  // 3a. Balanced five-value HUD (single row at 1440x900) + visible Tool Palette + X-ray lock + 60 Hz LF-DES 6.0 mA cap
  assert.equal(await page.locator('#simHud').isVisible(), true);
  const hudBoxes = await page.locator('#simHud .hud-metric:visible').evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.left), cy: Math.round(r.top + r.height / 2), w: Math.round(r.width), h: Math.round(r.height) };
    }),
  );
  assert.equal(hudBoxes.length, 5, `Expected balanced five-value HUD, got ${hudBoxes.length}`);
  assert(
    hudBoxes.every((b, idx) => Math.abs(b.cy - hudBoxes[0].cy) <= 4 && (idx === 0 || b.x > hudBoxes[idx - 1].x)),
    `Expected five telemetry readings in a single horizontal row at 1440px, got ${JSON.stringify(hudBoxes)}`,
  );

  assert.equal(await page.locator('#xrayToggle').isDisabled(), true);
  const xrayReject = await page.evaluate(() => window.__awakeSimTest.dispatch({ type: 'TOGGLE_XRAY', enabled: true }));
  assert.equal(xrayReject.event.ok, false);
  assert.equal(xrayReject.event.reason, 'locked_in_graded_mode');

  assert.equal(await page.locator('#stimAmplitudeVal').innerText(), '1.5 mA');
  assert.equal(await page.locator('#hudAmplitudeVal').innerText(), '1.5 mA');
  assert.equal(await page.locator('#stimAmplitude').getAttribute('max'), '6', '60 Hz Penfield must soft-cap at 6.0 mA');
  const consoleText = await page.locator('#stimEcogPanel').innerText();
  assert.match(consoleText, /LF-DES|60 Hz/i);
  assert.match(consoleText, /Direct Cortical MEP \(Strip\)/i);
  assert.equal(await page.locator('#hudBrainShiftVal').innerText(), 'Aligned');

  const mepInitStats = await measureCanvasStats(page, '#mepCanvas', { minWidth: 160, minHeight: 40 });
  assert(mepInitStats.colorBuckets >= 3, `Expected non-blank dMEP #mepCanvas, got ${JSON.stringify(mepInitStats)}`);

  // Wave 4 checks: 12 Call-the-Deficit chips (incl. anomia & sensory_paresthesia), Reset View, no duplicate quickDebriefBtn, Stage-2 resection blocked
  assert.equal(await page.locator('#deficitClassifierChips .sim-classify-chip').count(), 12, 'Expected all 12 deficit classification chips');
  assert.equal(await page.locator('#deficitClassifierChips [data-classify-deficit="anomia"]').isVisible(), false);
  assert.equal(await page.locator('#deficitClassifierChips [data-classify-deficit="sensory_paresthesia"]').isVisible(), false);
  assert.equal(await page.locator('#quickDebriefBtn').count(), 0, 'Duplicate #quickDebriefBtn must be removed');
  assert.equal(await page.locator('#resetViewBtn').isVisible(), true, '#resetViewBtn must be visible');
  await page.locator('#resetViewBtn').click();

  const stage2Resect = await page.evaluate(
    () => window.__awakeSimTest.dispatch({ type: 'RESECT_VOXELS', point3: [-38, 0, 8], radiusMm: 5 }),
  );
  assert.equal(stage2Resect.event.ok, false, 'RESECT_VOXELS must be blocked in CORTICAL_MAPPING');

  // Verify Pseudoword Repetition prompt renders a pseudoword cleanly
  await page.locator('#activeTaskSelect').selectOption('repetition_phonological');
  const pseudoText = await page.locator('#stimulusVisual').innerText();
  assert.match(pseudoText, /pseudoword|blatrimo|paltrena|krisolva|tarmelok|frenibla|splodema|gandoril|veltrona/i);

  await page.locator('#simMain').focus();
  await page.keyboard.press('Space');
  assert.notEqual(await page.locator('#stimulusVisual').innerText(), pseudoText, 'Space presents the next item');

  // 3b. Cortical Threshold Calibration ramp (1.5 mA -> 3.5 mA) + Blind Deficit Classification
  const scenario = await page.evaluate(() => window.__awakeSimTest.getScenario());
  const slf3Site = scenario.craniotomy_window.exposedCorticalSites.find((s) => s.tractId === 'SLF3_L');
  const ifofSite = scenario.craniotomy_window.exposedCorticalSites.find((s) => s.tractId === 'IFOF_L');
  const cstSite = scenario.craniotomy_window.exposedCorticalSites.find((s) => s.tractId === 'CST_L');
  assert(slf3Site && ifofSite && cstSite);

  await page.locator('#activeTaskSelect').selectOption('counting');
  await page.locator('#stimDurationSelect').selectOption('3.5');

  await page.evaluate(
    (pt) => window.__awakeSimTest.simulateClickAtWorldPoint(pt, { durationSec: 3.0, surface: 'cortical' }),
    slf3Site.point,
  );
  const stAfterRamp = await page.evaluate(() => window.__awakeSimTest.getState());
  assert.equal(stAfterRamp.calibration.skippedRampPenalty, false);
  await page.locator('#simMain').focus();
  await page.keyboard.press('n');
  assert.equal(await page.evaluate(() => window.__awakeSimTest.getState().lastStimulation.classifiedDeficit), 'normal');
  if (stAfterRamp.simState === 'RESPONSE_WINDOW') {
    await page.evaluate(() => window.__awakeSimTest.dispatch({ type: 'FINISH_RESPONSE_WINDOW' }));
  }

  await setRangeValue(page, '#stimAmplitude', 3.5);
  let slf3Positives = 0;
  let blindChecked = false;
  for (let i = 0; i < 3; i++) {
    await page.evaluate(
      (pt) => window.__awakeSimTest.simulateClickAtWorldPoint(pt, { durationSec: 3.5, surface: 'cortical' }),
      slf3Site.point,
    );
    const st = await page.evaluate(() => window.__awakeSimTest.getState());
    if (st.lastStimResult?.deficitTriggered) {
      slf3Positives++;
      if (!blindChecked) {
        const badgeText = await page.locator('#lastResponseBadge').innerText();
        assert.equal(badgeText.toUpperCase(), 'OBSERVE & CALL');
        const topFeedText = await page.locator('#responseFeed .sim-feed-item .sim-feed-text').first().innerText();
        assert.doesNotMatch(topFeedText, /speech arrest|semantic paraphasia|phonological|articulatory|neglect|SLF3|IFOF|FAT_L|AF_L/i);
        await page.locator('#deficitClassifierChips [data-classify-deficit="speech_arrest"]').click();
        const stCalled = await page.evaluate(() => window.__awakeSimTest.getState());
        assert.equal(stCalled.classifications.at(-1)?.correct, true);
        blindChecked = true;
      }
    }
    if (st.simState === 'AFTERDISCHARGE') {
      await page.locator('#coldIrrigationBtn').click();
      await page.evaluate(() => window.__awakeSimTest.dispatch({ type: 'TICK_TIME', deltaSec: 6 }));
    } else if (st.simState === 'RESPONSE_WINDOW') {
      await page.evaluate(() => window.__awakeSimTest.dispatch({ type: 'FINISH_RESPONSE_WINDOW' }));
    }
    if (slf3Positives >= 2 && blindChecked && !st.lastStimulation?.afterdischargeTriggered) break;
  }
  assert(slf3Positives >= 1 && blindChecked);

  let calState = await page.evaluate(() => window.__awakeSimTest.getState().calibration);
  if (!calState.calibrated) {
    await page.locator('#lockThresholdBtn').click();
    calState = await page.evaluate(() => window.__awakeSimTest.getState().calibration);
  }
  assert.equal(calState.calibrated, true);
  assert.match(await page.locator('#calibrationStatus').innerText(), /Exercise setting/);

  const finalTrial = await page.evaluate(() => window.__awakeSimTest.getState().lastStimulation);
  if (!finalTrial.classified) {
    await page.locator(`[data-classify-deficit="${finalTrial.trueDeficit || 'normal'}"]`).click();
  }

  // 3c. Sterile tag placement (valid when IDLE, not during AD)
  await page.locator('.sim-tool-btn[data-tool="tag"]').click();
  await page.locator('#tagLabelSelect').selectOption('Speech Arrest');
  await page.evaluate(
    (pt) => window.__awakeSimTest.simulateClickAtWorldPoint(pt, { surface: 'cortical' }),
    slf3Site.point,
  );
  await nextFrames(page, 4);
  const tagCountBeforeAd = await page.evaluate(() => window.__awakeSimTest.getState().tags.length);
  assert(tagCountBeforeAd >= 1);
  // Wave 4 Graded Mode hygiene: no true-positive checkmark leak on sterile tags during active Graded stages
  const tagsListText = await page.locator('#tagsList').innerText();
  assert.doesNotMatch(tagsListText, /✓/, 'Graded Mode must not leak ✓ true-positive checkmarks on sterile tags before Debrief');

  await page.locator('.sim-tool-btn[data-tool="bipolar"]').click();
  await page.locator('#activeTaskSelect').selectOption('double_task');
  await page.waitForFunction(() => document.getElementById('simAlertBanner')?.hidden === true, null, { timeout: 6000 });
  await sleep(200);

  const paletteBox = await page.locator('#simToolPalette').boundingBox();
  assert(paletteBox && paletteBox.y + paletteBox.height <= 905, 'Expected #simToolPalette visible at 1440x900');

  await captureMapping(page, captureWindowScreenshot);

  // 3d. False Negative test: wrong task (counting) while stimulating IFOF_L
  await page.locator('#activeTaskSelect').selectOption('counting');
  await setRangeValue(page, '#stimAmplitude', 3.5);
  await page.evaluate(
    (pt) => window.__awakeSimTest.simulateClickAtWorldPoint(pt, { durationSec: 3.0, surface: 'cortical' }),
    ifofSite.point,
  );
  const fnState = await page.evaluate(() => window.__awakeSimTest.getState());
  assert.equal(fnState.lastStimResult.deficitTriggered, false);
  assert.equal(fnState.lastStimResult.falseNegative?.tractId, 'IFOF_L');
  if (fnState.simState === 'RESPONSE_WINDOW') {
    await page.evaluate(() => window.__awakeSimTest.dispatch({ type: 'FINISH_RESPONSE_WINDOW' }));
  }

  // 3e. AD at 6.0 mA / 5.5 s -> AD Tag Block -> Cold Irrigation -> Post-AD Step-Down Banner!
  assert.equal(await triggerAfterdischarge(page, slf3Site.point), true, 'Expected 6.0 mA / 5.5 s train to trigger AD');
  await sleep(180);
  assert.equal(await page.locator('#ecogAdBanner').isVisible(), true);
  assert.equal(await page.locator('#deficitClassifier').isVisible(), false);
  assert.equal(await page.locator('#deficitClassifier').getAttribute('data-awaiting'), 'false');

  const blockedTag = await page.evaluate(
    (pt) => window.__awakeSimTest.dispatch({ type: 'PLACE_TAG', point3: pt, label: 'Speech Arrest' }),
    slf3Site.point,
  );
  assert.equal(blockedTag.event.ok, false, 'Sterile tag must be blocked during active AD');
  assert.equal(blockedTag.event.reason, 'invalid_during_afterdischarge');
  assert.equal(await page.evaluate(() => window.__awakeSimTest.getState().tags.length), tagCountBeforeAd);

  // Wave 4: Resection must also be blocked during active AD
  const adResect = await page.evaluate(
    () => window.__awakeSimTest.dispatch({ type: 'RESECT_VOXELS', point3: [-38, 0, 8], radiusMm: 5 }),
  );
  assert.equal(adResect.event.ok, false, 'RESECT_VOXELS must be blocked during AFTERDISCHARGE');

  await page.locator('#coldIrrigationBtn').click();
  const postIrr = await page.evaluate(() => window.__awakeSimTest.getState());
  assert.equal(postIrr.simState, 'RECOVERY');
  assert.equal(postIrr.ecog.afterdischargeActive, false);
  assert.equal(postIrr.calibration.postAdStepDownPending, true, 'Post-AD step-down prompt must be pending');
  assert.equal(await page.locator('#adStepDownBanner').isVisible(), true, '#adStepDownBanner must show after Cold Irrigation');

  assert.doesNotMatch(await page.locator('#adStepDownBanner').innerText(), /\d|mA/);
  assert.doesNotMatch(await page.locator('#calibrationStatus').innerText(), /\d|mA/);
  const ampBeforeStepDown = postIrr.stimulator.amplitudeMa;
  await page.locator('#stepDownBtn').click();
  const postStepDown = await page.evaluate(() => window.__awakeSimTest.getState());
  assert.equal(postStepDown.stimulator.amplitudeMa, Number((ampBeforeStepDown - 0.5).toFixed(1)));
  assert.equal(postStepDown.calibration.postAdStepDownPending, false);
  await page.evaluate(() => window.__awakeSimTest.dispatch({ type: 'TICK_TIME', deltaSec: 6 }));
  assert.equal(await page.evaluate(() => window.__awakeSimTest.simState), 'IDLE');

  // 3f. Stimulate THROUGH an active AD -> focal SEIZURE (-10 min timer & fatigue jump)
  assert.equal(await triggerAfterdischarge(page, slf3Site.point), true);
  const preSeizure = await page.evaluate(() => {
    const s = window.__awakeSimTest.getState();
    return { timeRem: s.awakeTimeRemainingSec, fatigue: s.fatigue };
  });
  await page.evaluate(
    (pt) => window.__awakeSimTest.simulateClickAtWorldPoint(pt, { durationSec: 3.5, surface: 'cortical' }),
    slf3Site.point,
  );
  const seizureState = await page.evaluate(() => window.__awakeSimTest.getState());
  assert.equal(seizureState.simState, 'SEIZURE');
  assert.match(await page.locator('#responseFeed').innerText(), /Trial interrupted/);
  assert.match(await page.locator('#lastResponseBadge').innerText(), /Excluded/i);
  assert.equal(await page.locator('#deficitClassifier').isVisible(), false);
  assert(preSeizure.timeRem - seizureState.awakeTimeRemainingSec >= 600);
  assert(seizureState.fatigue >= preSeizure.fatigue + 20);
  assert.equal(await page.locator('#hudTimerDelta').isVisible(), true);

  await page.locator('#coldIrrigationBtn').click();
  await page.evaluate(() => window.__awakeSimTest.dispatch({ type: 'TICK_TIME', deltaSec: 35 }));
  assert.equal(await page.evaluate(() => window.__awakeSimTest.simState), 'IDLE');
  assert.equal(await page.locator('#deficitClassifier').getAttribute('data-awaiting'), 'false');
  await page.keyboard.press('n');
  assert.equal(await page.evaluate(() => window.__awakeSimTest.getState().classifications.length), seizureState.classifications.length);

  report.checks.push(
    `Stage 2 Cortical Mapping: five-value HUD, 6.0 mA LF-DES cap, Pseudowords, Calibration (${calState.workingThresholdMa} mA), Blind Classification, AD Tag Block, Post-AD Step-Down, and Seizure (-600s) verified`,
  );

  // QA 2026-12-07: the item stays on screen until the response is called, so an answer never sits beside the next item.
  {
    const st0 = await page.evaluate(() => window.__awakeSimTest.getState());
    if (st0.simState === 'RESPONSE_WINDOW') await page.evaluate(() => window.__awakeSimTest.dispatch({ type: 'FINISH_RESPONSE_WINDOW' }));
    await page.locator('#activeTaskSelect').selectOption('repetition_phonological');
    await setRangeValue(page, '#stimAmplitude', 1.5);
    const before = await page.locator('#stimulusVisual').innerText();
    await page.evaluate(
      (pt) => window.__awakeSimTest.simulateClickAtWorldPoint(pt, { durationSec: 3.0, surface: 'cortical' }),
      cstSite.point,
    );
    assert.equal(await page.locator('#stimulusVisual').innerText(), before, 'The item must stay until the response is called');
    assert.notEqual(await page.evaluate(() => window.__awakeSimTest.getState().simState), 'AFTERDISCHARGE', 'A 1.5 mA trial is callable');
    await page.locator('#simMain').focus();
    await page.keyboard.press('n');
    assert.notEqual(await page.locator('#stimulusVisual').innerText(), before, 'Calling the response presents the next item');
    const st1 = await page.evaluate(() => window.__awakeSimTest.getState());
    if (st1.simState === 'RESPONSE_WINDOW') await page.evaluate(() => window.__awakeSimTest.dispatch({ type: 'FINISH_RESPONSE_WINDOW' }));
  }
  // QA 2026-12-07: a real click on cortex outside the craniotomy explains itself instead of doing nothing.
  {
    let pt = null;
    for (const cand of [[-40, -78, 12], [-30, -85, 0], [-45, -60, 30], [-20, 40, 45]]) {
      const c = await page.evaluate((p3) => window.__awakeSimTest.projectWorldPointToClient(p3), cand);
      if (c && Number.isFinite(c.x) && Number.isFinite(c.y)) {
        const box = await page.locator('#simViewport > canvas').boundingBox();
        if (box && c.x > box.x + 5 && c.x < box.x + box.width - 5 && c.y > box.y + 5 && c.y < box.y + box.height - 5) { pt = c; break; }
      }
    }
    assert(pt, 'Must project at least one outside-craniotomy cortical point for the click feedback gate');
    const beforeStimCount = await page.evaluate(() => window.__awakeSimTest.getState().stimHistory.length);
    await page.mouse.click(pt.x, pt.y);
    const alertText = await page.locator('#simAlertBanner').innerText().catch(() => '');
    assert.match(alertText, /Outside the craniotomy/, 'A click outside the craniotomy must explain itself');
    const afterStimCount = await page.evaluate(() => window.__awakeSimTest.getState().stimHistory.length);
    assert.equal(afterStimCount, beforeStimCount, 'An outside-craniotomy click must not record a stimulation');
    report.checks.push(`outside-window click at ${Math.round(pt.x)},${Math.round(pt.y)}: "${alertText}"`);
  }
  return { scenario, slf3Site, cstSite };
}
