// Deterministic glass-cortex DEC anatomical plate renderer for all 46 HCP1065 tract families.
// Usage: node scripts/render-tract-plates.mjs --dir=dist/hodos-wave2
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { openBuiltSite, routeBuiltSite } from '../tests/perf/built_site.mjs';
import { projectTracts } from './tract-data-projection.mjs';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));
const dirArg = process.argv.find((a) => a.startsWith('--dir='))?.slice(6);
if (!dirArg) throw new Error('Pass --dir=<built-dist-dir>');
const distDir = path.resolve(repoRoot, dirArg);
const outDir = path.join(repoRoot, 'viewer/media/tracts');
await mkdir(outDir, { recursive: true });

const ANTERIOR_IDS = new Set(['CST', 'CBT', 'FAT', 'AC', 'CNII', 'CNIII', 'CNV', 'CNVII', 'CNVIII', 'DRTT', 'ML', 'RST']);
const SUPERIOR_IDS = new Set(['CC']);
const POSTERIOR_IDS = new Set(['VOF', 'CB', 'ICP', 'MCP', 'SCP', 'V']);
const MEDIAL_IDS = new Set(['C_FP', 'C_FPH', 'C_PH', 'C_PHP', 'C_PO', 'F']);

function plateSpec(tract) {
  const id = tract.id;
  if (SUPERIOR_IDS.has(id)) return { view: 'superior', hemi: 'both', bundles: tract.bundleIds, viewLabel: 'Superior view' };
  if (ANTERIOR_IDS.has(id)) return { view: 'anterior', hemi: 'both', bundles: tract.bundleIds, viewLabel: 'Anterior view' };
  if (POSTERIOR_IDS.has(id)) return { view: 'posterior', hemi: 'both', bundles: tract.bundleIds, viewLabel: 'Posterior view' };
  if (MEDIAL_IDS.has(id)) {
    const left = tract.bundleIds.filter((b) => b.endsWith('_L'));
    return { view: 'medial', hemi: 'L', bundles: left.length ? left : tract.bundleIds, viewLabel: 'Left medial view' };
  }
  const left = tract.bundleIds.filter((b) => b.endsWith('_L'));
  return { view: 'left', hemi: 'L', bundles: left.length ? left : tract.bundleIds, viewLabel: 'Left lateral view' };
}

const tracts = projectTracts(JSON.parse(await readFile(path.join(repoRoot, 'viewer/atlas/tracts.json'), 'utf8')));
const site = await openBuiltSite(distDir);
const browser = await chromium.launch({ headless: true });
const manifest = { version: 1, generator: 'scripts/render-tract-plates.mjs', width: 900, height: 600, plates: {} };

try {
  // Size viewport so expanded #atlasCanvas > canvas renders at exact 3:2 (900x600) with zero distortion.
  const ctx = await browser.newContext({ viewport: { width: 926, height: 814 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  await routeBuiltSite(ctx, 'http://127.0.0.1', site);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);

  for (const [idx, tract] of tracts.entries()) {
    const spec = plateSpec(tract);
    const url = `http://127.0.0.1/atlas?test=1&view=cinematic&cortex=glass&opacity=22&hemi=${spec.hemi}&tracts=${spec.bundles.join(',')}`;
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      (n) => window.__atlasTest?.ready && window.__atlasTest?.cinematic?.litStreamlines?.length === n,
      spec.bundles.length,
      { timeout: 30000 },
    );
    // Expand stage so canvas fills full width, dismiss selection card so bilateral bundles stay vivid.
    const expanded = await page.evaluate(() => document.body.dataset.expanded === 'true');
    if (!expanded) await page.locator('#expandAnatomy').click();
    const closeBtn = page.locator('#selectionCard .sel-close');
    if (await closeBtn.isVisible()) await closeBtn.click();
    await page.waitForFunction(() => window.__atlasTest?.focusedBundle === null, null, { timeout: 5000 });
    // Apply optimal anatomical view for this tract family
    await page.locator('.atlas-view-menu summary').click();
    await page.locator(`.atlas-view-menu .views button[data-view="${spec.view}"]`).click();
    await page.evaluate(() => {
      for (const id of ['cinematicPeel', 'cinematicLegend', 'selectionCard', 'pathwaysInView']) {
        const el = document.getElementById(id);
        if (el) el.hidden = true;
      }
    });
    await page.waitForTimeout(350);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

    const tmpPng = path.join(outDir, `${tract.slug}.tmp.png`);
    const webpPath = path.join(outDir, `${tract.slug}.webp`);
    // Fit exact 3:2 canvas box so cwebp preserves anatomical proportions (0% stretch).
    const box = await page.locator('#atlasCanvas > canvas').boundingBox();
    if (box && (Math.abs(box.width - 900) > 2 || Math.abs(box.height - 600) > 2)) {
      const vp = page.viewportSize();
      await page.setViewportSize({
        width: Math.round(vp.width + (900 - box.width)),
        height: Math.round(vp.height + (600 - box.height)),
      });
      await page.waitForTimeout(150);
    }
    await page.locator('#atlasCanvas > canvas').screenshot({ path: tmpPng, animations: 'disabled' });
    execFileSync('cwebp', ['-quiet', '-q', '84', '-resize', '900', '0', tmpPng, '-o', webpPath]);
    await unlink(tmpPng);
    const bytes = await readFile(webpPath);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    manifest.plates[tract.slug] = {
      file: `${tract.slug}.webp`,
      sha256,
      sha: sha256.slice(0, 12),
      bytes: bytes.length,
      view: spec.viewLabel,
      hemi: spec.hemi,
      bundles: spec.bundles,
    };
    if ((idx + 1) % 10 === 0 || idx === tracts.length - 1) {
      console.log(`Rendered ${idx + 1}/${tracts.length}: ${tract.slug} (${(bytes.length / 1024).toFixed(1)} KB, ${spec.viewLabel})`);
    }
  }
  await ctx.close();
} finally {
  await browser.close();
}

await writeFile(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`DONE: ${Object.keys(manifest.plates).length} plates written to ${outDir}`);
