// Exercise the exported lab through visible controls. Only the click projection,
// clock expiry and render counters use the simulator's local test interface.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { checkLabels, checkPhoneText } from './awake_sim_layout.mjs';
import { measureCanvasStats, nextFrames } from './awake_sim_helpers.mjs';

const arg = name => process.argv.find(a => a.startsWith('--' + name + '='))?.split('=')[1];
const baseURL = arg('url');
assert(baseURL, 'Pass --url=http://127.0.0.1:PORT');
const out = arg('out') || 'output/awake-rehearsal';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

// A score can cross into the next card even when the page width still fits.
async function checkScorecard(page) {
  await nextFrames(page);
  const heads = page.locator('#debriefScorecard .sim-score-head, #debriefDiagnosticScore .sim-score-head');
  assert.equal(await heads.count(), 5);
  const clipped = await heads.evaluateAll(rows => rows.filter(row => {
    const box = row.getBoundingClientRect();
    const card = row.parentElement.getBoundingClientRect();
    if (box.left < card.left || box.right > card.right || row.children.length !== 1) return true;
    return [...row.children].some(child => {
      const r = child.getBoundingClientRect();
      return !r.width || r.left < box.left - 0.5 || r.right > box.right + 0.5 || child.scrollWidth > child.clientWidth + 1;
    });
  }).map(row => row.innerText));
  assert.deepEqual(clipped, [], 'Each label must stay inside its own heading');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
}

