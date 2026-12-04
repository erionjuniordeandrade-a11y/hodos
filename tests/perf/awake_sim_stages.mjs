// Stage 1 (Pre-Op T1 MRI + DuLIP Battery) & Stage 2 (Cortical Mapping) E2E assertions.
import assert from 'node:assert/strict';
import {
  measureCanvasStats,
  nextFrames,
  setRangeValue,
  sleep,
  triggerAfterdischarge,
} from './awake_sim_helpers.mjs';

export async function verifyNavigationAndPreop(page, { base, report, captureWindowScreenshot }) {
  // 1. Navigation from /testing ("Monitoring vs mapping") -> /labs/awake-sim
  await page.goto(new URL('/testing', base).href, { waitUntil: 'networkidle' });
  assert.equal(await page.title(), 'Monitoring vs mapping · Hodos');
  const simLink = page.locator('#openAwakeSimBanner, .pillar-link[href*="awake-sim"]').first();
  await simLink.waitFor({ state: 'visible' });
  const simHref = await simLink.getAttribute('href');
  assert.match(simHref, /labs\/awake-sim$/, `Expected clean URL to /labs/awake-sim, got ${simHref}`);

  await Promise.all([
    page.waitForURL((u) => u.pathname.endsWith('/labs/awake-sim')),
    simLink.click(),
  ]);
  await page.waitForFunction(() => window.__awakeSimTest?.ready === true, null, { timeout: 60000 });
  await page.waitForFunction(() => window.__awakeSimTest?.t1Ready === true, null, { timeout: 30000 });
  await page.evaluate(() => document.fonts.ready);
  await nextFrames(page, 6);

  report.renderer = await page.evaluate(() => {
    const canvas = document.querySelector('#simViewport canvas');
    const gl = canvas?.getContext('webgl2') || canvas?.getContext('webgl');
    if (!gl) return 'unknown';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });

  // Verify credits, draft disclaimer, zero TractLab mentions, zero horizontal overflow
  const pageText = await page.locator('body').innerText();
  assert.match(pageText, /Educational draft, not a clinical tool/i);
  assert.match(pageText, /HCP S1200/);
  assert.match(pageText, /HCP1065/);
  assert.doesNotMatch(pageText, /TractLab/i);
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  assert(
    overflow.scrollWidth <= overflow.clientWidth + 1,
    `Horizontal overflow at 1440px: ${overflow.scrollWidth} > ${overflow.clientWidth}`,
  );

  // Verify 3D WebGL viewport renders non-blank centered craniotomy + smooth tumor voxels
  const vpInit = await page.evaluate(() => window.__awakeSimTest.getViewportDebug());
  assert.equal(vpInit.ready, true);
  assert.equal(vpInit.scenarioId, 'left-insular-opercular');
  assert(vpInit.visibleVoxelCount >= 30, `Expected tumor voxels rendered, got ${vpInit.visibleVoxelCount}`);
  assert.equal(vpInit.xrayVisible, false, 'X-ray must start OFF in Graded Mode');
  assert.equal(vpInit.brainShiftMm, 0, 'Brain shift must start at 0 mm');

  const canvasStats = await measureCanvasStats(page, '#simViewport canvas', { minWidth: 300, minHeight: 300 });
  assert(
    canvasStats.colorBuckets >= 8 && canvasStats.nonDarkPixels >= 200,
    `Expected non-blank 3D craniotomy render, got ${JSON.stringify(canvasStats)}`,
  );

  // Verify Pre-Op T1 MRI Tri-Planar Canvases (#mriAxial, #mriCoronal, #mriSagittal) are non-blank
  const mriStats = {};
  for (const id of ['mriAxial', 'mriCoronal', 'mriSagittal']) {
    const st = await measureCanvasStats(page, `#${id}`, { minWidth: 60, minHeight: 60 });
    assert(
      st.colorBuckets >= 4 && st.nonDarkPixels >= 40,
      `Expected non-blank T1 MRI canvas #${id}, got ${JSON.stringify(st)}`,
    );
    mriStats[id] = st.colorBuckets;
  }

  report.checks.push(
    `Navigation /testing -> /labs/awake-sim; 3D craniotomy (${canvasStats.colorBuckets} buckets, ${vpInit.visibleVoxelCount} voxels) + Pre-Op T1 MRI tri-planar (${JSON.stringify(mriStats)}) non-blank`,
  );

  // 2. Stage 1 (Pre-Op Battery): budget enforcement + DuLIP selection -> Cortical Mapping
  assert.equal(await page.evaluate(() => window.__awakeSimTest.stage), 'PREOP_BATTERY');
  assert.equal(await page.evaluate(() => window.__awakeSimTest.mode), 'graded');
  assert.equal(await page.locator('#xrayToggle').isDisabled(), true, 'X-ray button must be locked in Graded Mode');
  assert.equal(await page.locator('#startMappingBtn').isDisabled(), true, 'Start button disabled with 0 tasks');

  const overBudgetTasks = [
    'counting',
    'do80_naming',
    'pptt_semantic',
    'repetition_phonological',
    'line_bisection',
    'double_task',
  ];
  for (const taskId of overBudgetTasks) {
    await page.locator(`#batteryTaskList label[data-task-id="${taskId}"] input`).check();
  }
  assert.equal(await page.locator('#batteryValidation').getAttribute('data-error'), 'true');
  assert.equal(await page.locator('#startMappingBtn').isDisabled(), true, 'Start button must stay disabled when over budget');

  const overBudgetRes = await page.evaluate(() =>
    window.__awakeSimTest.dispatch({
      type: 'SELECT_BATTERY',
      taskIds: [
        'counting',
        'do80_naming',
        'pptt_semantic',
        'repetition_phonological',
        'line_bisection',
        'double_task',
      ],
    }),
  );
  assert.equal(overBudgetRes.event.ok, false);
  assert.equal(overBudgetRes.event.reason, 'budget_exceeded');
  assert.equal(await page.evaluate(() => window.__awakeSimTest.stage), 'PREOP_BATTERY');

  for (const taskId of ['repetition_phonological', 'line_bisection', 'double_task']) {
    await page.locator(`#batteryTaskList label[data-task-id="${taskId}"] input`).uncheck();
  }
  await page.locator('#batteryTaskList label[data-task-id="finger_tapping"] input').check();
  assert.equal(await page.locator('#batteryValidation').getAttribute('data-error'), 'false');
  assert.equal(await page.locator('#startMappingBtn').isDisabled(), false);

  await page.locator('#preopPanel').evaluate((el) => {
    el.scrollTop = 0;
  });
  await captureWindowScreenshot(
    page,
    'awake-sim-01-preop-battery.png',
    'Pre-op T1 MRI tri-planar preview and 3D craniotomy',
  );

  await page.locator('#startMappingBtn').click();
  await page.waitForFunction(() => window.__awakeSimTest.stage === 'CORTICAL_MAPPING');
  assert.equal(await page.locator('#preopPanel').isVisible(), false);
  assert.equal(await page.locator('#stimEcogPanel').isVisible(), true);
  report.checks.push('Stage 1 Pre-Op Battery enforces budget and transitions cleanly to Cortical Mapping');
}

