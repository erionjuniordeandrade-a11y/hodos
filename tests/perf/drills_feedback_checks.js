import assert from 'node:assert/strict';

export async function verifyPuzzleFeedback(page, report) {
  await page.setViewportSize({ width: 390, height: 844 });
  for (let puzzle = 1; puzzle <= 6; puzzle++) {
    await page.locator(`#puzzleSwitch [data-puzzle="${puzzle}"]`).click();
    await page.waitForFunction(() => document.querySelector('#promptTimer').dataset.running === 'true');
    const stemBox = await page.locator('#promptStem').boundingBox();
    assert(stemBox.y >= 0 && stemBox.y + stemBox.height <= 844, 'Timer started before the phone question was visible');
    await page.locator('.drills-choice[data-choice="D"]').click();
    const preferred = await page.evaluate(() => window.__drillsTest.state().evaluation.preferredChoice);
    const takeaway = await page.locator('#takeaway').innerText();
    assert(takeaway.includes(preferred.label) && takeaway.includes(preferred.detail), `Missing correction for puzzle ${puzzle}`);
    const studies = await page.evaluate(() => window.__drillsTest.state().evaluation.evidence);
    for (const {pmid, finding, limit} of studies) {
      const study = page.locator('#studyEvidence .drills-study').filter({ hasText: finding });
      assert((await study.innerText()).includes(limit));
      assert.equal(await study.locator('a').getAttribute('href'),'https://pubmed.ncbi.nlm.nih.gov/'+pmid+'/');
    }
    for (const width of [1440, 390]) {
      await page.setViewportSize({width, height: 844});
      const boxes = await page.locator('#choiceReason,#studyEvidence,#sculptRisk,#takeaway').evaluateAll(els => els.map(el => [el.clientWidth,el.scrollWidth]));
      assert.equal(boxes.length,4);
      assert(boxes.every(([w,scroll]) => w >= 110 && scroll <= w+1), `Unreadable reveal for puzzle ${puzzle} at ${width}: ${JSON.stringify(boxes)}`);
    }
  }
  await page.locator('#nextPuzzleBtn').click();
  assert.equal(await page.locator('#benchmarkRows li').count(),6);
  await page.locator('#benchmarkRows summary').nth(1).click();
  assert.match(await page.locator('#benchmarkRows details').nth(1).innerText(), /Stop stimulation/);
  await page.setViewportSize({width:1440, height:900});
  report.checks.push('All six wrong choices reveal a reason and preferred move, with readable phone and desktop evidence. Practice finishes with review.');
}
