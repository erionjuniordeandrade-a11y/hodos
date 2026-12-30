// Run against a built site, including production. Use only public controls, real
// pointer hits in the initial view, observed patient answers and the exported log.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const arg = key => process.argv.find(a => a.startsWith('--' + key + '='))?.slice(key.length + 3);
const baseURL = arg('url');
assert(baseURL, 'Pass --url=http://127.0.0.1:PORT');
const out = arg('out') || 'output/awake-language';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const frontal = {
  id: 'left-insular-opercular', task: 'counting', control: [581, 555],
  point: [437, 495], call: 'speech_arrest', cue: /\[silent\]/i,
};
const posterior = {
  id: 'left-posterior-temporal', task: 'do80_naming', control: [581, 555],
  point: [509, 459], call: 'anomia', cue: /I know it, I can’t say it/i,
};
const reading = {
  task: 'reading_aloud', point: [552, 600],
  call: 'reading_error', cue: /I can see the letters.*\nAfter release.*Now I can/,
};
const repeat = {
  task: 'repetition_phonological', point: [509, 411],
  call: 'phonological_paraphasia', cue: /[a-z]+-[a-z]+-[a-z]+\.\.\./i,
};

async function checkCase(spec) {
  const page = await browser.newPage({ baseURL, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const click = selector => page.locator(selector).click();
  const expected = [];
  async function trial({ task, point, call, cue }) {
    assert.equal(await page.locator('#activeTaskSelect').inputValue(), task);
    assert.equal(await page.locator('#stimAmplitudeVal').innerText(), '1.5 mA');
    await page.mouse.move(...point);
    await page.mouse.click(...point);
    await page.locator('#deficitClassifier[data-awaiting=true]').waitFor();
    const response = await page.locator('#responseFeed .sim-feed-text').innerText();
    assert.match(response, cue);
    assert.doesNotMatch(response, /speech arrest|anomia|paraphasia|cortical site|_L\b|_R\b/i);
    assert.match(await page.locator('#lastResponseBadge').innerText(), /observe & call/i);
    assert.equal(await page.locator('#classifierFeedback').isVisible(), false);
    if (call !== 'normal') assert.match(response, /^During stimulation .+\nAfter release .+/);
    console.log(spec.id, task, point, response);
    if (!expected.some(t => t.call === call)) {
      await page.screenshot({ path: out + '/' + spec.id + '-' + call + '.png' });
    }
    await click('[data-classify-deficit="' + call + '"]');
    if (call === 'normal') {
      assert.match(await page.locator('#dropLastSiteTagBtn').innerText(), /No change on task/i);
    }
    expected.push({ task, call });
  }
  try {
    await page.goto('/labs/awake-sim?mode=graded&case=' + spec.id + '&seed=1337', { waitUntil: 'domcontentloaded' });
    await page.locator('#simViewport canvas').waitFor();
    await page.locator('#simViewportStatus').waitFor({ state: 'hidden' });
    await click('.sim-task-item[data-task-id="' + spec.task + '"]');
    if (spec === posterior) {
      for (const { task } of [repeat, reading]) await click('.sim-task-item[data-task-id="' + task + '"]');
    }
    await click('#startMappingBtn');
    await page.locator('body[data-stage="CORTICAL_MAPPING"]').waitFor();
    await trial({ task: spec.task, point: spec.control, call: 'normal',
      cue: spec === frontal ? /counts smoothly/ : /This is a cat\./i });
    await trial(spec);
    await trial(spec);
    assert.match(await page.locator('#calibrationStatus').innerText(), /Exercise setting locked/);
    if (spec === posterior) {
      await page.locator('#activeTaskSelect').selectOption(repeat.task);
      await trial(repeat);
      await page.locator('#activeTaskSelect').selectOption(reading.task);
      for (const kind of ['word', 'pseudoword']) {
        const prompt = await page.locator('#stimulusVisual').innerText();
        assert.ok(prompt.includes('Read this ' + kind + ' aloud'));
        assert.match(prompt, /Baseline.*correctly/);
        await trial(reading);
      }
    }
    await click('#closeCavityBtn');
    await click('#confirmCloseCavityBtn');
    const [download] = await Promise.all([page.waitForEvent('download'), click('#exportJsonBtn')]);
    const log = JSON.parse(await readFile(await download.path(), 'utf8'));
    assert.equal(log.mode, 'blind');
    assert.equal(log.scenarioId, spec.id);
    assert.equal(log.calibration.calibrationMethod, 'positive_response');
    const events = log.timeline.filter(t => t.action === 'COMPLETE_STIMULATION').map(t => t.detail);
    if (spec === posterior) {
      assert.deepEqual(events.filter(t => t.activeTaskId === reading.task).map(t => t.readingItem), ['garden', 'miplen']);
      assert.match(await page.locator('#debriefSummary').innerText(), /2 valid reading trials with 2 disruptions/);
    }
    assert.equal(events.length, expected.length);
    assert.equal(log.classifications.length, expected.length);
    assert.equal(log.falseNegatives.length, 0);
    expected.forEach(({ task, call }, i) => {
      assert.equal(events[i].trueDeficit, call);
      assert.equal(events[i].activeTaskId, task);
      assert.equal(events[i].hitTractId, null);
      assert.equal(Boolean(events[i].corticalSiteId), call !== 'normal');
      assert.equal(log.classifications[i].classifiedDeficit, call);
      assert.equal(log.classifications[i].correct, true);
    });
    assert.deepEqual(errors, []);
    console.log('Verified Graded observations, confirmation and exported calls for', spec.id);
  } catch (error) {
    await page.screenshot({ path: out + '/' + spec.id + '-failure.png' }).catch(() => {});
    throw error;
  } finally {
    await page.close();
  }
}

try {
  await checkCase(frontal);
  await checkCase(posterior);
} finally {
  await browser.close();
}
