// Graded motor, attention and semantic responses on the exported site.
// No private simulator hook, synthetic world coordinates or threshold changes.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const arg = key => process.argv.find(a => a.startsWith('--' + key + '='))?.slice(key.length + 3);
const baseURL = arg('url');
assert(baseURL, 'Pass --url=http://127.0.0.1:PORT');
const out = arg('out') || 'output/awake-motor-cognition';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const cases = [
  {
    id: 'left-sma-frontal', tasks: ['finger_tapping'], trials: [
      { at: [437, 591], motion: 'moving', call: 'normal', cue: /steady contralateral limb movement/ },
      { at: [485, 459], motion: 'still', call: 'motor_arrest', cue: /hand stops.*\n.*movement resumes/ },
      { at: [641, 519], motion: 'jerk', call: 'mep_twitch', cue: /hand jerks briefly.*\n.*hand relaxes/, hf: true },
    ],
  },
  {
    id: 'right-parietal', tasks: ['line_bisection', 'double_task'], trials: [
      { at: [557, 399], call: 'normal', cue: /near the middle/ },
      { at: [473, 471], call: 'neglect_shift', cue: /far to the right \(\+\d+\.\d% off center\)/ },
      { at: [569, 495], call: 'neglect_shift', task: 'double_task', motion: 'dropped', cue: /left arm drops.*bridge/i },
    ],
  },
  {
    id: 'left-posterior-temporal', tasks: ['pptt_semantic'], trials: [
      { at: [581, 555], call: 'normal', choice: 'Palm tree', cue: /points to “Palm tree”/ },
      { at: [497, 591], call: 'semantic_paraphasia', choice: 'Ear', cue: /points to “Ear”/ },
    ],
  },
  {
    id: 'left-insular-opercular', tasks: ['double_task'], trials: [
      { at: [437, 495], motion: 'moving', call: 'speech_arrest', cue: /silent.*arm keeps moving/ },
    ],
  },
];