// Software WebGL must leave enough frames for the controls while the field is still.
async function gradedIdleField() {
  const page = await browser.newPage({ baseURL, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const frames = () => page.evaluate(() => window.__awakeSimTest.getViewportDebug().renderedFrames);
  try {
    await page.goto('/labs/awake-sim?case=left-insular-opercular&mode=graded&seed=1337');
    await page.waitForFunction(() => window.__awakeSimTest?.ready, null, { timeout: 60000 });
    await page.locator('.sim-task-item[data-task-id="counting"]').click();
    await page.locator('#startMappingBtn').click();
    await page.locator('body[data-stage="CORTICAL_MAPPING"]').waitFor();
    await page.mouse.move(0, 0);
    await nextFrames(page, 6);
    const idle = await frames();
    await nextFrames(page, 6);
    assert.equal(await frames(), idle, 'Reuse the static graded field');
    await page.mouse.move(437, 495);
    const canvas = page.locator('#simViewport canvas');
    assert.equal(await canvas.evaluate(el => el.style.cursor), 'none', 'Probe is over the cortex');
    await nextFrames(page);
    assert.ok(await frames() > idle, 'Show the probe');
    const exit = await canvas.evaluateHandle(el => {
      const sample = {};
      el.addEventListener('pointerleave', () => {
        sample.frame = window.__awakeSimTest.getViewportDebug().renderedFrames;
      }, { once: true });
      return sample;
    });
    await page.mouse.move(0, 0);
    await nextFrames(page);
    const after = await frames();
    const atExit = (await exit.jsonValue()).frame;
    assert.ok(atExit >= idle && after > atExit, 'Redraw to remove the probe');
    await nextFrames(page, 6);
    assert.equal(await frames(), after, 'Return to idle after the probe leaves');
    console.log('PASS graded idle field and probe exit');
  } finally {
    await page.close();
  }
}

// Check the narrow layout separately from the graded rehearsal and its export.
async function narrowScorecard() {
  const page = await browser.newPage({
    baseURL, viewport: { width: 320, height: 844 }, hasTouch: true, deviceScaleFactor: 2, reducedMotion: 'reduce',
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(45000);
  try {
    await page.goto('/labs/awake-sim?case=right-parietal&mode=practice&seed=1337');
    await page.waitForFunction(() => window.__awakeSimTest?.ready, null, { timeout: 60000 });
    await page.locator('#startMappingBtn').click();
    await page.locator('#closeCavityBtn').click();
    await page.locator('#confirmCloseCavityBtn').click();
    await page.locator('#debriefScorecard').waitFor();
    await checkScorecard(page);
    await checkPhoneText(page);
    await page.locator('#debriefScorecard').screenshot({ path: out + '/phone-09-scores-320.png', scale: 'css' });
    const rendered = () => page.evaluate(() => window.__awakeSimTest.getViewportDebug().renderedFrames);
    const idle = await rendered();
    assert.ok(idle > 0);
    await nextFrames(page, 6);
    assert.equal(await rendered(), idle, 'An idle debrief should reuse the rendered field');
    for (const width of [390, 320]) {
      const before = await rendered();
      await page.setViewportSize({ width, height: 844 });
      await checkScorecard(page);
      assert.ok(await rendered() > before, 'Redraw the field after resizing');
    }
    const canvas = page.locator('#simViewport canvas');
    await canvas.scrollIntoViewIfNeeded();
    await canvas.hover();
    const beforeZoom = await rendered();
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -40);
    await page.keyboard.up('Control');
    await page.waitForFunction(n => window.__awakeSimTest.getViewportDebug().renderedFrames > n, beforeZoom);
    const beforeReplay = await rendered();
    await page.locator('#debriefPlayBtn').click();
    await page.waitForFunction(n => {
      const view = window.__awakeSimTest.getViewportDebug();
      return view.replayFrameIndex !== null && view.renderedFrames > n;
    }, beforeReplay);
    await page.locator('#retryCaseBtn').click();
    await page.locator('body[data-stage="PREOP_BATTERY"]').waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS debrief scorecard', 320);
  } finally {
    await page.close();
  }
}

async function rehearse(mobile) {
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  const page = await browser.newPage({ baseURL, viewport, reducedMotion: 'reduce', hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(45000);
  const click = selector => page.locator(selector).click();
  const choose = name => page.getByRole('dialog').getByRole('button', { name, exact: true }).click();
  const phase = name => page.locator(`body[data-rehearsal="${name}"]`).waitFor();
  const stage = () => page.locator('body').getAttribute('data-stage');
  const shot = async name => {
    await nextFrames(page);
    await page.screenshot({ path: `${out}/${mobile ? 'phone' : 'desktop'}-${name}.png`, scale: 'css' });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    assert.equal(await page.locator('#orDialog').evaluate(el => el.scrollWidth - el.clientWidth), 0);
    await checkLabels(page);
    if (mobile) await checkPhoneText(page);
  };
  const ready = () => page.waitForFunction(() => window.__awakeSimTest?.ready && window.__awakeSimTest.t1Ready, null, { timeout: 60000 });
  try {
    const query = mobile ? 'case=right-parietal' : 'rehearsal=1';
    await page.goto('/labs/awake-sim?seed=1337&' + query);
    await ready();
    if (mobile) {
      const [guide, toggle] = await page.locator('#simModeBar').evaluate(bar =>
        ['.sim-guide-shortcut', '#simDrawerToggle'].map(selector => bar.querySelector(selector).getBoundingClientRect().top));
      assert.ok(Math.abs(guide - toggle) < 4, 'The mode bar buttons share one row on a phone');
      await click('.sim-task-item[data-task-id="line_bisection"]');
      await click('#startRehearsalBtn');
    }
    await phase('timeout');
    await shot('01-timeout');
    await choose(mobile ? 'Left hemisphere' : 'Right hemisphere');
    assert.match(await page.locator('#orFeedback').innerText(), /side/);
    await choose(mobile ? 'Right hemisphere' : 'Left hemisphere');
    await choose('Present the first task');
    await choose('Record baseline');
    assert.match(await page.locator('#orFeedback').innerText(), /missed/);
    if (mobile) assert.equal(await page.locator('#orStimulus .stim-line-mark').count(), 0);
    await choose('Check in and repeat');
    await shot('01b-contact');
    await choose('Present task');
    for (let i = 0; i < (mobile ? 1 : 4); i++) {
      await phase('response');
      if (i === 0) await shot('02-baseline');
      if (mobile) {
        const line = await page.locator('#orStimulus .stim-line-svg').evaluate(el =>
          [...el.querySelectorAll('line')].map(l => [getComputedStyle(l).stroke, getComputedStyle(l).transform]));
        assert.equal(line.length, 3);
        assert.ok(line.every(([stroke, transform]) => stroke !== 'none' && transform === 'none'), 'Visible, correctly positioned bisection marks');
      }
      await choose('Record baseline');
    }
    await phase('reference');
    assert.equal(await page.evaluate(() => document.querySelector('#ecogCanvas').width <= 1024), true);
    assert.equal(await stage(), 'PREOP_BATTERY');
    assert.equal(await page.evaluate(() => window.__awakeSimTest.getState().elapsedSec), 0);
    assert.ok((await measureCanvasStats(page, '#orMep')).nonDarkPixels > 10);
    await shot('03-monitor');
    await choose('Start cortical mapping');
    await phase('field');
    assert.equal(await stage(), 'CORTICAL_MAPPING');
    assert.equal(await page.locator('#advanceStageBtn').isDisabled(), mobile, 'Only the graded case requires prior calibration and mapping');
    await click('#orCheck');
    await page.keyboard.press('4');
    assert.equal(await page.locator('body').getAttribute('data-tool'), 'bipolar');
    await choose('Lower');
    assert.match(await page.locator('#orFeedback').innerText(), /Compare/);
    await choose('Unchanged');
    await choose('Speech unchanged');
    await choose('Record check and resume');
    await phase('field');
    await shot('04-mapping');
    if (mobile) {
      // The X-ray label, stage numbers and field labels only show on wider phones and small tablets.
      await page.setViewportSize({ width: 768, height: 1024 });
      await nextFrames(page);
      await checkPhoneText(page);
      await page.setViewportSize(viewport);
      await nextFrames(page);
    }
    if (!mobile) {
      await click('#advanceStageBtn');
      await choose('Unchanged');
      await choose('Speech unchanged');
      await choose('Return to mapping');
      await click('#stimAmplitudeUp');
      await click('#stimAmplitudeUp');
      const hit = async point => {
        await nextFrames(page);
        const client = await page.evaluate(p => window.__awakeSimTest.projectWorldPointToClient(p), point);
        assert.ok(client);
        await page.mouse.click(client.x, client.y);
      };
      await hit([-48.8, -7.3, 24.3]);
      await page.locator('#deficitClassifier').waitFor({ state: 'visible' });
      assert.match(await page.locator('#orCall').innerText(), /Record your call/);
      await click('#closeCavityBtn');
      await phase('field');
      assert.equal(await page.locator('#orDialog').isVisible(), false);
      await click('[data-classify-deficit="speech_arrest"]');
      await click('#dropLastSiteTagBtn');
      await click('#lockThresholdBtn');
      await click('#advanceStageBtn');
      await phase('handoff');
      await choose('Unchanged');
      await choose('Speech unchanged');
      await shot('05-handoff');
      await choose('Enter resection');
      assert.equal(await stage(), 'SUBCORTICAL_RESECTION');
      await click('#simToolPalette [data-tool="aspirator"]');
      await hit([-38, 0, 8]);
      await page.waitForFunction(() => window.__awakeSimTest.getState().resectedVoxelIds.length > 0);
      await shot('06-resection');
      if (await page.locator('#applyCottonoidBtn').isVisible()) {
        assert.equal(await page.locator('#orCheck').isDisabled(), true);
        await click('#applyCottonoidBtn');
      }
    }
    await click('#closeCavityBtn');
    await phase('signout');
    // The entire four-channel source must reach the review canvas, including at DPR 2.
    assert.equal(await page.evaluate(() => {
      const copy = document.getElementById('orEcog');
      const expected = document.createElement('canvas');
      expected.width = copy.width;
      expected.height = copy.height;
      expected.getContext('2d').drawImage(document.getElementById('ecogCanvas'), 0, 0, copy.width, copy.height);
      return expected.toDataURL() === copy.toDataURL();
    }), true, 'Uncropped ECoG snapshot');
    await page.keyboard.press('Escape');
    await phase('field');
    await click('#closeCavityBtn');
    const signals = await page.locator('#orSignals').innerText();
    await choose(signals.includes('stable') ? 'Unchanged' : 'Lower');
    await shot('06b-speech');
    if (!signals.includes('fluent')) {
      await choose('Speech unchanged');
      assert.match(await page.locator('#orFeedback').innerText(), /speech/i);
    }
    await choose(signals.includes('fluent') ? 'Speech unchanged' : 'Speech changed');
    assert.equal(await page.locator('[data-action="CLOSE"]').isDisabled(), true);
    if (mobile) await page.setViewportSize({ ...viewport, height: 480 });
    const reason = page.locator('#orReason');
    await reason.focus();
    await reason.selectOption(mobile ? 'Mapping only' : 'Planned endpoint');
    await nextFrames(page);
    assert(await reason.evaluate(el => el === document.activeElement), 'Keep keyboard focus on the reason');
    assert(await page.getByRole('button', { name: 'Confirm closure' }).evaluate(el => {
      const rect = el.getBoundingClientRect();
      const dialog = el.closest('dialog').getBoundingClientRect();
      return !el.disabled && rect.top >= Math.max(0, dialog.top) && rect.bottom <= Math.min(innerHeight, dialog.bottom);
    }), 'Choosing a reason must leave confirmation in view');
    await shot('07-closing');
    await choose('Confirm closure');
    if (mobile) await page.setViewportSize(viewport);
    await phase('debrief');
    assert.equal(await stage(), 'DEBRIEF');
    assert.equal(await page.locator('#hemostasisBanner').isVisible(), false);
    await click('#orRecord summary');
    await shot('08-debrief');
    await checkScorecard(page);
    const exportButton = page.getByRole('button', { name: 'Export Session JSON', exact: true });
    await exportButton.scrollIntoViewIfNeeded();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      exportButton.click(),
    ]);
    const { rehearsal, timeline } = JSON.parse(await readFile(await download.path(), 'utf8'));
    assert.equal(rehearsal.samples[0].attempts, 2);
    assert.equal(rehearsal.samples.length, mobile ? 1 : 4);
    assert.deepEqual(rehearsal.notes.map(n => n.phase), mobile ? ['check', 'signout'] : ['check', 'handoff', 'signout']);
    assert.equal(rehearsal.reason, mobile ? 'Mapping only' : 'Planned endpoint');
    assert.equal(timeline.at(-1).action, 'CLOSE_CAVITY');
    console.log('PASS rehearsal export', viewport.width);
    await click('#retryCaseBtn');
    await phase('off');
    assert.equal(await page.locator('#orRecord').count(), 0);
    assert.equal(await page.evaluate(() => window.__awakeSimTest.getExportLog().rehearsal), undefined);
    await click('#modePractice');
    await click('#startRehearsalBtn');
    await choose(mobile ? 'Right hemisphere' : 'Left hemisphere');
    await choose('Check hearing and comfort');
    await choose('Present task');
    await page.keyboard.press('Escape');
    await phase('off');
    await click('#startMappingBtn');
    assert.equal(await stage(), 'CORTICAL_MAPPING');
    assert.equal(await page.locator('#orTeam').isVisible(), false);
    if (!mobile) {
      // Mid-case mode changes reset to a clean graded pre-op, even in OR mode.
      await click('#modeGraded');
      await click('.sim-task-item[data-task-id="counting"]');
      const startSingle = async () => {
        await click('#startRehearsalBtn');
        await choose('Left hemisphere');
        await choose('Check hearing and comfort');
        await choose('Present task');
        await choose('Record baseline');
        await choose('Start cortical mapping');
        await phase('field');
      };
      await startSingle();
      await click('#modePractice');
      await click('#modeGraded');
      await phase('off');
      assert.equal(await stage(), 'PREOP_BATTERY');
      assert.equal(await page.locator('#orTeam').isVisible(), false);
      await click('.sim-task-item[data-task-id="counting"]');
      await startSingle();
      await page.evaluate(() => window.__awakeSimTest.dispatch({ type: 'TICK_TIME', deltaSec: 9999 }));
      await phase('field');
      assert.equal(await stage(), 'CORTICAL_MAPPING');
      assert.equal(await page.evaluate(() => window.__awakeSimTest.getExportLog().rehearsal), undefined, 'No sign-out record before voluntary closure');
    }
    assert.deepEqual(errors, []);
    console.log('PASS rehearsal', viewport.width, rehearsal.reason, rehearsal.notes.length, 'recorded readbacks');
  } catch (e) {
    console.error(e, errors, await stage(), await page.locator('body').getAttribute('data-rehearsal'));
    await page.screenshot({ path: out + '/failure.png' }).catch(err => console.error(err.message));
    throw e;
  } finally {
    await page.close();
  }
}

try {
  await rehearse(false);
  await rehearse(true);
  await narrowScorecard();
  await gradedIdleField();
} finally {
  await browser.close();
}
