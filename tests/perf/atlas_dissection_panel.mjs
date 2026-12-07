// Atlas Dissections panel gate: the Rhoton plates in one dialog from the stage toolbar. Called by atlas_dissection.mjs with its browser context.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {DISSECTION_PLATES, RHOTON_URL, RHOTON_CREDIT} from '../../viewer/dissection_references.js';

const manifest = JSON.parse(readFileSync(new URL('../../viewer/reference-plates/manifest.json', import.meta.url)));
const IDS = Object.keys(DISSECTION_PLATES);

export async function checkDissectionPanel({context, base, out, report}) {
  const page = await context.newPage();
  page.on('pageerror', e => report.errors.push(`panel: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') report.errors.push(`panel: console ${m.text()}`); });
  const visit = async (query, size = {width: 1440, height: 900}) => {
    await page.setViewportSize(size); await page.goto('about:blank');
    await page.goto(`${base}/atlas.html?test=1${query}`, {waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => window.__atlasTest?.ready && document.getElementById('atlasLoading')?.hidden === true, null, {timeout: 90000});
  };
  const panel = () => page.evaluate(() => ({state: window.__atlasTest.dissectionPanel, open: [...document.querySelectorAll('dialog[open]')].map(d => d.className.split(' ').pop()),
    focusIn: document.activeElement?.closest('dialog')?.className.split(' ').pop() ?? null}));
  const settled = state => page.waitForFunction(w => window.__atlasTest.dissectionPanel.state === w, state); // a dialog's close event arrives a task later
  const fits = size => page.evaluate(({width, height}) => [...document.querySelectorAll('dialog[open]')].every(d => { const r = d.getBoundingClientRect(); return r.left >= 0 && r.right <= width + 1 && r.top >= 0 && r.bottom <= height + 1 && d.scrollWidth <= d.clientWidth + 1; })
    && document.documentElement.scrollWidth <= innerWidth + 1, size);

  // Nothing selected: the gallery lists every plate, untouched, with the exact credit; keyboard, focus and Esc.
  await visit('');
  const button = page.locator('#openDissections');
  assert((await button.boundingBox()).height >= 36, 'the Dissections button is a toolbar target');
  assert.equal(await page.locator('dialog').count(), 0, 'no dialog exists before the panel opens');
  await button.focus(); await page.keyboard.press('Enter');
  await page.locator('dialog.dissection-gallery[open]').waitFor();
  let s = await panel();
  assert.deepEqual([s.state.state, s.open], ['gallery', ['dissection-gallery']]); assert.equal(s.focusIn, 'dissection-gallery', 'focus moves into the dialog');
  const text = await page.locator('dialog.dissection-gallery').innerText();
  assert.match(text, /Rhoton dissections/); assert.match(text, /Select a tract or a parcel[\s\S]*All 5 plates are shown/); assert.match(text, /not registered to the atlas/);
  for (const id of IDS) { const img = page.locator(`figure[data-plate="${id}"] img`); await img.scrollIntoViewIfNeeded(); await img.evaluate(i => i.decode()); } // lazy images load as they scroll in
  await page.locator('dialog.dissection-gallery').evaluate(d => { d.scrollTop = 0; });
  const cards = await page.locator('figure[data-plate]').evaluateAll(list => list.map(f => ({id: f.dataset.plate, src: f.querySelector('img').getAttribute('src'), filter: getComputedStyle(f.querySelector('img')).filter, fit: getComputedStyle(f.querySelector('img')).objectFit,
    credit: f.querySelector('.dissection-credit').textContent, href: f.querySelector('.dissection-credit a').href, rel: f.querySelector('.dissection-credit a').rel, text: f.innerText, w: f.querySelector('img').naturalWidth})));
  assert.deepEqual(cards.map(c => c.id), IDS, 'every plate, once, in plate order');
  for (const c of cards) {
    const plate = DISSECTION_PLATES[c.id];
    assert.equal(c.src, `./reference-plates/${c.id}.webp?v=${plate.sha}`); assert.equal(c.filter, 'none', 'no filter on the photograph'); assert.equal(c.fit, 'contain', 'no crop');
    assert.equal(c.credit, `K. Yagmurlu. ${RHOTON_CREDIT}`, 'the exact credit'); assert.equal(c.href, RHOTON_URL); assert.match(c.rel, /noopener/);
    assert(c.text.includes(plate.title) && c.text.includes(plate.limits) && c.text.includes(plate.observe), `${c.id}: title, caption and limits`);
    assert.equal(c.w, plate.width, `${c.id} shows at its stored width`);
    const bytes = await (await page.request.get(new URL(c.src, `${base}/atlas.html`).href)).body();
    assert.equal(createHash('sha256').update(bytes).digest('hex'), manifest.plates.find(p => p.id === c.id).sha256, `${c.id}: the served photograph is the stored one, byte for byte`);
  }
  await page.screenshot({path: `${out}/panel-none-1440.png`});
  for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');
  assert.equal((await panel()).focusIn, 'dissection-gallery', 'Tab stays inside the dialog (focus trapped)');
  // One plate large: a second dialog on top; Esc steps back one level and restores focus each time.
  await page.locator('figure[data-plate="ifof"] .dissection-open').click();
  await page.locator('dialog.dissection-viewer[open]').waitFor();
  s = await panel(); assert.deepEqual([s.state.state, s.state.plateId, s.open], ['viewing', 'ifof', ['dissection-gallery', 'dissection-viewer']]);
  await page.locator('dialog.dissection-viewer img').evaluate(i => i.decode());
  const large = await page.locator('dialog.dissection-viewer').innerText();
  assert(large.includes(RHOTON_CREDIT) && large.includes(DISSECTION_PLATES.ifof.limits) && /Independent reference photograph/.test(large));
  await page.screenshot({path: `${out}/panel-viewer-1440.png`});
  await page.keyboard.press('Escape'); await settled('gallery');
  s = await panel(); assert.deepEqual([s.state.state, s.open], ['gallery', ['dissection-gallery']], 'Esc closes the large view only');
  assert.equal(await page.evaluate(() => document.activeElement?.closest('figure')?.dataset.plate), 'ifof', 'focus returns to the plate button');
  await page.keyboard.press('Escape'); await settled('closed');
  s = await panel(); assert.deepEqual([s.state.state, s.open], ['closed', []], 'Esc closes the gallery');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'openDissections', 'focus returns to the Dissections button');
  report.checks.push('Dissections panel, nothing selected: 5 plates untouched (byte-exact), exact credit and link, focus trapped, Esc steps back and restores focus');

  // A selected tract: the plates a lesson relationship cites for it come first, and the note says so.
  await visit('&view=layers&tracts=AF_L');
  await button.click(); await page.locator('dialog.dissection-gallery[open]').waitFor();
  assert.deepEqual(await page.locator('figure[data-plate]').evaluateAll(l => l.map(f => f.dataset.plate)), ['lateral-association', ...IDS.filter(i => i !== 'lateral-association')]);
  const related = await page.locator('dialog.dissection-gallery').innerText();
  assert.match(related, /1 plate is linked to .*through a lesson relationship that cites it\. The other 4 follow\./); assert.match(related, /linked to your selection[\s\S]*other plates/i);
  assert.match(await page.locator('figure[data-plate="lateral-association"] .dissection-link').innerText(), /Cited in the lesson "Language networks[^"]*", relationship 2\./);
  await page.screenshot({path: `${out}/panel-AF_L-1440.png`});
  await page.keyboard.press('Escape');
  // A tract no lesson ties to a plate: all plates, a plain sentence.
  await visit('&view=layers&tracts=AF_R');
  await button.click(); await page.locator('dialog.dissection-gallery[open]').waitFor();
  assert.equal(await page.locator('figure[data-plate]').count(), 5);
  assert.match(await page.locator('.dissection-note').innerText(), /No lesson links a Rhoton plate to .*, so all 5 plates are shown\./);
  await page.keyboard.press('Escape');
  report.checks.push('Dissections panel, AF_L selected: lateral-association first with its lesson citation; AF_R: plain "no lesson links" note and all 5');

  // Phone width and a short window: dialogs fit, nothing scrolls sideways, targets stay 44 px.
  for (const size of [{width: 390, height: 844}, {width: 1157, height: 601}]) {
    await visit('&view=layers&tracts=AF_L', size);
    await button.click(); await page.locator('dialog.dissection-gallery[open]').waitFor();
    assert(await fits(size), `${size.width}x${size.height}: the gallery fits`);
    const close = await page.locator('.dissection-panel-close').boundingBox(); assert(close.height >= 43.5 && close.width >= 43.5, `close target ${JSON.stringify(close)}`);
    await page.screenshot({path: `${out}/panel-AF_L-${size.width}.png`});
    await page.locator('figure[data-plate="ifof"] .dissection-open').click(); await page.locator('dialog.dissection-viewer[open]').waitFor();
    await page.locator('dialog.dissection-viewer img').evaluate(i => i.decode());
    assert(await fits(size), `${size.width}x${size.height}: the large view fits`);
    await page.screenshot({path: `${out}/panel-viewer-${size.width}.png`});
    await page.locator('.dissection-viewer .dissection-panel-close').click(); await settled('gallery'); assert.equal((await panel()).state.state, 'gallery', 'the Back button steps back');
    await page.locator('.dissection-gallery .dissection-panel-close').click(); await settled('closed'); assert.equal((await panel()).state.state, 'closed');
  }
  report.checks.push('Dissections panel at 390x844 and 1157x601: gallery and large view fit, no sideways scroll, 44 px close, Back and Close buttons');
  await page.close();
}
