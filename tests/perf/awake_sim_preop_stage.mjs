// Stage 1 (Navigation, Pre-Op T1 MRI + Lightbox, Above-the-Fold Multimodal Battery) E2E checks.
import { measurePreop } from './awake_sim_layout.mjs';
import assert from 'node:assert/strict';
import { measureCanvasStats, nextFrames } from './awake_sim_helpers.mjs';

export async function verifyNavigationAndPreop(page, { base, report, captureWindowScreenshot }) {
  // Track gzipped T1 template load
  let loadedT1Gz = false;
  page.on('response', (res) => {
    if (res.url().includes('template-t1.bin.gz') && res.status() === 200) loadedT1Gz = true;
  });

  // 1. Navigation from /testing ("Testing Guide") -> /labs/awake-sim
  await page.goto(new URL('/testing', base).href, { waitUntil: 'networkidle' });
  assert.equal(await page.title(), 'Testing Guide · Hodos');
  const privacyHref = await page.locator('footer a[href*="privacy"]').first().getAttribute('href');
  assert.equal(privacyHref, './atlas-sources#privacy', `Expected clean Privacy link without .html, got ${privacyHref}`);
  const simLink = page.locator('#openAwakeSimBanner, .pillar-link[href*="awake-sim"]').first();
  await simLink.waitFor({ state: 'visible' });
  const simHref = await simLink.getAttribute('href');
  assert.match(simHref, /labs\/awake-sim$/, `Expected clean URL to /labs/awake-sim, got ${simHref}`);

  await Promise.all([
    page.waitForURL((u) => u.pathname.endsWith('/labs/awake-sim')),
    simLink.click(),
  ]);
  await page.waitForFunction(() => window.__awakeSimTest?.ready && window.__awakeSimTest.t1Ready, null, { timeout: 60000 });
  // Re-open with explicit ?test=1&seed=1337 for deterministic test seed & gated harness check
  await page.goto(new URL('/labs/awake-sim?test=1&seed=1337', base).href, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__awakeSimTest?.ready === true, null, { timeout: 60000 });
  await page.waitForFunction(() => window.__awakeSimTest?.t1Ready === true, null, { timeout: 30000 });
  assert.equal(loadedT1Gz, true, 'Expected gzipped template-t1.bin.gz (1.66 MB) to be loaded');
  await page.evaluate(() => document.fonts.ready);
  await nextFrames(page, 6);

  report.renderer = await page.evaluate(() => {
    const canvas = document.querySelector('#simViewport canvas');
    const gl = canvas?.getContext('webgl2') || canvas?.getContext('webgl');
    if (!gl) return 'unknown';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });

  // Verify credits, WCAG disclaimer, zero TractLab/DuLIP Battery misattribution, skip-link, footer naming, overflow
  const pageText = await page.locator('body').innerText();
  assert.match(pageText, /Educational draft, not a clinical tool/i);
  assert.match(pageText, /HCP S1200/);
  assert.match(pageText, /HCP1065/);
  assert.doesNotMatch(pageText, /TractLab/i);
  assert.doesNotMatch(pageText, /DuLIP Battery|Active DuLIP Task|Pre-Op DuLIP/i, 'Must not misattribute multimodal battery to DuLIP');

  const skipHref = await page.locator('a.skip-link').getAttribute('href');
  assert.match(skipHref, /labs\/awake-sim#simMain$/, `Skip-link must resolve to awake-sim#simMain, got ${skipHref}`);
  const footerText = await page.locator('footer.source-footer').innerText();
  for (const name of ['Testing Guide', 'Lesion Lab', 'Awake Mapping Simulator', '90-Second Puzzles', 'Case Conference', 'MIPS Corridors', 'Connections']) assert(footerText.includes(name), `footer names ${name}`);

  const draftStyle = await page.locator('.sim-draft-note').evaluate((el) => {
    const cs = getComputedStyle(el);
    return { color: cs.color, bg: cs.backgroundColor };
  });
  assert.equal(draftStyle.color, 'rgb(226, 232, 240)', `Expected high-contrast WCAG AAA disclaimer color, got ${draftStyle.color}`);

  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  assert(overflow.scrollWidth <= overflow.clientWidth + 1, `Horizontal overflow at 1440px: ${overflow.scrollWidth} > ${overflow.clientWidth}`);

  // Stage 1 Ergonomics: #simHud and #simToolPalette hidden; #batteryTaskList & #startMappingBtn ABOVE THE FOLD
  assert.equal(await page.locator('#simHud').isVisible(), false, '#simHud must be hidden during PREOP_BATTERY');
  assert.equal(await page.locator('#simToolPalette').isVisible(), false, '#simToolPalette must be hidden during PREOP_BATTERY');

  await measurePreop(page, report);
  const [listBox, ctaBox] = await Promise.all([
    page.locator('#batteryTaskList').boundingBox(),
    page.locator('#startMappingBtn').boundingBox(),
  ]);
  assert(listBox && listBox.y + listBox.height <= 900, `Expected #batteryTaskList above the fold at 1440x900, got ${JSON.stringify(listBox)}`);
  assert(ctaBox && ctaBox.y + ctaBox.height <= 880, `Expected #startMappingBtn above the fold at 1440x900, got ${JSON.stringify(ctaBox)}`);

  // Verify 3D WebGL viewport renders non-blank diffuse LGG tumor + Pre-Op T1 MRI tri-planar strip
  const vpInit = await page.evaluate(() => window.__awakeSimTest.getViewportDebug());
  assert.equal(vpInit.ready, true);
  assert.equal(vpInit.scenarioId, 'left-insular-opercular');
  assert(vpInit.visibleVoxelCount >= 30, `Expected intact target voxels, got ${vpInit.visibleVoxelCount}`);
  assert.equal(vpInit.xrayVisible, false);
  assert.equal(vpInit.brainShiftMm, 0);

  const canvasStats = await measureCanvasStats(page, '#simViewport canvas', { minWidth: 300, minHeight: 300 });
  assert(canvasStats.colorBuckets >= 8 && canvasStats.nonDarkPixels >= 200);

  const mriStats = {};
  for (const id of ['mriAxial', 'mriCoronal', 'mriSagittal']) {
    const st = await measureCanvasStats(page, `#${id}`, { minWidth: 50, minHeight: 50 });
    assert(st.colorBuckets >= 4 && st.nonDarkPixels >= 30, `Non-blank T1 MRI #${id}: ${JSON.stringify(st)}`);
    mriStats[id] = st.colorBuckets;
  }

  // Click-to-Expand High-Res MRI Lightbox (#mriLightboxDialog)
  await page.locator('#expandMriBtn').click();
  await page.locator('#mriLightboxDialog[open]').waitFor({ state: 'visible' });
  await nextFrames(page, 3);
  for (const id of ['mriLargeAxial', 'mriLargeCoronal', 'mriLargeSagittal']) {
    const lg = await measureCanvasStats(page, `#${id}`, { minWidth: 200, minHeight: 200 });
    assert(lg.colorBuckets >= 6 && lg.nonDarkPixels >= 200, `Non-blank high-res MRI #${id}: ${JSON.stringify(lg)}`);
  }
  await page.locator('#closeMriLightboxBtn').click();
  await page.waitForFunction(() => !document.getElementById('mriLightboxDialog')?.open);

  report.checks.push(
    `Stage 1 above-the-fold (HUD/tools hidden, CTA y=${Math.round(ctaBox.y + ctaBox.height)}<=880), 3D diffuse LGG (${canvasStats.colorBuckets} buckets), T1 MRI strip + 320px Lightbox verified`,
  );

  // 2. Stage 1 Multimodal Battery: Double-Task auto-swap, 360 s budget enforcement, Practice Mode unlock
  assert.equal(await page.evaluate(() => window.__awakeSimTest.stage), 'PREOP_BATTERY');
  assert.equal(await page.locator('#xrayToggle').isDisabled(), true);
  assert.equal(await page.locator('#startMappingBtn').isDisabled(), true);

  await page.locator('#batteryTaskList label[data-task-id="do80_naming"] input').check();
  await page.locator('#batteryTaskList label[data-task-id="finger_tapping"] input').check();
  await page.locator('#batteryTaskList label[data-task-id="double_task"] input').check();
  assert.equal(await page.locator('#batteryTaskList label[data-task-id="do80_naming"] input').isChecked(), false, 'Double-Task must auto-swap out DO-80');
  assert.equal(await page.locator('#batteryTaskList label[data-task-id="finger_tapping"] input').isChecked(), false, 'Double-Task must auto-swap out Limb Movement');
  assert.equal(await page.locator('#batterySynergyPill').isVisible(), true, 'Synergy pill must show when Double-Task is active');

  for (const id of ['counting', 'pptt_semantic', 'repetition_phonological', 'line_bisection', 'visual_field_naming']) {
    await page.locator(`#batteryTaskList label[data-task-id="${id}"] input`).check();
  }
  assert.equal(await page.locator('#batteryValidation').getAttribute('data-error'), 'true');
  assert.equal(await page.locator('#startMappingBtn').isDisabled(), true, 'Graded Mode must block >360 s battery');

  const overRes = await page.evaluate(() =>
    window.__awakeSimTest.dispatch({
      type: 'SELECT_BATTERY',
      taskIds: ['counting', 'double_task', 'pptt_semantic', 'repetition_phonological', 'line_bisection', 'visual_field_naming'],
    }),
  );
  assert.equal(overRes.event.ok, false);
  assert.equal(overRes.event.reason, 'budget_exceeded');

  // Practice Mode unlocks budget (keeps #startMappingBtn enabled even over 360 s)
  await page.locator('#modePractice').click();
  assert.equal(await page.locator('#startMappingBtn').isDisabled(), false, 'Practice Mode must unlock mapping budget');
  await page.locator('#modeGraded').click();
  assert.equal(await page.locator('#startMappingBtn').isDisabled(), true, 'Returning to Graded Mode re-enforces 360 s budget');

  // Trim to optimal 4-task loadout (275 / 360 s)
  await page.locator('#batteryTaskList label[data-task-id="line_bisection"] input').uncheck();
  await page.locator('#batteryTaskList label[data-task-id="visual_field_naming"] input').uncheck();
  assert.equal(await page.locator('#batteryValidation').getAttribute('data-error'), 'false');
  assert.equal(await page.locator('#startMappingBtn').isDisabled(), false);

  await captureWindowScreenshot(
    page,
    'clean-01-preop-1440.png',
    'Stage 1 above-the-fold mapping battery, MRI preview, matte LGG',
  );

  await page.locator('#startMappingBtn').click();
  await page.waitForFunction(() => window.__awakeSimTest.stage === 'CORTICAL_MAPPING');
  assert.equal(await page.locator('#preopPanel').isVisible(), false);
  assert.equal(await page.locator('#stimEcogPanel').isVisible(), true);
  report.checks.push('Stage 1 Multimodal Battery: Double-Task auto-swap, 360 s Graded cap, Practice unlock, and Stage 2 entry verified');
}
