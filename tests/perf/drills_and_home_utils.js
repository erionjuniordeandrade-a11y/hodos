import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

export function watch(page, report) {
  page.on('pageerror', (error) => report.pageErrors.push(`${page.url()}: ${error.message}`));
  page.on('console', (message) => { if (message.type() === 'error') report.consoleErrors.push(`${page.url()}: ${message.text()}`); });
  page.on('requestfailed', (request) => report.failedRequests.push(`${request.url()} (${request.failure()?.errorText})`));
  page.on('response', (response) => { if (response.status() >= 400) report.failedRequests.push(`${response.url()} (HTTP ${response.status()})`); });
}

export async function canvasPng(page, selector) {
  const canvas = page.locator(`${selector} canvas`).first();
  await canvas.waitFor({ state: 'visible' });
  return PNG.sync.read(await canvas.screenshot());
}

export function changedPixels(before, after) {
  assert.equal(before.width, after.width);
  assert.equal(before.height, after.height);
  return pixelmatch(before.data, after.data, null, before.width, before.height, { threshold: 0.12 });
}

export async function outputValue(page, selector) {
  return page.locator(selector).evaluate((element) => element.value || element.textContent.trim());
}

export function assertNonBlank(png, label) {
  let visible = 0;
  const stride = Math.max(1, Math.floor((png.width * png.height) / 10000));
  for (let i = 0; i < png.data.length; i += stride * 4) {
    if (png.data[i + 3] > 20 && png.data[i] + png.data[i + 1] + png.data[i + 2] > 30) visible++;
  }
  assert(visible > 250, `${label} looks blank (${visible} visible samples)`);
}
