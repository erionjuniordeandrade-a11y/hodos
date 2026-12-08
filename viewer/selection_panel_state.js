// Pure ADR 0001 state machine for the Atlas Selection Panel & Pathway Dimming.
// States are closed; DOM and WebGL only project the returned state.

export const SELECTION_MODES = Object.freeze(['idle', 'focused', 'isolated']);

export const INITIAL_SELECTION_PANEL = Object.freeze({
  mode: 'idle',
  picked: null,
  activeBundles: Object.freeze([]),
  preIsolateBundles: null,
});

function uniq(list) {
  return Object.freeze([...new Set((list || []).filter(Boolean))]);
}

function freezePick(pick) {
  if (!pick || !pick.kind || !pick.id) return null;
  return Object.freeze({
    kind: pick.kind,
    id: String(pick.id),
    label: String(pick.label || pick.id),
    group: pick.group ? String(pick.group) : '',
    dec: pick.dec ? String(pick.dec) : '',
    summary: pick.summary ? String(pick.summary) : '',
    source: pick.source ? String(pick.source) : '',
    tractSlug: pick.tractSlug ? String(pick.tractSlug) : '',
    testingUrl: pick.testingUrl ? String(pick.testingUrl) : '',
    practiceUrl: pick.practiceUrl ? String(pick.practiceUrl) : '',
    lessonId: pick.lessonId ? String(pick.lessonId) : '',
  });
}

export function selectionTransition(state = INITIAL_SELECTION_PANEL, event = {}) {
  const cur = state && SELECTION_MODES.includes(state.mode) ? state : INITIAL_SELECTION_PANEL;
  switch (event.type) {
    case 'PICK': {
      const picked = freezePick(event.pick);
      if (!picked) return cur;
      const activeBundles = event.activeBundles ? uniq(event.activeBundles) : cur.activeBundles;
      const keepIsolated = cur.mode === 'isolated' && picked.kind === 'bundle' && activeBundles.length === 1 && activeBundles[0] === picked.id;
      return Object.freeze({
        mode: keepIsolated ? 'isolated' : 'focused',
        picked,
        activeBundles,
        preIsolateBundles: keepIsolated ? cur.preIsolateBundles : null,
      });
    }
    case 'ISOLATE': {
      if (!cur.picked || cur.picked.kind !== 'bundle') return cur;
      if (cur.mode === 'isolated') return cur;
      const bundleId = cur.picked.id;
      const prior = cur.activeBundles.includes(bundleId) ? cur.activeBundles : uniq([bundleId, ...cur.activeBundles]);
      if (prior.length <= 1) return cur;
      return Object.freeze({
        mode: 'isolated',
        picked: cur.picked,
        activeBundles: Object.freeze([bundleId]),
        preIsolateBundles: prior,
      });
    }
    case 'RESTORE_ALL': {
      const restored = cur.preIsolateBundles?.length ? cur.preIsolateBundles : cur.activeBundles;
      return Object.freeze({
        mode: 'idle',
        picked: null,
        activeBundles: restored,
        preIsolateBundles: null,
      });
    }
    case 'LIGHT_ALL': {
      const restored = cur.preIsolateBundles?.length ? cur.preIsolateBundles : cur.activeBundles;
      return Object.freeze({
        mode: 'idle',
        picked: null,
        activeBundles: restored,
        preIsolateBundles: null,
      });
    }
    case 'SYNC_BUNDLES': {
      const activeBundles = uniq(event.activeBundles);
      if (cur.picked?.kind === 'bundle' && !activeBundles.includes(cur.picked.id)) {
        return Object.freeze({
          mode: 'idle',
          picked: null,
          activeBundles,
          preIsolateBundles: null,
        });
      }
      const mode = cur.mode === 'isolated' && activeBundles.length !== 1 ? 'focused' : cur.mode;
      return Object.freeze({
        mode,
        picked: cur.picked,
        activeBundles,
        preIsolateBundles: mode === 'isolated' ? cur.preIsolateBundles : null,
      });
    }
    case 'RESTORE_SNAPSHOT': {
      const snap = event.snapshot;
      if (!snap || !SELECTION_MODES.includes(snap.mode)) return cur;
      return Object.freeze({
        mode: snap.mode,
        picked: freezePick(snap.picked),
        activeBundles: uniq(snap.activeBundles),
        preIsolateBundles: snap.preIsolateBundles?.length ? uniq(snap.preIsolateBundles) : null,
      });
    }
    case 'CLEAR':
      if (cur.mode === 'idle' && !cur.picked) return cur;
      return Object.freeze({
        mode: 'idle',
        picked: null,
        activeBundles: cur.activeBundles,
        preIsolateBundles: null,
      });
    default:
      return cur;
  }
}

/** Bundle id to keep vivid while dimming all other displayed bundles, or null when nothing is dimmed. */
export function focusedBundleId(state) {
  if (!state || state.mode !== 'focused') return null;
  if (state.picked?.kind !== 'bundle') return null;
  return state.activeBundles.length > 1 && state.activeBundles.includes(state.picked.id) ? state.picked.id : null;
}

/** Whether the floating Selection Card should be visible (Explore/Library only; never over active lessons or Klingler). */
export function selectionCardVisible(state, { lessonActive = false, klinglerActive = false } = {}) {
  return !lessonActive && !klinglerActive && !!state?.picked && state.mode !== 'idle';
}

/** Whether the Pathways in View list should show alongside the Selection Card. */
export function pathwaysInViewVisible(state, { lessonActive = false, klinglerActive = false } = {}) {
  if (lessonActive || klinglerActive || !state || state.mode === 'idle') return false;
  return state.picked?.kind === 'bundle' && (state.activeBundles.length > 1 || state.mode === 'isolated');
}
