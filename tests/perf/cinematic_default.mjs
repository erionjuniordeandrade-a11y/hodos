// Cinematic view gate: the lit default's opt-out and lesson hand-back. Kept apart from cinematic_view.mjs, which calls it with its page helpers.
import assert from 'node:assert/strict';

export async function checkLitDefault({open, withTest, ready, menu, litReady, newFrame, state, near, ENTRY, report}) {
  let s;
  const assertLesson = async (page, id, lit, bundles = ENTRY) => {
    await page.waitForFunction(id => window.__atlasTest.lesson.lessonId === id && document.getElementById('lessonExplore'), id);
    const scene = await state(page);
    assert.equal(scene.on, lit, `${id}: expected Cinematic view ${lit ? 'on' : 'off'}`);
    assert.deepEqual(scene.params.filter(key => ['tracts', 'cam', 'view', 'cortex', 'opacity'].includes(key)), [], `${id}: lesson URL stays clean`);
    if (lit) await litReady(page, bundles);
    else assert.deepEqual(scene.lit, [], `${id}: no lit streamlines`);
  };
  // 1b. view=layers opens the layered cortex with nothing selected; the Views menu enters with the same 6 default Bundles.
  const lay = await open('layers');
  await lay.page.goto(withTest('/atlas.html?view=layers'), {waitUntil: 'domcontentloaded'});
  await ready(lay.page);
  const camBefore = await lay.page.evaluate(() => window.__atlasTest.camera);
  s = await state(lay.page);
  assert.equal(s.on, false, 'view=layers opens the layered cortex'); assert.deepEqual(s.selected, [], 'view=layers selects nothing');
  assert.equal(s.view, 'layers'); assert.equal(s.pressed, 'false'); assert.equal(s.legend, false); assert.equal(s.peelShown, false);
  await menu(lay.page, '#atlasCinematic');
  await litReady(lay.page, ENTRY);
  await newFrame(lay.page);
  s = await state(lay.page);
  assert.equal(s.on, true, 'Views menu enters Cinematic view'); assert.deepEqual(s.selected, ENTRY, 'entry with nothing selected selects the 6 default Bundles in order');
  assert.equal(s.view, 'cinematic'); assert.equal(s.tracts, ENTRY.join(','));
  assert.equal(s.peel, 85, 'menu entry starts at the same Peel as the lit default');
  assert(near(s.camera, camBefore, 1), `entry keeps the camera: ${camBefore} -> ${s.camera}`);
  report.checks.push('view=layers: layered cortex, nothing selected; menu entry selects the 6 default Bundles and keeps the camera');
  await lay.context.close();

  // 5b. Leaving a lesson for Explore brings the lit default back; a learner who opted out stays layered.
  const x = await open('lesson to explore');
  await x.page.goto(withTest('/atlas.html?lesson=motor-cst'), {waitUntil: 'domcontentloaded'});
  await ready(x.page);
  await assertLesson(x.page, 'motor-cst', false);
  await x.page.locator('#lessonExplore').click();
  await x.page.waitForFunction(() => window.__atlasTest.cinematic.on);
  s = await state(x.page);
  assert.equal(s.view, 'cinematic', 'leaving the lesson for Explore lights the atlas again');
  assert.equal(s.peel, 85, 'the relight opens at the same Peel as a first visit');
  await litReady(x.page, ENTRY);
  assert.deepEqual((await state(x.page)).selected, ENTRY, 'a lesson that opened with no Explore selection returns to the 6 default Bundles');
  report.checks.push(`lesson to Explore returns to the lit default (selection ${JSON.stringify(s.selected)})`);
  await x.context.close();
  const intro = await open('direct Lesson 01');
  await watchFirstPaint(intro.page);
  await intro.page.goto(withTest('/atlas?lesson=evidence-classes'), {waitUntil: 'domcontentloaded'});
  await ready(intro.page);
  // Its first relationship names cortex only; the second brings in a tract, and the lights with it.
  await assertLesson(intro.page, 'evidence-classes', false);
  await intro.page.goto(withTest('/atlas?lesson=evidence-classes&step=1&phase=orient'), {waitUntil: 'domcontentloaded'});
  await ready(intro.page);
  await assertLesson(intro.page, 'evidence-classes', true, ['CST_L']);
  await newFrame(intro.page);
  await assertFirstPaintLit(intro.page, report);
  await intro.page.locator('#lessonExplore').click();
  await litReady(intro.page, ENTRY);
  assert.equal((await state(intro.page)).view, 'cinematic', 'leaving Lesson 01 restores lit Explore');
  await intro.context.close();

  const z = await open('lesson start from lit');
  await z.page.goto(withTest('/atlas.html'), {waitUntil: 'domcontentloaded'});
  await ready(z.page); await litReady(z.page, ENTRY);
  await z.page.locator('#lessonStart').click();
  await assertLesson(z.page, 'evidence-classes', false);
  await z.page.locator('#lessonSelect').selectOption('motor-cst');
  await assertLesson(z.page, 'motor-cst', false);
  report.checks.push('Lesson 01 lights when its second relationship names a tract; switching to motor-cst restores its authored look and both lesson URLs stay clean');
  await z.context.close();
  // A case link owns its scene: it never writes view=.
  const k = await open('case link');
  await k.page.goto(withTest('/atlas.html?case=medial-frontal'), {waitUntil: 'domcontentloaded'});
  await ready(k.page); await newFrame(k.page);
  assert.equal(await k.page.evaluate(() => new URLSearchParams(location.search).has('view')), false, 'a case link carries no view=');
  assert.equal((await state(k.page)).on, false, 'a case link opens its own scene, not lit');
  report.checks.push('case link: no view= in the URL, scene not lit');
  await k.context.close();
  const y = await open('lesson to explore, opted out');
  await y.page.goto(withTest('/atlas.html?view=layers'), {waitUntil: 'domcontentloaded'});
  await ready(y.page);
  await y.page.locator('#lessonStart').click();
  await assertLesson(y.page, 'evidence-classes', false);
  await y.page.locator('#lessonExplore').click();
  await y.page.waitForFunction(() => !window.__atlasTest.lesson.lessonId);
  await newFrame(y.page);
  s = await state(y.page);
  assert.equal(s.on, false, 'a learner who opted out stays layered after a lesson'); assert.equal(s.view, 'layers');
  report.checks.push('lesson to Explore keeps the opt-out');
  await y.page.goto(withTest('/atlas?lesson=evidence-classes&view=layers'), {waitUntil: 'domcontentloaded'});
  await ready(y.page);
  await assertLesson(y.page, 'evidence-classes', false);
  await y.page.reload({waitUntil: 'domcontentloaded'});
  await ready(y.page);
  await assertLesson(y.page, 'evidence-classes', false);
  report.checks.push('Lesson 01 honors a direct view=layers opt-out and keeps it across a reload with a clean URL');
  await y.context.close();

}

// First paint: every draw after the loading banner hides is already the lit look (the Peel panel shows), so the clay cortex never flashes.
export async function watchFirstPaint(page) {
  await page.addInitScript(() => {
    window.__drawsAfterLoad = [];
    for (const C of [WebGL2RenderingContext, WebGLRenderingContext]) for (const fn of ['drawElements', 'drawArrays']) {
      const original = C.prototype[fn];
      C.prototype[fn] = function (...args) {
        if (document.getElementById('atlasLoading')?.hidden) window.__drawsAfterLoad.push(!document.getElementById('cinematicPeel')?.hidden);
        return original.apply(this, args);
      };
    }
  });
}
export async function assertFirstPaintLit(page, report) {
  const draws = await page.evaluate(() => window.__drawsAfterLoad);
  assert(draws.length > 0 && draws.every(Boolean), `no frame draws the unlit cortex after the loading banner hides (${draws.length} draws, ${draws.filter(v => !v).length} unlit)`);
  report.checks.push(`first paint: ${draws.length} draws after the banner hid, all lit`);
}
