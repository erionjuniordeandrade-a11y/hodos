// Resident-facing six-step tutorial walkthrough using real browser controls and canvas input.
import assert from 'node:assert/strict';
import { desktop, laptop } from './awake_sim_layout.mjs';
import { setRangeValue, triggerAfterdischarge } from './awake_sim_helpers.mjs';

const tutorial = (page) => page.evaluate(() => window.__awakeSimTest.getTutorialState());

async function waitForStep(page, stepId) {
  await page.waitForFunction((id) => window.__awakeSimTest.getTutorialState().stepId === id, stepId);
}

async function clickHintedCanvasPoint(page, expectedSurface) {
  const before = await page.evaluate(() => window.__awakeSimTest.getState().stimHistory.length);
  const point = await page.evaluate(() => window.__awakeSimTest.getViewportDebug().tutorialHintClientPoint);
  assert(point && Number.isFinite(point.x) && Number.isFinite(point.y), 'Expected projected tutorial target on the canvas');
  await page.mouse.click(point.x, point.y);
  await page.waitForFunction(
    ({ previous, surface }) => {
      const state = window.__awakeSimTest.getState();
      return state.stimHistory.length > previous && state.lastStimResult?.surface === surface;
    },
    { previous: before, surface: expectedSurface },
    { timeout: 8000 },
  );
}

export async function verifyTutorialWalkthrough(page, options) {
  for (const size of [desktop, laptop]) {
    await page.setViewportSize(size);
    await completeWalkthrough(page, options);
  }
  await page.setViewportSize(desktop);
}