export async function verifyCorticalMapping(page, { report, captureWindowScreenshot }) {
  // 3a. Verify X-ray locked OFF in Graded Mode & default calibration starts at 1.5 mA
  assert.equal(await page.locator('#xrayToggle').isDisabled(), true);
  const xrayReject = await page.evaluate(() =>
    window.__awakeSimTest.dispatch({ type: 'TOGGLE_XRAY', enabled: true }),
  );
  assert.equal(xrayReject.event.ok, false);
  assert.equal(xrayReject.event.reason, 'locked_in_graded_mode');
  assert.equal(await page.evaluate(() => window.__awakeSimTest.getViewportDebug().xrayVisible), false);

  assert.equal(await page.locator('#stimAmplitudeVal').innerText(), '1.5 mA', 'Cortical mapping must start at 1.5 mA for ramp');
  assert.match(await page.locator('#calibrationStatus').innerText(), /Uncalibrated.*1\.5 mA/);
  assert.equal(await page.locator('#hudBrainShiftVal').innerText(), '0.0 mm');

  const mepInitStats = await measureCanvasStats(page, '#mepCanvas', { minWidth: 160, minHeight: 40 });
  assert(mepInitStats.colorBuckets >= 3, `Expected non-blank #mepCanvas, got ${JSON.stringify(mepInitStats)}`);
  assert.match(await page.locator('#mepStatusVal').innerText(), /100%.*Stable/);

  // 3b. Cortical Threshold Calibration ramp (1.5 mA -> 3.5 mA) + Blind Deficit Classification
  const scenario = await page.evaluate(() => window.__awakeSimTest.getScenario());
  const slf3Site = scenario.craniotomy_window.exposedCorticalSites.find((s) => s.tractId === 'SLF3_L');
  const ifofSite = scenario.craniotomy_window.exposedCorticalSites.find((s) => s.tractId === 'IFOF_L');
  const cstSite = scenario.craniotomy_window.exposedCorticalSites.find((s) => s.tractId === 'CST_L');
  assert(slf3Site && ifofSite && cstSite, 'Expected SLF3_L, IFOF_L, and CST_L sites on left-insular-opercular');

  await page.locator('#activeTaskSelect').selectOption('counting');
  await page.locator('#stimDurationSelect').selectOption('3.5');

  await page.evaluate(
    (pt) => window.__awakeSimTest.simulateClickAtWorldPoint(pt, { durationSec: 3.0, surface: 'cortical' }),
    slf3Site.point,
  );
  const stAfterRamp = await page.evaluate(() => window.__awakeSimTest.getState());
  assert.equal(stAfterRamp.calibration.skippedRampPenalty, false, 'Starting at 1.5 mA must not trigger skippedRampPenalty');
  assert(stAfterRamp.calibration.rampHistory.length >= 1, 'Ramp history must log initial 1.5 mA stim');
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
        assert.equal(badgeText.toUpperCase(), 'OBSERVE & CALL', `Expected blind badge before calling, got "${badgeText}"`);
        const topFeedText = await page.locator('#responseFeed .sim-feed-item .sim-feed-text').first().innerText();
        assert.doesNotMatch(
          topFeedText,
          /speech arrest|semantic paraphasia|phonological|articulatory|neglect|SLF3|IFOF|FAT_L|AF_L/i,
          `Graded Mode must not leak technical deficit labels before classification: "${topFeedText}"`,
        );
        assert.equal(await page.locator('#deficitClassifier').isVisible(), true, '#deficitClassifier must be visible');

        await page.locator('#deficitClassifierChips [data-classify-deficit="speech_arrest"]').click();
        const stCalled = await page.evaluate(() => window.__awakeSimTest.getState());
        assert(stCalled.classifications.length >= 1, 'CLASSIFY_RESPONSE must log classification');
        const lastCall = stCalled.classifications.at(-1);
        assert.equal(lastCall.classifiedDeficit, 'speech_arrest');
        assert.equal(lastCall.correct, true, 'Calling speech_arrest on SLF3_L arrest must be graded correct');
        assert.equal(await page.locator('#tagLabelSelect').inputValue(), 'Speech Arrest', 'Calling deficit should sync tag label');
        blindChecked = true;
      }
    }
    if (st.simState === 'AFTERDISCHARGE') {
      await page.locator('#coldIrrigationBtn').click();
      await page.evaluate(() => window.__awakeSimTest.dispatch({ type: 'TICK_TIME', deltaSec: 6 }));
    } else if (st.simState === 'RESPONSE_WINDOW') {
      await page.evaluate(() => window.__awakeSimTest.dispatch({ type: 'FINISH_RESPONSE_WINDOW' }));
    }
  }
  assert(slf3Positives >= 1 && blindChecked, `Expected positive SLF3_L response + blind classification, positives=${slf3Positives}`);

  let calState = await page.evaluate(() => window.__awakeSimTest.getState().calibration);
  if (!calState.calibrated) {
    await page.locator('#lockThresholdBtn').click();
    calState = await page.evaluate(() => window.__awakeSimTest.getState().calibration);
  }
  assert.equal(calState.calibrated, true, 'Cortical threshold must be calibrated');
  assert(calState.workingThresholdMa >= 1.5, `Expected positive workingThresholdMa, got ${calState.workingThresholdMa}`);
  assert.match(await page.locator('#calibrationStatus').innerText(), /Working Threshold:/);

  // 3c. Sterile tag placement at positive cortical site
  await page.locator('.sim-tool-btn[data-tool="tag"]').click();
  await page.locator('#tagLabelSelect').selectOption('Speech Arrest');
  await page.evaluate(
    (pt) => window.__awakeSimTest.simulateClickAtWorldPoint(pt, { surface: 'cortical' }),
    slf3Site.point,
  );
  await nextFrames(page, 4);

  const afterTag = await page.evaluate(() => ({
    tags: window.__awakeSimTest.getState().tags,
    vp: window.__awakeSimTest.getViewportDebug(),
  }));
  assert(afterTag.tags.length >= 1, 'Expected at least 1 sterile tag in FSM state');
  assert(afterTag.vp.tagCount >= 1, 'Expected at least 1 sterile tag rendered in 3D viewport');
  assert.equal(await page.locator('#hudTagCount').innerText(), String(afterTag.tags.length));

  await page.locator('.sim-tool-btn[data-tool="bipolar"]').click();
  await page.locator('#activeTaskSelect').selectOption('do80_naming');
  await page.waitForFunction(() => document.getElementById('simAlertBanner')?.hidden === true, null, { timeout: 6000 });
  await sleep(200);

  const paletteBox = await page.locator('#simToolPalette').boundingBox();
  assert(
    paletteBox && paletteBox.y + paletteBox.height <= 905,
    `Expected #simToolPalette visible within 1440x900 viewport, got ${JSON.stringify(paletteBox)}`,
  );

  await captureWindowScreenshot(
    page,
    'awake-sim-02-cortical-mapping.png',
    'Cortical mapping with threshold calibration, ECoG, MEP, blind classifier',
  );

  // 3d. False Negative test: wrong task (counting) while stimulating IFOF_L
  await page.locator('#activeTaskSelect').selectOption('counting');
  await setRangeValue(page, '#stimAmplitude', 3.5);
  await page.evaluate(
    (pt) => window.__awakeSimTest.simulateClickAtWorldPoint(pt, { durationSec: 3.0, surface: 'cortical' }),
    ifofSite.point,
  );
  const fnState = await page.evaluate(() => window.__awakeSimTest.getState());
  assert.equal(fnState.lastStimResult.deficitTriggered, false, 'False negative must show no clinical deficit');
  assert.ok(fnState.lastStimResult.falseNegative, 'False negative must be flagged in stimulation result');
  assert.equal(fnState.lastStimResult.falseNegative.tractId, 'IFOF_L');
  assert(fnState.falseNegatives.length >= 1, 'False negative audit record must be logged');
  if (fnState.simState === 'RESPONSE_WINDOW') {
    await page.evaluate(() => window.__awakeSimTest.dispatch({ type: 'FINISH_RESPONSE_WINDOW' }));
  }

  // 3e. Afterdischarge on ECoG + Cold Ringer's Irrigation
  assert.equal(await triggerAfterdischarge(page, slf3Site.point), true, 'Expected high-mA >4s train to trigger AFTERDISCHARGE');
  await sleep(180);
  assert.equal(await page.locator('#ecogAdBanner').isVisible(), true, 'ECoG AD warning banner must be visible');
  assert.equal(await page.locator('#coldIrrigationBtn').getAttribute('data-urgent'), 'true');

  const [badgeBox, alertBox] = await Promise.all([
    page.locator('#simCraniotomyBadge').boundingBox(),
    page.locator('#simAlertBanner').boundingBox(),
  ]);
  if (badgeBox && alertBox) {
    const overlaps =
      badgeBox.x < alertBox.x + alertBox.width &&
      alertBox.x < badgeBox.x + badgeBox.width &&
      badgeBox.y < alertBox.y + alertBox.height &&
      alertBox.y < badgeBox.y + badgeBox.height;
    assert.equal(overlaps, false, 'Expected #simAlertBanner not to overlap #simCraniotomyBadge');
  }

  const ecogStats = await measureCanvasStats(page, '#ecogCanvas', { minWidth: 160, minHeight: 80 });
  assert(ecogStats.colorBuckets >= 4, `Expected rendered 4-channel ECoG trace, got ${JSON.stringify(ecogStats)}`);

  await page.locator('#coldIrrigationBtn').click();
  const postIrr = await page.evaluate(() => window.__awakeSimTest.getState());
  assert.equal(postIrr.simState, 'RECOVERY', 'Cold irrigation during AD should transition to RECOVERY');
  assert.equal(postIrr.ecog.afterdischargeActive, false, 'Cold irrigation must clear active AD');
  await page.evaluate(() => window.__awakeSimTest.dispatch({ type: 'TICK_TIME', deltaSec: 6 }));
  assert.equal(await page.evaluate(() => window.__awakeSimTest.simState), 'IDLE', 'RECOVERY should return to IDLE');

  // 3f. Stimulate THROUGH an active Afterdischarge -> focal SEIZURE (-10 min timer & fatigue jump)
  assert.equal(await triggerAfterdischarge(page, slf3Site.point), true, 'Expected second AD trigger before seizure test');
  const preSeizure = await page.evaluate(() => {
    const s = window.__awakeSimTest.getState();
    return { timeRem: s.awakeTimeRemainingSec, fatigue: s.fatigue };
  });
  await page.evaluate(
    (pt) => window.__awakeSimTest.simulateClickAtWorldPoint(pt, { durationSec: 3.5, surface: 'cortical' }),
    slf3Site.point,
  );
  const seizureState = await page.evaluate(() => window.__awakeSimTest.getState());
  assert.equal(seizureState.simState, 'SEIZURE', 'Stimulating through AD must trigger focal SEIZURE');
  assert(
    preSeizure.timeRem - seizureState.awakeTimeRemainingSec >= 600,
    `Expected >=600s (-10 min) timer drop on seizure, got ${preSeizure.timeRem} -> ${seizureState.awakeTimeRemainingSec}`,
  );
  assert(
    seizureState.fatigue >= preSeizure.fatigue + 20,
    `Expected fatigue jump on seizure, got ${preSeizure.fatigue} -> ${seizureState.fatigue}`,
  );
  assert.equal(await page.locator('#hudTimerDelta').isVisible(), true, '-10:00 seizure timer delta badge must show');
  assert.equal(await page.locator('#ecogAdBanner').getAttribute('data-severity'), 'seizure');

  await page.locator('#coldIrrigationBtn').click();
  await page.evaluate(() => window.__awakeSimTest.dispatch({ type: 'TICK_TIME', deltaSec: 35 }));
  assert.equal(await page.evaluate(() => window.__awakeSimTest.simState), 'IDLE');

  report.checks.push(
    `Stage 2 Cortical Mapping: Calibration (${calState.workingThresholdMa} mA), Blind Deficit Classification (zero leak, graded accurate), X-ray lock, Bipolar DES + sterile tag, IFOF False Negative, AD + Cold Irrigation, and Seizure (-600s) verified`,
  );

  return { scenario, slf3Site, cstSite };
}
