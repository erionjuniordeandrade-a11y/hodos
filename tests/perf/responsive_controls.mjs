// Exercise real controls, including pages where overflow-x:clip masks an off-screen target.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const baseURL = process.argv.find(arg => arg.startsWith('--url='))?.slice(6);
if (!baseURL) throw Error('Pass --url=http://127.0.0.1:PORT');
const browser = await chromium.launch({args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
const failures = [];
async function check(route, width, verify) {
  const context = await browser.newContext({baseURL, viewport: {width, height: 844}, reducedMotion: 'reduce'});
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(60000);
    page.on('pageerror', err => failures.push(route + ': ' + err.message));
    await page.goto(route, {waitUntil: 'domcontentloaded'});
    await page.evaluate(() => document.fonts.ready);
    await verify(page);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'page width');
    console.log('PASS', route, width);
  } catch (err) {
    failures.push(route + ' at ' + width + 'px: ' + err.message);
  } finally {
    await context.close();
  }
}

async function fits(page, selector) {
  const items = page.locator(selector);
  await items.first().waitFor({state: 'visible'});
  const clipped = await items.evaluateAll(els => els.filter(el => {
    const box = el.getBoundingClientRect();
    const parent = el.parentElement.getBoundingClientRect();
    return box.width && (box.left < Math.max(0, parent.left) - 0.5 ||
      box.right > Math.min(innerWidth, parent.right) + 0.5 || el.scrollWidth > el.clientWidth + 1);
  }).map(el => el.id || el.innerText.slice(0, 60)));
  assert.deepEqual(clipped, [], selector + ' must fit its container');
}

try {
  await check('/', 320, async page => {
    await fits(page, '.practice-copy a.cta');
    await page.setViewportSize({width: 390, height: 844});
    const paddingMoves = await page.locator('.practice-awake .practice-copy').evaluate(el =>
      el.getAnimations().some(a => a.transitionProperty?.startsWith('padding')));
    assert(!paddingMoves, 'reduced motion must not animate layout on resize');
  });
  await check('/', 320, async page => {
    await page.evaluate(() => localStorage.setItem('tractlab.anatomy.learning.v1', JSON.stringify({
      lastLesson: 'sampling-support', lessons: {'sampling-support': {step: 1, phase: 'compare'}},
    })));
    await page.reload();
    await page.evaluate(() => document.fonts.ready);
    const link = page.getByRole('link', {name: /Continue lesson 02.*tractogram is incomplete/i});
    assert.equal(await link.getAttribute('href'), './atlas?lesson=sampling-support&step=1&phase=compare');
    await fits(page, '#open');
    assert(await page.locator('.act-hero #resumeTitle').getByText(/tractogram is incomplete/i).isVisible(), 'show the lesson title on touch screens');
    await link.click();
    await page.locator('#lessonPanel[data-step="1"][data-phase="compare"]').waitFor();
  });
  for (const width of [320, 390, 400, 420, 960, 961]) {
    await check('/tracts', width, page => fits(page, '.tract-masthead > *, .tract-cat-nav > a'));
  }
  await check('/tracts/ifof', 768, async page => {
    const stacked = await page.locator('.tract-content > .tract-section > h2').first().evaluate(head =>
      head.nextElementSibling.getBoundingClientRect().top >= head.getBoundingClientRect().bottom);
    assert(stacked, 'the tract sheet must stack below its heading on tablets');
  });
  await check('/connections', 320, page => fits(page, '.fact-rel .node-link'));
  for (const width of [320, 861, 1024]) await check('/labs/awake-sim', width, async page => {
    await page.locator('#scenarioSelect option').first().waitFor({state: 'attached'});
    await fits(page, '#scenarioSelect');
    // Native selects may clip the selected text without reporting any scroll overflow.
    const widths = await page.locator('#scenarioSelect').evaluate(select => {
      const probe = select.cloneNode(true);
      probe.removeAttribute('id');
      probe.style.cssText = 'position:absolute;visibility:hidden;flex:none;width:max-content;max-width:none';
      select.after(probe);
      const intrinsic = probe.offsetWidth;
      probe.remove();
      return {actual: select.offsetWidth, intrinsic};
    });
    assert(widths.intrinsic <= widths.actual + 1, 'all case names must fit the closed selector');
    await fits(page, '.sim-mode-row > *, .sim-case-controls > *');
  });
  await check('/atlas?test=1', 320, async page => {
    await page.waitForFunction(() => window.__atlasTest?.cinematic.litStreamlines.length === 6);
    await fits(page, '#pickedClass, #pickedName');
    await page.locator('#openAnatomySearch').click();
    await page.locator('#pathwayFilter').fill('accumbens');
    await page.locator('#anatomyResults').getByRole('button', {name: /Nucleus accumbens.*right/i}).click();
    assert.match(await page.locator('#pickedName').innerText(), /Right.*Nucleus accumbens/);
    const label = page.locator('.atlas-parcel-label[data-structure="deep:NAc-rh"]');
    await label.waitFor({state: 'visible'});
    for (const width of [320, 390, 430, 761]) {
      await page.setViewportSize({width, height: 844});
      await fits(page, '#pickedClass, #pickedName');
      // Wait for the scene to reposition the projected label after resize.
      await page.waitForFunction(() => {
        const label = document.querySelector('.atlas-parcel-label[data-structure="deep:NAc-rh"]');
        const r = label?.getBoundingClientRect();
        if (!r?.height || !label.style.top) return false;
        const frame = document.querySelector('#atlasCanvas');
        const view = frame.querySelector('.atlas-leaders').viewBox.baseVal;
        if (view.width !== frame.clientWidth || view.height !== frame.clientHeight) return false;
        const bounds = frame.querySelector(':scope > canvas').getBoundingClientRect();
        if (r.left < bounds.left - 0.5 || r.right > bounds.right + 0.5 ||
            r.top < bounds.top - 0.5 || r.bottom > bounds.bottom + 0.5) return false;
        return ['#cinematicPeel', '#cinematicLegend', '.atlas-orientation'].every(selector => {
          const box = document.querySelector(selector).getBoundingClientRect();
          return r.right <= box.left || r.left >= box.right || r.bottom <= box.top || r.top >= box.bottom;
        });
      }, undefined, {timeout: 10000});
    }
  });
  await check('/atlas?test=1', 390, async page => {
    await page.waitForFunction(() => window.__atlasTest?.cinematic.litStreamlines.length === 6);
    const trigger = page.locator('.atlas-view-menu summary');
    await trigger.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.view), 'right');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__atlasTest.view === 'right');
    assert.equal(await page.evaluate(() => window.__atlasTest.cameraTransition), null, 'instant reduced-motion view');
    assert(await trigger.evaluate(el => el === document.activeElement), 'focus must return to Views');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
    assert(await trigger.evaluate(el => !el.parentElement.open && el === document.activeElement), 'Escape must close Views and return focus');
  });
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], 'Responsive control regressions');