async function completeWalkthrough(page, { base, report }) {
  await page.goto(new URL('/labs/awake-sim?test=1&seed=1337', base).href, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__awakeSimTest?.ready && window.__awakeSimTest?.t1Ready, null, { timeout: 60000 });
  assert.equal(await page.evaluate(() => window.__awakeSimTest.scenarioId), 'left-insular-opercular');
  assert.equal(await page.evaluate(() => window.__awakeSimTest.mode), 'graded');
  assert.equal(await page.locator('#modeGraded').getAttribute('aria-pressed'), 'true');
  // Graded mode hides the optimal battery (9027576); the tutorial switches to Practice, where Load Optimal returns.
  assert.equal(await page.locator('#selectRecommendedBtn').isVisible(), false, 'Load Optimal is hidden in Graded Mode');

  await page.locator('#startTutorialBtn').click();
  await waitForStep(page, 'battery');
  assert.equal(await page.evaluate(() => window.__awakeSimTest.mode), 'practice', 'Starting tutorial should switch Graded Mode to Practice Mode');
  assert.equal((await tutorial(page)).status, 'active');

  await page.locator('#selectRecommendedBtn').click();
  assert.equal(await page.locator('#startMappingBtn').isDisabled(), false);
  await page.locator('#startMappingBtn').click();
  await waitForStep(page, 'calibrate');
  assert.equal(await page.evaluate(() => window.__awakeSimTest.stage), 'CORTICAL_MAPPING');
  assert.equal(await page.locator('#stimModePenfield').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#stimAmplitudeVal').innerText(), '1.5 mA');
  await page.locator('#stimAmplitudeUp').click();
  await page.locator('#stimAmplitudeUp').click();
  assert.equal(await page.locator('#stimAmplitudeVal').innerText(), '2.5 mA');
  await page.waitForFunction(() => window.__awakeSimTest.getViewportDebug().tutorialHintVisible);

  for (let attempt = 0; attempt < 6 && (await tutorial(page)).stepId === 'calibrate'; attempt++) {
    if (attempt === 2) await page.locator('#stimAmplitudeUp').click();
    if (attempt === 4) await page.locator('#stimAmplitudeUp').click();
    await clickHintedCanvasPoint(page, 'cortical');
    const state = await page.evaluate(() => window.__awakeSimTest.getState());
    if (state.lastStimulation?.deficitTriggered) break;
    if (state.simState === 'RESPONSE_WINDOW') {
      await page.waitForFunction(() => ['IDLE', 'AFTERDISCHARGE'].includes(window.__awakeSimTest.simState));
    }
  }
  await waitForStep(page, 'classify_tag');
  const positive = await page.evaluate(() => window.__awakeSimTest.getState().lastStimulation);
  assert.equal(positive.deficitTriggered, true, 'The cortical tutorial click should produce an observable positive response');
  assert.equal(positive.trueDeficit, 'speech_arrest', 'The vPMC target should produce a speech-arrest response');
  assert.equal(await page.locator('#deficitClassifier').isVisible(), true);
  const rawResponse = await page.locator('#responseFeed .sim-feed-item .sim-feed-text').first().innerText();
  assert(rawResponse.trim().length > 0, 'Expected a raw patient response to classify');
  await page.locator(`#deficitClassifierChips [data-classify-deficit="${positive.trueDeficit}"]`).click();
  await page.locator('#dropLastSiteTagBtn').waitFor({ state: 'visible' });
  assert.match(await page.locator('#dropLastSiteTagBtn').innerText(), /Drop Tag:/);
  await page.locator('#dropLastSiteTagBtn').click();
  await waitForStep(page, 'ecog_ad');
  assert.equal(await page.evaluate(() => window.__awakeSimTest.getState().tags.length), 1);

  const corticalSite = await page.evaluate(() => window.__awakeSimTest.getScenario().craniotomy_window.exposedCorticalSites[0].point);
  assert.equal(await triggerAfterdischarge(page, corticalSite), true, 'Tutorial must reach an active ECoG afterdischarge');
  assert.equal(await page.locator('#ecogAdBanner').isVisible(), true);
  await page.locator('#coldIrrigationBtn').click();
  assert.equal(await page.evaluate(() => window.__awakeSimTest.simState), 'RECOVERY');
  assert.equal(await page.locator('#adStepDownBanner').isVisible(), true);
  await page.locator('#stepDownBtn').click();
  await waitForStep(page, 'subcortical');
  assert.equal(await page.evaluate(() => window.__awakeSimTest.getState().calibration.postAdStepDownPending), false);
  await page.waitForFunction(() => window.__awakeSimTest.simState === 'IDLE');

  await page.locator('#advanceStageBtn').click();
  await page.waitForFunction(() => window.__awakeSimTest.stage === 'SUBCORTICAL_RESECTION');
  await page.locator('#simToolPalette [data-tool="aspirator"]').click();
  const beforeResection = await page.evaluate(() => window.__awakeSimTest.getState().resectedVoxelIds.length);
  const lesionTarget = await page.evaluate(() => window.__awakeSimTest.getViewportDebug().tutorialHintClientPoint);
  assert(lesionTarget && Number.isFinite(lesionTarget.x) && Number.isFinite(lesionTarget.y), 'Expected projected lesion-center tutorial target');
  await page.mouse.click(lesionTarget.x, lesionTarget.y);
  await page.waitForFunction(() => {
    const hit = window.__awakeSimTest.getViewportDebug().lastHit;
    return hit?.surface === 'tumor' && Boolean(hit.voxelId);
  });
  await waitForStep(page, 'debrief');
  await page.waitForFunction(() => window.__awakeSimTest.getState().resectedVoxelIds.length > 0);
  const firstResection = await page.evaluate(() => ({
    count: window.__awakeSimTest.getState().resectedVoxelIds.length,
    hit: window.__awakeSimTest.getViewportDebug().lastHit,
  }));
  assert(firstResection.count > beforeResection);
  assert.equal(firstResection.hit.surface, 'tumor');

  const secondTarget = await page.evaluate(() => {
    const state = window.__awakeSimTest.getState();
    const center = state.scenario.tumor_mesh.center;
    const removed = new Set(state.resectedVoxelIds);
    for (const voxel of state.voxels) {
      const distance = Math.hypot(voxel.x - center[0], voxel.y - center[1], voxel.z - center[2]);
      if (removed.has(voxel.id) || distance < 9) continue;
      const client = window.__awakeSimTest.projectWorldPointToClient([voxel.x, voxel.y, voxel.z]);
      if (client) return { client, voxelId: voxel.id };
    }
    return null;
  });
  assert(secondTarget, 'Expected a visible second voxel target across the cavity');
  if (await page.locator('#applyCottonoidBtn').isVisible()) {
    await page.locator('#applyCottonoidBtn').click();
    await page.waitForFunction(() => !window.__awakeSimTest.getState().hemostasis?.active);
  }
  await page.mouse.click(secondTarget.client.x, secondTarget.client.y);
  await page.waitForFunction((count) => window.__awakeSimTest.getState().resectedVoxelIds.length > count, firstResection.count);
  const secondResection = await page.evaluate(() => ({
    count: window.__awakeSimTest.getState().resectedVoxelIds.length,
    hit: window.__awakeSimTest.getViewportDebug().lastHit,
  }));
  assert(secondResection.count > firstResection.count, 'A second real canvas click across the cavity should remove additional voxels');
  assert(['tumor', 'subcortical'].includes(secondResection.hit.surface));
  assert.notEqual(secondResection.hit.voxelId, null);

  await page.locator('#closeCavityBtn').click();
  assert.equal(await page.locator('#confirmCloseCavityBtn').isVisible(), true, 'Tutorial close action must expose explicit confirmation');
  assert.equal(await page.locator('#cancelCloseCavityBtn').isVisible(), true, 'Tutorial close action must expose explicit cancellation');
  await page.locator('#confirmCloseCavityBtn').click();
  await page.waitForFunction(() => window.__awakeSimTest.stage === 'DEBRIEF');
  await page.waitForFunction(() => window.__awakeSimTest.getTutorialState().status === 'completed');
  const frames = await page.evaluate(() => window.__awakeSimTest.getReplayFrames());
  assert(frames.length > 1, 'Expected tutorial actions in the 3D debrief replay');
  await setRangeValue(page, '#debriefScrubber', Math.min(3, frames.length - 1));
  const selectedFrame = Math.min(3, frames.length - 1);
  assert.equal(await page.evaluate(() => window.__awakeSimTest.getViewportDebug().replayFrameIndex), selectedFrame);
  assert.equal(await page.locator('#debriefScorecard .sim-score-card').count(), 4);
  assert.equal((await tutorial(page)).status, 'completed');
  assert.doesNotMatch(await page.locator('#simAnnounce').textContent(), /score|grade|accuracy/i);
  assert.equal(await page.locator('#tutorialCoachCard').isVisible(), false);

  report.checks.push('Six-step Practice Mode tutorial: optimal battery, cortical response and call, quick tag, ECoG irrigation and step-down, Aspirator resection, and X-Ray Debrief replay verified');

  await page.locator('.sim-guide-shortcut').click();
  await waitForStep(page, 'battery');
  await page.locator('#startMappingBtn').click();
  await waitForStep(page, 'calibrate');
  assert.equal(await page.evaluate(() => window.__awakeSimTest.stage), 'CORTICAL_MAPPING');
  await page.waitForFunction(() => window.__awakeSimTest.getViewportDebug().tutorialHintVisible);
  assert.equal((await tutorial(page)).status, 'active');
  assert.equal(await page.evaluate(() => window.__awakeSimTest.getViewportDebug().tutorialHintVisible), true);
  await page.locator('#tutorialCoachCard [data-tutorial-action="exit"]').click();
  await page.waitForFunction(() => window.__awakeSimTest.getTutorialState().status === 'exited');
  assert.equal(await page.locator('#tutorialCoachCard').isVisible(), false);
  assert.equal(await page.evaluate(() => window.__awakeSimTest.getViewportDebug().tutorialHintVisible), false);
  assert.equal(await page.evaluate(() => window.__awakeSimTest.mode), 'practice');
  await page.locator('#modeGraded').click();
  await page.waitForFunction(() => window.__awakeSimTest.mode === 'graded');
  assert.equal(await page.evaluate(() => window.__awakeSimTest.getViewportDebug().tutorialHintVisible), false, 'A tutorial target must not leak into Graded Mode');
  report.checks.push('Graded Optimal Battery, active tutorial target, Exit action, and target clearing on return to Graded Mode verified');
}
