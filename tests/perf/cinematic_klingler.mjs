// QA 2026-12-07: Cinematic view and a Slice each end a Klingler dissection, so its HUD never sits beside the lit Peel.
import assert from 'node:assert/strict';

async function menu(page, locator) {
  await page.evaluate(() => document.querySelector('.atlas-stage').scrollIntoView({block: 'start'}));
  await page.locator('.atlas-view-menu summary').click();
  await page.locator(locator).click();
}

export async function checkKlinglerExit({open, withTest, ready, report}) {
  for (const [label, item] of [['klingler-cinematic', '#atlasCinematic'], ['klingler-slice', '[data-slice-open="axial"]']]) {
    const k = await open(label);
    await k.page.goto(withTest('/atlas.html?dissect=2'), {waitUntil: 'domcontentloaded'});
    await ready(k.page);
    await k.page.waitForFunction(() => !document.getElementById('klinglerHud')?.hidden);
    await menu(k.page, item);
    await k.page.waitForFunction(() => document.getElementById('klinglerHud')?.hidden);
    assert.notEqual(await k.page.locator('#atlasKlingler').getAttribute('aria-pressed'), 'true', `${label}: Klingler ends`);
    assert.equal(new URL(k.page.url()).searchParams.get('dissect'), null, `${label}: exiting Klingler clears dissect from URL`);
    await k.page.reload({waitUntil: 'domcontentloaded'});
    await ready(k.page);
    assert.equal(await k.page.locator('#klinglerHud').evaluate((el) => el.hidden), true, `${label}: Klingler stays exited after reload`);
    report.checks.push(`${label}: opening ${item} ends Klingler and stays exited across reload`);
    await k.context.close();
  }
}
