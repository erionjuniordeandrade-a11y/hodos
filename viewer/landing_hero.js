import {createHeroState, heroTransition} from './hero_atlas_state.js';

const loopback = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

const container = document.getElementById('heroAtlasCanvas');
const wrap = document.getElementById('heroAtlasWrap');
const controls = document.getElementById('heroAtlasUi');
if (container && wrap && controls) {
  const ui = {
    poster: document.getElementById('heroAtlasPoster'),
    launch: document.getElementById('heroAtlasLaunch'),
    readout: document.getElementById('heroProbeReadout'),
    readoutKicker: document.getElementById('heroReadoutKicker'),
    readoutTitle: document.getElementById('heroReadoutTitle'),
    readoutBody: document.getElementById('heroReadoutBody'),
    readoutMeta: document.getElementById('heroReadoutMeta'),
    readoutLinks: document.getElementById('heroReadoutLinks'),
    explore: document.getElementById('heroModeExplore'),
    map: document.getElementById('heroModeMap'),
    peel: document.getElementById('heroPeelRange'),
    peelValue: document.getElementById('heroPeelValue'),
    maGroup: document.getElementById('heroMaGroup'),
    maDown: document.getElementById('heroMaDown'),
    maUp: document.getElementById('heroMaUp'),
    maValue: document.getElementById('heroMaValue'),
    hint: document.getElementById('heroAtlasHint'),
    caption: document.getElementById('heroAtlasCaption'),
  };
  let state = createHeroState();
  let controller = null;
  let readySettled = false;
  let resolveReady;
  let rejectReady;
  let ready;

  function resetReadyPromise() {
    readySettled = false;
    ready = new Promise((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
    ready.catch(() => {});
  }
  resetReadyPromise();

  function renderLink(href, label) {
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.textContent = label;
    return anchor;
  }

  function renderReadout(result) {
    ui.readout.hidden = !result;
    ui.readoutLinks.replaceChildren();
    ui.readout.removeAttribute('data-family');
    ui.readout.removeAttribute('data-result');
    if (!result) return;

    const tract = result.tract;
    const modeName = state.status === 'map' ? 'Map It · DES' : 'Explore';
    ui.readoutKicker.textContent = tract
      ? `${modeName} · ${tract.family} · HCP1065 group reference`
      : `${modeName} · HCP1065 group reference`;
    ui.readoutTitle.textContent = result.headline || 'Reference atlas probe';
    ui.readoutBody.textContent = result.explanation || '';
    if (result.patientUtterance) {
      const quote = document.createElement('q');
      quote.textContent = result.patientUtterance;
      ui.readoutBody.append(document.createTextNode(' '), quote);
    }
    const point = result.point3 || [0, 0, 0];
    const current = state.status === 'map' ? ` · ${state.amplitudeMa.toFixed(1)} mA` : '';
    ui.readoutMeta.textContent = `MNI group-reference point ${point.map((n) => Number(n).toFixed(1)).join(', ')} mm · ${result.radiusMm} mm probe${current} · simulated readout`;
    if (tract) ui.readout.dataset.family = tract.family;
    ui.readout.dataset.result = result.outcome === 'positive' ? 'deficit' : result.outcome;
    if (result.link?.href) ui.readoutLinks.append(renderLink(result.link.href, result.link.label || 'Open related activity'));
    if (result.link?.lessonHref && result.link.lessonHref !== result.link.href) {
      ui.readoutLinks.append(renderLink(result.link.lessonHref, 'Read the tract lesson'));
    }
  }

  function render() {
    const live = state.status === 'explore' || state.status === 'map';
    const selectedMode = live ? state.status : state.requestedMode;
    wrap.dataset.heroState = state.status;
    controls.hidden = false;
    ui.explore?.setAttribute('aria-pressed', String(selectedMode === 'explore'));
    ui.map?.setAttribute('aria-pressed', String(selectedMode === 'map'));
    ui.maGroup.hidden = selectedMode !== 'map';
    ui.peel.value = String(state.peelPercent);
    ui.peelValue.value = `${state.peelPercent}%`;
    ui.peelValue.textContent = `${state.peelPercent}%`;
    ui.maValue.value = `${state.amplitudeMa.toFixed(1)} mA`;
    ui.maValue.textContent = `${state.amplitudeMa.toFixed(1)} mA`;
    ui.maDown.disabled = state.amplitudeMa <= 0.5;
    ui.maUp.disabled = state.amplitudeMa >= 15;
    if (live) {
      wrap.hidden = false;
      wrap.dataset.live = 'true';
      wrap.dataset.mode = state.status;
      ui.poster?.classList.add('is-atlas-live');
      if (ui.launch) ui.launch.hidden = true;
      ui.hint.textContent = state.status === 'map'
        ? 'Group-reference DES teaching model. Click a cortical site to stimulate. Results are synthetic, not patient-specific.'
        : 'Drag to orbit. Ctrl or Cmd with scroll zooms. Click a gyrus or exposed tract to explore.';
      if (ui.caption) {
        ui.caption.textContent = state.probeResult
          ? `${state.probeResult.outcome === 'positive' ? 'Simulated response' : 'Simulated readout'} from group HCP1065 tractography. Educational draft, not a clinical tool.`
          : 'HCP S1200 group cortex with sampled HCP1065 tracts. Group anatomy for education, not individual localization or clinical guidance.';
      }
      renderReadout(state.probeResult);
      return;
    }
    if (state.status === 'error') {
      wrap.hidden = true;
      ui.poster?.classList.remove('is-atlas-live');
      if (ui.launch) {
        ui.launch.hidden = false;
        ui.launch.disabled = false;
        ui.launch.textContent = 'Retry interactive 3D brain';
      }
      ui.hint.textContent = 'Interactive atlas unavailable. The reference image remains visible, and the lessons are ready below.';
      renderReadout(null);
      return;
    }
    if (state.status === 'loading') {
      if (ui.launch) {
        ui.launch.disabled = true;
        ui.launch.textContent = 'Loading 3D brain...';
      }
      ui.hint.textContent = 'Loading the HCP reference cortex and tractography.';
    } else {
      if (ui.launch) {
        ui.launch.hidden = false;
        ui.launch.disabled = false;
        ui.launch.textContent = 'Load interactive 3D brain';
      }
      ui.hint.textContent = 'Choose Explore or Map It to load the HCP group-reference atlas. Educational draft, not a clinical tool.';
    }
  }

  function dispatch(event) {
    const previous = state;
    state = heroTransition(state, event);
    if (state !== previous) render();
    return state;
  }

  function selectMode(mode) {
    if (!['explore', 'map'].includes(mode)) return;
    if (!controller) {
      if (state.status === 'loading') dispatch({type: 'SELECT_MODE', mode});
      else mount(mode);
      return;
    }
    dispatch({type: 'SELECT_MODE', mode});
    controller.setMode(mode);
  }

  function setPeel(percent) {
    const value = Number(percent);
    if (!Number.isFinite(value)) return;
    dispatch({type: 'SET_PEEL', value});
    if (controller) controller.setPeel(state.peelPercent / 100);
    else if (state.status === 'poster' || state.status === 'error') mount('explore');
  }

  function setAmplitude(value) {
    dispatch({type: 'SET_AMPLITUDE', value});
    controller?.setAmplitudeMa(state.amplitudeMa);
  }

  function onProbeResult(result) {
    dispatch({type: 'PROBE', result});
  }

  function enableTestHook() {
    if (!loopback.has(location.hostname)) return;
    window.__heroAtlasTest = Object.freeze({
      get ready() { return ready; },
      state: () => ({...state, debug: controller?.getDebugState() ?? null}),
      setPeel: async (percent) => { await ready; setPeel(percent); return controller.getDebugState(); },
      setMode: async (mode) => { await ready; selectMode(mode); return controller.getDebugState(); },
      probeAtWorldPoint: async (point3) => { await ready; return controller.probeAtWorldPoint(point3); },
    });
  }

  async function mount(mode = state.requestedMode) {
    if (!['poster', 'error'].includes(state.status)) return;
    if (state.status === 'error') resetReadyPromise();
    dispatch({type: 'LOAD', mode});
    try {
      const {mountHeroAtlas} = await import('./hero_atlas.js');
      controller = await mountHeroAtlas(container, {
        assetBaseUrl: './atlas/',
        onProbeResult,
        onError: (error) => dispatch({type: 'ERROR', message: error?.message}),
      });
      if (state.status === 'error') return;
      dispatch({type: 'READY'});
      controller.setMode(state.status);
      controller.setAmplitudeMa(state.amplitudeMa);
      controller.setPeel(state.peelPercent / 100);
      document.dispatchEvent(new Event('hodos:hero-atlas-live'));
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      resolveReady({ready: true, debug: controller.getDebugState()});
      readySettled = true;
    } catch (error) {
      dispatch({type: 'ERROR', message: error?.message});
      if (!readySettled) rejectReady(error);
    }
  }

  ui.launch?.addEventListener('click', () => selectMode('explore'));
  ui.explore.addEventListener('click', () => selectMode('explore'));
  ui.map.addEventListener('click', () => selectMode('map'));
  ui.peel.addEventListener('input', () => setPeel(ui.peel.value));
  ui.maDown.addEventListener('click', () => setAmplitude(state.amplitudeMa - 0.5));
  ui.maUp.addEventListener('click', () => setAmplitude(state.amplitudeMa + 0.5));
  enableTestHook();
  render();
}
