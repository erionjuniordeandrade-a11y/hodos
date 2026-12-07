import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url);
const readRel = (rel) => readFileSync(new URL(rel, ROOT), 'utf8');

test('frontend polish (better-ui): interactive controls prevent mobile tap flash and double-tap zoom delay', () => {
  const hodos = readRel('viewer/hodos.css');
  assert.match(hodos, /-webkit-tap-highlight-color\s*:\s*transparent/, 'hodos.css must suppress default gray mobile tap highlight');
  assert.match(hodos, /touch-action\s*:\s*manipulation/, 'hodos.css must set touch-action: manipulation on interactive controls');
});

test('frontend polish (emil-design-eng + design.md): buttons use 0.97 active press scale and honor reduced motion', () => {
  const hodos = readRel('viewer/hodos.css');
  assert.match(hodos, /button:active:not\(:disabled\)\{transform:scale\(0?\.97\)\}/, 'hodos.css buttons must scale to 0.97 on :active per design.md');
  assert.match(hodos, /@media\(prefers-reduced-motion:reduce\)\{[^\n]*button:active:not\(:disabled\)\{transform:none\}/, 'hodos.css reduced-motion reset must match :active:not(:disabled) specificity');
  const drills = readRel('viewer/drills.css');
  assert.match(drills, /\.drills-choice:active:not\(:disabled\)\{transform:scale\(0?\.97\)\}/, 'drills.css choices must use 0.97 active press scale per design.md');
  assert.match(drills, /@media\(prefers-reduced-motion:reduce\)\{[^\n]*\.drills-choice:active:not\(:disabled\)\{transform:none\}/, 'drills.css reduced-motion reset must match :active:not(:disabled) specificity');
});

test('frontend polish (better-interface): Views menu constrains height with contained scroll and wraps long labels on phone', () => {
  const hodos = readRel('viewer/hodos.css');
  assert.match(
    hodos,
    /\.atlas-view-menu\s+\.views\{[^}]*max-height\s*:[^}]*overflow-y\s*:\s*auto[^}]*overscroll-behavior\s*:\s*contain/,
    'Views menu must scroll inside available viewport height instead of clipping past .atlas-stage',
  );
  assert.match(
    hodos,
    /max-height:\s*520px\)\{[\s\S]{0,160}\.atlas-view-menu\s+\.views\{max-height:/,
    'Short landscape phones (<=520px tall) must cap Views menu inside the 260px stage',
  );
  assert.match(
    hodos,
    /\.atlas-view-menu\s+\.views\s+button\{[^}]*white-space\s*:\s*normal/,
    'Mobile Views menu buttons must wrap cleanly instead of truncating long labels inside 3 columns',
  );
});

test('frontend polish (better-ui + web-design-guidelines): scrollable overlays contain scroll and never strip focus outlines', () => {
  const hodos = readRel('viewer/hodos.css');
  assert.match(hodos, /\.scene-details-body\{[^}]*overscroll-behavior\s*:\s*contain/, 'scene-details-body must contain overscroll');
  const testing = readRel('viewer/testing.css');
  assert.match(testing, /\.table-wrap\{[^}]*overscroll-behavior\s*:\s*contain/, 'testing .table-wrap must contain overscroll');
  const panels = readRel('viewer/awake_sim_panels.css');
  assert.doesNotMatch(panels, /\.sim-mri-strip:focus-visible\{[^}]*outline\s*:\s*none/, 'sim-mri-strip must keep a visible focus ring instead of outline:none');
  assert.match(panels, /\.sim-debrief-body\{[^}]*overscroll-behavior\s*:\s*contain/, 'sim-debrief-body must contain overscroll');
});

test('frontend polish (better-typography): phone inputs meet 16px floor to prevent iOS Safari auto-zoom', () => {
  const hodos = readRel('viewer/hodos.css');
  assert.match(hodos, /#lessonPanel\s+#lessonSelect,\.atlas-controls\s+select\{font-size:1rem\}/, 'mobile lesson and atlas-controls selects must meet 1rem (16px)');
  assert.match(hodos, /#lessonProfile[^{]*\{[^}]*font-size\s*:\s*1rem/, 'mobile #lessonProfile must be at least 1rem (16px)');
  const testing = readRel('viewer/testing.css');
  assert.match(testing, /\.testing-filters\s+select,\s*\.testing-filters\s+input\{[^}]*font-size\s*:\s*1rem/, 'mobile testing filters must be at least 1rem (16px)');
  const sim = readRel('viewer/awake_sim_canvas.css');
  assert.match(sim, /@media\(max-width:760px\)\{\.sim-select\{font-size:1rem/, 'mobile simulator select must meet 1rem (16px)');
});

test('frontend polish (better-ui): touch-unfriendly hover rules in drills, testing, and awake sim panels are guarded by @media (hover: hover)', () => {
  for (const rel of ['viewer/drills.css', 'viewer/testing.css', 'viewer/awake_sim_panels.css', 'viewer/tract-page.css']) {
    const css = readRel(rel);
    assert.match(css, /@media\s*\(\s*hover\s*:\s*hover\s*\)/, `${rel} must guard hover highlights with @media (hover: hover)`);
  }
});