async function check(spec) {
  const page = await browser.newPage({
    baseURL, viewport: { width: 1440, height: 900 },
    reducedMotion: spec.id === 'left-sma-frontal' ? 'no-preference' : 'reduce',
  });
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (msg.type() === 'error' && /<path>|attribute d/.test(msg.text())) errors.push(msg.text()); });
  const click = selector => page.locator(selector).click();
  const mark = page.locator('.stim-line-mark');
  const pointed = page.locator('.stim-pptt-choice[data-pointed=true] svg');
  try {
    await page.goto('/labs/awake-sim?mode=graded&case=' + spec.id + '&seed=1337', { waitUntil: 'domcontentloaded' });
    await page.locator('#simViewport canvas').waitFor();
    await page.locator('#simViewportStatus').waitFor({ state: 'hidden' });
    for (const task of spec.tasks) await click('.sim-task-item[data-task-id="' + task + '"]');
    await click('#startMappingBtn');
    await page.locator('body[data-stage="CORTICAL_MAPPING"]').waitFor();
    for (const [index, trial] of spec.trials.entries()) {
      const { at, call, motion, choice, cue, hf, task = spec.tasks[0] } = trial;
      if (trial.task) await page.locator('#activeTaskSelect').selectOption(task);
      if (hf) await click('#simToolPalette [data-tool="monopolar"]');
      assert.equal(await page.locator('#activeTaskSelect').inputValue(), task);
      assert.equal(await page.locator('#stimAmplitudeVal').innerText(), '1.5 mA');
      assert.equal(await mark.count(), 0);
      assert.equal(await pointed.count(), 0);
      if (choice) assert.equal(await page.locator('#stimulusVisual svg[role=img]').count(), 3);
      if (spec.id === 'left-sma-frontal') {
        const joint = ['.stim-joint', '.stim-hand', '.stim-thumb'][index];
        const initial = await page.locator(joint).getAttribute('transform');
        await page.waitForFunction(({ joint, initial }) =>
          document.querySelector(joint)?.getAttribute('transform') !== initial, { joint, initial });
      }
      await page.mouse.move(...at);
      await page.mouse.click(...at);
      if (motion) {
        const visual = page.locator('body[data-sim-state="STIMULATING"] .stim-limb[data-motion="' + motion + '"]');
        await visual.waitFor({ timeout: 10000 });
        assert.ok(await visual.evaluate(el => {
          const drawer = el.closest('.sim-clinical-drawer').getBoundingClientRect();
          const box = el.getBoundingClientRect();
          return box.top >= drawer.top && box.bottom <= drawer.bottom;
        }), 'Motor response must be in view during stimulation');
        if (hf) assert.match(await visual.innerText(), /Right hand/);
        if (motion === 'still') {
          const frozen = await visual.evaluate(async () => {
            // The drawer can replace the SVG during its normal render pass.
            const pose = () => document.querySelector('.stim-limb[data-motion="still"] .stim-hand')?.getAttribute('transform');
            const a = pose();
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            return Boolean(a) && a === pose();
          });
          assert.ok(frozen, 'The wrist must hold its position during the pause');
        }
      }
      await page.locator('#deficitClassifier[data-awaiting=true]').waitFor();
      const observed = await page.locator('#responseFeed .sim-feed-text').innerText();
      console.log(spec.id, task, at, observed);
      assert.match(observed, cue);
      assert.doesNotMatch(observed, /\b(neglect|paraphasia|arrest|IFOF|CST|SLF|MEP)\b|_L\b|_R\b/i);
      assert.match(await page.locator('#lastResponseBadge').innerText(), /observe & call/i);
      if (motion) assert.equal(await page.locator('.stim-limb').getAttribute('data-motion'), 'moving');
      if (task === 'line_bisection') {
        const x = Number(await mark.getAttribute('x1'));
        assert.ok(call === 'normal' ? Math.abs(x - 50) <= 3 : x > 60);
      }
      if (choice) assert.equal(await pointed.getAttribute('aria-label'), choice);
      if (hf) assert.match(await page.locator('#responseFeed .sim-feed-meta').innerText(), /MEP \+.*Hand.*ms.*µV/);
      await page.screenshot({ path: out + '/' + spec.id + '-' + index + '-' + call + '.png' });
      await click('[data-classify-deficit="' + call + '"]');
      assert.equal(await mark.count(), 0);
      assert.equal(await pointed.count(), 0);
    }
    await click('#closeCavityBtn');
    await click('#confirmCloseCavityBtn');
    const [download] = await Promise.all([page.waitForEvent('download'), click('#exportJsonBtn')]);
    const log = JSON.parse(await readFile(await download.path(), 'utf8'));
    assert.equal(log.mode, 'graded');
    assert.equal(log.scenarioId, spec.id);
    const events = log.timeline.filter(t => t.action === 'COMPLETE_STIMULATION').map(t => t.detail);
    assert.equal(events.length, spec.trials.length);
    assert.equal(log.classifications.length, spec.trials.length);
    spec.trials.forEach(({ call, task, hf }, i) => {
      assert.equal(log.classifications[i].correct, true);
      assert.equal(log.classifications[i].classifiedDeficit, call);
      assert.equal(events[i].trueDeficit, call);
      assert.equal(events[i].activeTaskId, task ?? spec.tasks[0]);
      if (hf) assert.match(events[i].mepReadout.muscle, /Hand/);
      else assert.equal(Boolean(events[i].corticalSiteId), call !== 'normal');
    });
    assert.deepEqual(errors, []);
    console.log('PASS', spec.id);
  } catch (error) {
    await page.screenshot({ path: out + '/' + spec.id + '-failure.png' }).catch(() => {});
    throw error;
  } finally {
    await page.close();
  }
}

try {
  for (const spec of cases) await check(spec);
} finally {
  await browser.close();
}
