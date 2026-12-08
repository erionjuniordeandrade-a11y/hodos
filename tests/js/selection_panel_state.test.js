import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SELECTION_MODES,
  INITIAL_SELECTION_PANEL,
  selectionTransition,
  focusedBundleId,
  selectionCardVisible,
  pathwaysInViewVisible,
} from '../../viewer/selection_panel_state.js';

test('selection panel: closed state list and idle defaults', () => {
  assert.deepEqual(SELECTION_MODES, ['idle', 'focused', 'isolated']);
  assert.equal(INITIAL_SELECTION_PANEL.mode, 'idle');
  assert.equal(focusedBundleId(INITIAL_SELECTION_PANEL), null);
  assert.equal(selectionCardVisible(INITIAL_SELECTION_PANEL), false);
});

test('selection panel: picking a bundle focuses it and dims peers when multiple bundles are shown', () => {
  const bundles = ['AF_L', 'IFOF_L', 'CST_L'];
  const s1 = selectionTransition(INITIAL_SELECTION_PANEL, {
    type: 'PICK',
    activeBundles: bundles,
    pick: { kind: 'bundle', id: 'AF_L', label: 'Arcuate fasciculus, left', dec: 'association', tractSlug: 'af' },
  });
  assert.equal(s1.mode, 'focused');
  assert.equal(focusedBundleId(s1), 'AF_L');
  assert.equal(selectionCardVisible(s1), true);
  assert.equal(pathwaysInViewVisible(s1), true);
  assert.equal(selectionCardVisible(s1, { lessonActive: true }), false);
  assert.equal(selectionCardVisible(s1, { klinglerActive: true }), false);
});

test('selection panel: isolate remembers prior bundles and restore_all / light_all restores them', () => {
  const bundles = ['AF_L', 'IFOF_L', 'CST_L'];
  const focused = selectionTransition(INITIAL_SELECTION_PANEL, {
    type: 'PICK',
    activeBundles: bundles,
    pick: { kind: 'bundle', id: 'AF_L', label: 'Arcuate fasciculus, left' },
  });
  const isolated = selectionTransition(focused, { type: 'ISOLATE' });
  assert.equal(isolated.mode, 'isolated');
  assert.deepEqual(isolated.activeBundles, ['AF_L']);
  assert.deepEqual(isolated.preIsolateBundles, bundles);
  assert.equal(focusedBundleId(isolated), null);
  assert.equal(pathwaysInViewVisible(isolated), true);

  const restored = selectionTransition(isolated, { type: 'RESTORE_ALL' });
  assert.equal(restored.mode, 'idle');
  assert.equal(restored.picked, null);
  assert.deepEqual(restored.activeBundles, bundles);
  assert.equal(restored.preIsolateBundles, null);

  const rehydrated = selectionTransition(INITIAL_SELECTION_PANEL, { type: 'RESTORE_SNAPSHOT', snapshot: isolated });
  assert.equal(rehydrated.mode, 'isolated');
  assert.deepEqual(rehydrated.preIsolateBundles, bundles);
});

test('selection panel: syncing bundles clears pick when picked bundle is removed', () => {
  const focused = selectionTransition(INITIAL_SELECTION_PANEL, {
    type: 'PICK',
    activeBundles: ['AF_L', 'IFOF_L'],
    pick: { kind: 'bundle', id: 'AF_L', label: 'Arcuate fasciculus, left' },
  });
  const synced = selectionTransition(focused, { type: 'SYNC_BUNDLES', activeBundles: ['IFOF_L'] });
  assert.equal(synced.mode, 'idle');
  assert.equal(synced.picked, null);
  assert.deepEqual(synced.activeBundles, ['IFOF_L']);
});

test('selection panel: parcel and deep picks show selection card without dimming bundles or isolating', () => {
  const picked = selectionTransition(INITIAL_SELECTION_PANEL, {
    type: 'PICK',
    activeBundles: ['AF_L', 'CST_L'],
    pick: { kind: 'parcel', id: 'L:147', label: 'Left · 4, Primary motor cortex' },
  });
  assert.equal(picked.mode, 'focused');
  assert.equal(focusedBundleId(picked), null);
  assert.equal(selectionCardVisible(picked), true);
  assert.equal(pathwaysInViewVisible(picked), false);
  assert.equal(selectionTransition(picked, { type: 'ISOLATE' }), picked);
  assert.equal(selectionTransition(picked, { type: 'CLEAR' }).mode, 'idle');
});
