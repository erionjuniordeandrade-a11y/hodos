import assert from 'node:assert/strict';
import { nextFrames } from './awake_sim_helpers.mjs';

export const desktop = { width: 1440, height: 900 };
export const laptop = { width: 947, height: 677 };

export async function checkLabels(page) {
  const clipped = await page.evaluate(() => [...document.querySelectorAll('button, nav a, #batteryTaskList label')]
    .filter(el => el.getBoundingClientRect().width > 0 && el.clientWidth > 0 &&
      (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1))
    .map(el => el.textContent.trim()));
  assert.deepEqual(clipped, [], 'Visible labels fit their controls');
}

export async function measurePreop(page, report) {
  report.layout = [];
  for (const size of [desktop, laptop]) {
    await page.setViewportSize(size);
    await nextFrames(page);
    const metrics = await page.evaluate(() => {
      const rect = sel => document.querySelector(sel).getBoundingClientRect();
      const cta = rect('#startMappingBtn');
      return {
        width: innerWidth, height: innerHeight, canvasWidth: rect('#simViewport canvas').width,
        canvasHeight: rect('#simViewport canvas').height, ctaBottom: cta.bottom,
        ctaExposed: document.elementFromPoint(cta.left + cta.width / 2, cta.bottom - 2)?.closest('#startMappingBtn') != null,
        headerHeight: rect('.studio-header').height, stripHeight: rect('#simModeBar').height,
        drawerWidth: rect('#simClinicalDrawer').width, overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    report.layout.push(metrics);
    assert(metrics.headerHeight <= 52, JSON.stringify(metrics));
    assert(metrics.stripHeight <= 42, JSON.stringify(metrics));
    assert(metrics.overflow <= 1, JSON.stringify(metrics));
    assert(metrics.ctaExposed, 'CTA must be inside the visible scrollport');
    assert(metrics.ctaBottom <= (size === desktop ? 880 : 670), JSON.stringify(metrics));
    if (size === desktop) {
      assert(metrics.canvasWidth / size.width >= 0.55, JSON.stringify(metrics));
      assert(Math.abs(metrics.canvasHeight - (size.height - 94)) <= 1, JSON.stringify(metrics));
      assert(metrics.drawerWidth >= 390 && metrics.drawerWidth <= 410, JSON.stringify(metrics));
    }
    await checkLabels(page);
  }
  await page.setViewportSize(desktop);
  await nextFrames(page);
}

export async function captureMapping(page, capture) {
  for (const [size, name] of [[desktop, 'clean-02-mapping-1440.png'], [laptop, 'clean-03-mapping-947.png']]) {
    await page.setViewportSize(size);
    await nextFrames(page);
    await checkLabels(page);
    const spacing = await page.evaluate(() => {
      const bounds = [...document.querySelectorAll('#simHud .hud-metric')]
        .map(el => el.getBoundingClientRect()).filter(rect => rect.width);
      return {
        metrics: bounds.length,
        overlap: bounds.some((rect, index) => index && rect.left < bounds[index - 1].right - 1),
        dockHeight: document.querySelector('#simToolPalette').getBoundingClientRect().height,
      };
    });
    assert.equal(spacing.metrics, 5);
    assert.equal(spacing.overlap, false);
    assert(spacing.dockHeight <= (size === desktop ? 70 : 105), JSON.stringify(spacing));
    await page.locator('#simViewport canvas').hover({ position: { x: 4, y: 4 } });
    await page.locator('#simModeBar').hover({ position: { x: 4, y: 4 } });
    await page.locator('#simClinicalDrawer').evaluate(drawer => { drawer.scrollTop = 0; });
    await capture(page, name, `Cortical mapping at ${size.width} × ${size.height}`);
  }
  await page.setViewportSize(desktop);
  await nextFrames(page);
}
