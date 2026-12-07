// Cinematic view gate: the Cortex control (Peel | Glass | Solid and one slider). Kept apart from cinematic_view.mjs, which calls it with its page helpers.
import assert from 'node:assert/strict';
import {checkKlinglerExit} from './cinematic_klingler.mjs';

const cortex = page => page.evaluate(() => {
  const t = window.__atlasTest, q = new URLSearchParams(location.search), box = document.getElementById('cinematicPeel');
  return {mode: t.cortex.mode, glass: t.cortex.glass, peel: t.cinematic.peel, ghost: t.cinematic.ghost, lit: t.cinematic.litStreamlines.length,
    handle: box.dataset.cortex, pressed: [...box.querySelectorAll('[data-cortex-mode]')].map(b => `${b.dataset.cortexMode}:${b.getAttribute('aria-pressed')}`).join(' '),
    label: document.getElementById('cinematicPeelLabel').textContent, out: document.getElementById('cinematicPeelValue').textContent,
    sliderShown: !box.querySelector('.cortex-level').hidden, slider: document.getElementById('cinematicPeelRange').value,
    cortexParam: q.get('cortex'), opacityParam: q.get('opacity'), view: q.get('view'), shown: !box.hidden, opacity: t.render.surfaceOpacity};
});

export async function checkCortexControl({out, open, withTest, ready, litReady, newFrame, canvasPixels, changedPixels, ENTRY, report}) {
  await checkKlinglerExit({open, withTest, ready, report});
  // Desktop: modes, the slider that follows the mode, 44 px targets, keyboard, the URL.
  const a = await open('cortex');
  await a.page.goto(withTest('/atlas.html'), {waitUntil: 'domcontentloaded'});
  await ready(a.page); await litReady(a.page, ENTRY); await newFrame(a.page);
  let s = await cortex(a.page);
  assert.deepEqual([s.mode, s.handle, s.label, s.slider, s.cortexParam, s.opacityParam], ['peel', 'peel', 'Peel', '85', null, null], 'the lit default opens in Peel 85 and writes no cortex key');
  assert.equal(s.pressed, 'peel:true glass:false solid:false');
  const sizes = await a.page.evaluate(() => [...document.querySelectorAll('#cinematicPeel [data-cortex-mode], #cinematicPeelRange')].map(n => Math.round(n.getBoundingClientRect().height)));
  assert(sizes.length === 4 && sizes.every(h => h >= 44), `mode buttons and slider are at least 44 px tall: ${sizes}`);
  const peelPixels = await canvasPixels(a.page);

  await a.page.locator('[data-cortex-mode=glass]').click(); await newFrame(a.page);
  s = await cortex(a.page);
  assert.deepEqual([s.mode, s.handle, s.label, s.out, s.sliderShown, s.cortexParam, s.opacityParam, s.view], ['glass', 'glass', 'Opacity', '22%', true, 'glass', '22', 'cinematic'], 'Glass opens near 22 percent and is written to the URL');
  assert.equal(s.pressed, 'peel:false glass:true solid:false'); assert.equal(s.peel, 100, 'Glass hides the Peel shell'); assert.equal(s.ghost, 0.22);
  assert.equal(s.lit, ENTRY.length, 'the Direction colour fibres stay lit in Glass');
  assert.equal(s.opacity, 1, 'the shell material is untouched; the translucent twin draws the glass');
  const glassPixels = await canvasPixels(a.page);
  const glassDiff = changedPixels(peelPixels, glassPixels);
  assert(glassDiff > 5000, `Glass changes the canvas (${glassDiff} pixels)`);
  await a.page.screenshot({path: `${out}/cortex-glass-1440.png`});
  // The slider follows the mode: opacity moves the ghost and the URL, keyboard reaches both ends.
  await a.page.locator('#cinematicPeelRange').fill('40'); await newFrame(a.page);
  s = await cortex(a.page);
  assert.deepEqual([s.ghost, s.out, s.glass], [0.4, '40%', 40]); await a.page.waitForFunction(() => new URLSearchParams(location.search).get('opacity') === '40');
  const thick = await canvasPixels(a.page);
  assert(changedPixels(glassPixels, thick) > 2000, 'a higher opacity draws a visibly denser cortex');
  await a.page.locator('#cinematicPeelRange').focus(); await a.page.keyboard.press('Home');
  assert.equal((await cortex(a.page)).glass, 4, 'keyboard reaches the lowest opacity'); await a.page.keyboard.press('End');
  assert.equal((await cortex(a.page)).glass, 70, 'keyboard reaches the highest opacity');
  await a.page.locator('#cinematicPeelRange').fill('22');

  // Solid: no slider, the whole cortex, a cortex=solid link. Keyboard operates a mode button.
  await a.page.locator('[data-cortex-mode=solid]').focus(); await a.page.keyboard.press('Enter'); await newFrame(a.page);
  s = await cortex(a.page);
  assert.deepEqual([s.mode, s.sliderShown, s.cortexParam, s.opacityParam, s.peel, s.ghost], ['solid', false, 'solid', null, 0, 0], 'Solid hides the slider and writes only cortex=solid');
  assert.equal(s.pressed, 'peel:false glass:false solid:true'); assert.equal(s.lit, ENTRY.length, 'the fibres stay lit in Solid');
  const solidPixels = await canvasPixels(a.page);
  assert(changedPixels(glassPixels, solidPixels) > 5000 && changedPixels(peelPixels, solidPixels) > 5000, 'Solid differs from Glass and Peel');
  await a.page.screenshot({path: `${out}/cortex-solid-1440.png`});
  // Back to Peel: its level was kept, and the URL drops both keys.
  await a.page.locator('[data-cortex-mode=peel]').click(); await newFrame(a.page);
  s = await cortex(a.page);
  assert.deepEqual([s.mode, s.peel, s.out, s.cortexParam, s.opacityParam], ['peel', 85, '85%', null, null]);
  // Glass again, then the link round trip: the same URL in a fresh page restores mode and opacity.
  await a.page.locator('[data-cortex-mode=glass]').click(); await a.page.locator('#cinematicPeelRange').fill('31');
  await a.page.waitForFunction(() => new URLSearchParams(location.search).get('opacity') === '31');
  const link = await a.page.evaluate(() => { const u = new URL(location.href); u.searchParams.delete('test'); return u.pathname + u.search; });
  await a.context.close();
  const b = await open('cortex link');
  await b.page.goto(withTest(link), {waitUntil: 'domcontentloaded'});
  await ready(b.page); await litReady(b.page, ENTRY); await newFrame(b.page);
  s = await cortex(b.page);
  assert.deepEqual([s.mode, s.glass, s.ghost, s.cortexParam, s.opacityParam, s.shown], ['glass', 31, 0.31, 'glass', '31', true], `a copied link restores Glass 31: ${link}`);
  assert.equal(s.pressed, 'peel:false glass:true solid:false');
  report.checks.push(`Cortex control: Peel|Glass|Solid pressed states, 44 px targets, Glass changes ${glassDiff} pixels, fibres lit in all three, cortex=glass&opacity=NN and cortex=solid in the URL, link restores Glass 31, keyboard`);
  await b.context.close();

  // A layered link and a lesson link carry no cortex keys and no control.
  const l = await open('cortex layered');
  await l.page.goto(withTest('/atlas.html?view=layers&cortex=glass&opacity=30'), {waitUntil: 'domcontentloaded'});
  await ready(l.page);
  s = await cortex(l.page);
  assert.deepEqual([s.shown, s.cortexParam, s.opacityParam, s.view], [false, null, null, 'layers'], 'view=layers ignores and drops the cortex keys');
  await l.page.goto('about:blank'); await l.page.goto(withTest('/atlas.html?lesson=motor-cst&cortex=glass&opacity=30'), {waitUntil: 'domcontentloaded'});
  await ready(l.page);
  s = await cortex(l.page);
  assert.deepEqual([s.shown, s.cortexParam, s.opacityParam], [false, null, null], 'a lesson scene never carries the cortex keys');
  report.checks.push('view=layers and lesson links drop cortex= and opacity= and hide the control');
  await l.context.close();

  // Phone: the control folds to one 44 px button that opens the same controls; the toolbar fits with Dissections.
  const p = await open('cortex phone', {width: 390, height: 844});
  await p.page.goto(withTest('/atlas.html'), {waitUntil: 'domcontentloaded'});
  await ready(p.page); await litReady(p.page, ENTRY); await newFrame(p.page);
  const fit = () => p.page.evaluate(() => {
    const box = sel => { const r = document.querySelector(sel).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
    const visible = sel => { const n = document.querySelector(sel); return n.getBoundingClientRect().height > 0 && getComputedStyle(n).display !== 'none'; };
    return {scroll: document.documentElement.scrollWidth, width: innerWidth, toggle: box('#cortexToggle'), control: box('#cinematicPeel'), canvas: box('#atlasCanvas'),
      legend: box('#cinematicLegend'), bodyShown: visible('#cortexBody'), expanded: document.getElementById('cortexToggle').getAttribute('aria-expanded'),
      tools: [...document.querySelectorAll('.stage-tools>button')].filter(b => b.getBoundingClientRect().height > 0).map(b => [b.id || b.textContent, Math.round(b.getBoundingClientRect().height), Math.round(b.getBoundingClientRect().right)])};
  });
  const overlaps = (x, y) => x[0] < y[2] && y[0] < x[2] && x[1] < y[3] && y[1] < x[3];
  let f = await fit();
  assert(f.scroll <= f.width, `no horizontal scroll at 390 px: ${JSON.stringify(f)}`);
  assert.equal(f.bodyShown, false, 'the body is folded behind one button'); assert.equal(f.expanded, 'false');
  assert(f.toggle[3] - f.toggle[1] >= 44 && f.toggle[2] - f.toggle[0] >= 44, `the Cortex button is a 44 px target: ${f.toggle}`);
  assert(f.toggle[2] - f.toggle[0] <= 150, `the folded control stays small: ${f.toggle}`);
  assert(f.tools.every(([, h, right]) => h >= 36 && right <= f.width), `toolbar buttons, Dissections included, fit at 390 px: ${JSON.stringify(f.tools)}`);
  assert(!overlaps(f.control, f.legend), 'the folded control clears the legend');
  await p.page.screenshot({path: `${out}/cortex-folded-390.png`});
  await p.page.locator('#cortexToggle').click();
  f = await fit();
  assert.equal(f.bodyShown, true, 'the toggle opens the modes and the slider'); assert.equal(f.expanded, 'true');
  assert(f.control[0] >= f.canvas[0] && f.control[2] <= f.canvas[2] && f.control[1] >= f.canvas[1] && f.control[3] <= f.canvas[3], `the open control stays inside the canvas: ${JSON.stringify(f)}`);
  assert(f.scroll <= f.width, 'no horizontal scroll with the control open');
  await p.page.screenshot({path: `${out}/cortex-open-390.png`});
  await p.page.locator('[data-cortex-mode=glass]').click();
  s = await cortex(p.page); assert.deepEqual([s.mode, s.cortexParam], ['glass', 'glass']);
  assert.match(await p.page.locator('#cortexSummary').textContent(), /Glass 22%/);
  await p.page.locator('#cortexToggle').click(); f = await fit(); assert.equal(f.bodyShown, false, 'the toggle folds it again');
  report.checks.push('390 px: Cortex folds to one 44 px button, opens inside the canvas, the toolbar with Dissections fits, no horizontal scroll');
  await p.context.close();
}
