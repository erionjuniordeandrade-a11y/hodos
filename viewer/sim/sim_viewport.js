// Browser-native 3D Surgical Viewport entry for the Hodos Awake Mapping Simulator.
// Orchestrates Three.js WebGL scene, HCP S1200 cortex, subpial tumor/cavity, HCP1065 tracts, probes, and overlays.
import * as THREE from '../vendor/three.module.js';
import CameraControls from '../vendor/camera-controls.js';
import {
  acceleratedRaycast,
  computeBoundsTree,
  disposeBoundsTree,
} from '../vendor/three-mesh-bvh.js';
import { bipolarSpreadMm, STIM_CURRENT_LIMITS_MA } from './sim_neurophys_core.js';
import { createSurgicalProbes } from './sim_probes.js';
import {
  clamp,
  createCortexUniforms,
  createCortexMaterial,
  computeCraniotomyConfig,
  frameScenarioCamera,
  applyCortexOpacityMode,
  loadCortexGeometries,
  vec3FromAny,
} from './sim_viewport_cortex.js';
import { createSurgicalFieldLayer } from './sim_viewport_hemostasis.js';
import { createTumorLayer } from './sim_viewport_tumor.js';
import { loadTractAssets, createTractLayer } from './sim_viewport_tracts.js';
import { createViewportOverlays } from './sim_viewport_overlays.js';
import { createViewportInput } from './sim_viewport_input.js';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;
CameraControls.install({ THREE });

/**
 * Mounts the 3D Surgical Viewport on Hodos's Three.js stack with real HCP S1200 cortex
 * and HCP1065 tractography assets.
 */
export async function mountSurgicalViewport(container, options = {}) {
  if (!container) throw new TypeError('mountSurgicalViewport requires a DOM container');

  const {
    assetBaseUrl = '../atlas/',
    dracoDecoderPath = null,
    onSurfaceHover = null,
    onSurfaceClick = null,
    onStimHoldStart = null,
    onStimHoldEnd = null,
    onResectStep = null,
    onOutsideWindowClick = null,
    onMissSurfaceClick = null,
    onTagClick = null,
    isPaused = null,
    onReady = null,
    onError = null,
  } = options;

  const resolvedAssetRoot = new URL(
    assetBaseUrl.endsWith('/') ? assetBaseUrl : `${assetBaseUrl}/`,
    document.baseURI
  );
  const resolvedDracoPath =
    dracoDecoderPath ||
    new URL('../vendor/addons/libs/draco/gltf/', resolvedAssetRoot).href;

  const computedPos = globalThis.getComputedStyle?.(container)?.position;
  if (!computedPos || computedPos === 'static') {
    container.style.position = 'relative';
  }

  const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') ?? {
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  };

  // --- Scene, Renderer, Camera, Controls ---
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a1017);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  Object.assign(renderer.domElement.style, {
    display: 'block',
    width: '100%',
    height: '100%',
    touchAction: 'none',
  });
  renderer.domElement.setAttribute('aria-label', 'Interactive 3D awake craniotomy surgical viewport');
  renderer.domElement.setAttribute('aria-describedby', 'simKeyboardHelp');
  renderer.domElement.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown ArrowLeft ArrowRight Enter');
  renderer.domElement.tabIndex = 0;
  container.appendChild(renderer.domElement);

  const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 1200);
  camera.up.set(0, 0, 1);
  camera.position.set(-160, -25, 40);

  const controls = new CameraControls(camera, renderer.domElement);
  controls.updateCameraUp();
  controls.smoothTime = reducedMotion.matches ? 0 : 0.2;
  controls.draggingSmoothTime = reducedMotion.matches ? 0 : 0.1;
  controls.minDistance = 60;
  controls.maxDistance = 320;
  controls.mouseButtons.left = CameraControls.ACTION.ROTATE;
  controls.mouseButtons.right = CameraControls.ACTION.TRUCK;
  controls.mouseButtons.middle = CameraControls.ACTION.DOLLY;
  // Ctrl/Cmd + wheel zooms the surgical field.
  controls.mouseButtons.wheel = CameraControls.ACTION.NONE;
  controls.touches.one = CameraControls.ACTION.TOUCH_ROTATE;
  controls.touches.two = CameraControls.ACTION.TOUCH_DOLLY_TRUCK;

  function onCanvasWheel(ev) {
    if (disposed) return;
    if (ev.ctrlKey || ev.metaKey) {
      ev.preventDefault();
      ev.stopPropagation();
      const step = clamp(-ev.deltaY * 0.45, -48, 48);
      if (step) controls.dolly(step, !reducedMotion.matches);
    }
  }
  renderer.domElement.addEventListener('wheel', onCanvasWheel, { passive: false });

  // --- Balanced Diffuse Operating-Microscope Surgical Lighting ---
  scene.add(new THREE.HemisphereLight(0xf6f0f5, 0x1a2533, 0.86));
  const keyLight = new THREE.DirectionalLight(0xfff6ec, 1.95);
  keyLight.position.set(-180, 60, 180);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0xc2daff, 0.88);
  rimLight.position.set(160, -140, 120);
  scene.add(rimLight);
  const headLight = new THREE.PointLight(0xfff4ea, 0.45, 360, 1.2);
  scene.add(headLight);

  // --- Shared Groups & Submodules ---
  const cortexUniforms = createCortexUniforms();

  const brainGroup = new THREE.Group();
  brainGroup.name = 'hcp-cortex-group';
  scene.add(brainGroup);

  const tumorGroup = new THREE.Group();
  tumorGroup.name = 'scenario-tumor-group';
  scene.add(tumorGroup);

  const tractGroup = new THREE.Group();
  tractGroup.name = 'hcp1065-tracts-group';
  tractGroup.visible = false;
  scene.add(tractGroup);

  const probes = createSurgicalProbes();
  scene.add(probes.group);

  const raycaster = new THREE.Raycaster();
  raycaster.firstHitOnly = true;

  const tumorLayer = createTumorLayer({ tumorGroup, cortexUniforms });
  const fieldLayer = createSurgicalFieldLayer(scene, tumorLayer);
  const tractLayer = createTractLayer({ tractGroup });
  const overlays = createViewportOverlays({
    container,
    scene,
    camera,
    renderer,
    cortexUniforms,
    tumorGroup,
    probes,
    onTagClick,
  });

  // --- Viewport State ---
  let disposed = false;
  let ready = false;
  let contextLost = false;
  let rafId = 0;
  let lastFrameMs = 0;
  let elapsedSec = 0;
  let draco = null;

  const hemis = {};
  let activeScenario = null;
  let activeHemisphere = 'L';
  let activeTool = 'bipolar';
  let amplitudeMa = 3.0;
  let spreadMm = bipolarSpreadMm(amplitudeMa);
  let simState = 'IDLE';
  let gradedMode = true;
  let xrayVisible = false;
  let debriefReveal = false;
  let currentTractDamageMap = null;
  let replayFrameIndex = null;
  let savedDebriefSnapshot = null;
  let needsRender = true;
  let wasIdle = false;

  function renderNow() {
    if (ready && !disposed && !contextLost) {
      renderer.render(scene, camera);
      overlays.updateTagProjections();
    }
  }

  const input = createViewportInput({
    container,
    renderer,
    camera,
    controls,
    probes,
    cortexUniforms,
    raycaster,
    getContext: () => ({
      disposed,
      activeScenario,
      activeHemisphere,
      activeTool,
      simState,
      gradedMode,
      debriefReveal,
      hemis,
      tumorLayer,
      getBleedFocus: fieldLayer.getBleedFocus,
      overlays,
      renderNow,
    }),
    callbacks: { onSurfaceHover, onSurfaceClick, onStimHoldStart, onStimHoldEnd, onResectStep, onOutsideWindowClick, onMissSurfaceClick },
  });

  function resize() {
    if (disposed) return;
    const w = Math.max(1, container.clientWidth || container.getBoundingClientRect().width || 640);
    const h = Math.max(1, container.clientHeight || container.getBoundingClientRect().height || 480);
    camera.aspect = w / h;
    const halfAngle = THREE.MathUtils.degToRad(17);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(halfAngle) * Math.max(1, 1.28 / camera.aspect)));
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    needsRender = true;
    overlays.updateTagProjections();
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();

  function syncVisualModes() {
    needsRender = true;
    applyCortexOpacityMode({
      hemis,
      cortexUniforms,
      activeHemisphere,
      xrayVisible,
      debriefReveal,
    });
    fieldLayer.setVisible(!debriefReveal);
    tractLayer.setVisible(debriefReveal || xrayVisible);
    tractLayer.applyStyles({ debriefReveal, tractDamageMap: currentTractDamageMap });
    overlays.setHideConfirmedVisuals(gradedMode && !debriefReveal);
  }

  function frameCameraToScenario(cfg, animate = true) {
    frameScenarioCamera(cfg, { controls, keyLight, debriefReveal, animate: animate && !reducedMotion.matches });
    needsRender = true;
  }

  // --- Controller Methods ---
  function loadScenario(scenario) {
    activeScenario = scenario || null;
    if (!activeScenario) return;

    setTutorialHintPoint(null);
    debriefReveal = false;
    currentTractDamageMap = null;
    simState = 'IDLE';
    replayFrameIndex = null;
    savedDebriefSnapshot = null;
    tractLayer.setBrainShift(null);
    overlays.resetForScenario();
    probes.setVisible(false);
    probes.setActive(false, 'IDLE');

    const cfg = computeCraniotomyConfig(activeScenario);
    activeHemisphere = cfg.hemi;

    cortexUniforms.uCranioCenter.value.copy(cfg.center);
    cortexUniforms.uCranioNormal.value.copy(cfg.normal);
    cortexUniforms.uCranioRadius.value = cfg.radiusMm;
    cortexUniforms.uFeedbackPoint.value.copy(cfg.center);
    cortexUniforms.uIrrigationPoint.value.copy(cfg.center);

    fieldLayer.configure(cfg, hemis[activeHemisphere]?.shell);
    tumorLayer.build(activeScenario);
    tractLayer.buildForScenario(activeScenario, { debriefReveal, tractDamageMap: null });
    syncVisualModes();
    frameCameraToScenario(cfg, false);
    overlays.updateTagProjections();
  }

  function setTool(tool) {
    if (!['bipolar', 'monopolar', 'aspirator', 'tag', 'cautery'].includes(tool)) return;
    activeTool = tool;
    probes.setTool(tool);
  }

  function setAmplitudeMa(ma, pulseWidthUs) {
    const val = Number(ma);
    if (!Number.isFinite(val)) return;
    amplitudeMa = clamp(val, 0, STIM_CURRENT_LIMITS_MA.taniguchi_hf.max);
    spreadMm = bipolarSpreadMm(amplitudeMa, pulseWidthUs);
    probes.setAmplitudeMa(amplitudeMa, spreadMm);
  }

  function setStimVisualState(nextSimState, activePoint3 = null) {
    needsRender = true;
    simState = nextSimState || 'IDLE';
    overlays.setStimVisualState(simState, activePoint3, {
      debriefReveal,
      stimHoldActive: input.isStimHoldActive(),
    });
  }

  function setXrayVisible(visible) {
    xrayVisible = Boolean(visible);
    syncVisualModes();
  }

  function setGradedMode(isGraded) {
    gradedMode = Boolean(isGraded);
    if (gradedMode) setTutorialHintPoint(null);
    syncVisualModes();
  }
  function setTutorialHintPoint(point3) {
    const enabled = Boolean(point3 && !gradedMode && !debriefReveal);
    cortexUniforms.uTutorialHintMix.value = enabled ? 1 : 0;
    if (enabled) cortexUniforms.uTutorialHintPoint.value.copy(vec3FromAny(point3));
  }

  function setDebriefReveal(enabled, tractDamageMap = null) {
    debriefReveal = Boolean(enabled);
    if (debriefReveal) setTutorialHintPoint(null);
    currentTractDamageMap = tractDamageMap ?? null;
    if (debriefReveal) {
      probes.setVisible(false);
      overlays.hideFeedback();
    } else if (replayFrameIndex !== null) {
      setReplayFrame(null);
    }
    syncVisualModes();
    if (activeScenario) {
      frameCameraToScenario(computeCraniotomyConfig(activeScenario), true);
    }
  }

  function setBrainShift(vectorMm) {
    tractLayer.setBrainShift(vectorMm);
    renderNow();
  }

  function setReplayFrame(frame) {
    if (!frame) {
      replayFrameIndex = null;
      overlays.hideReplayMarker();
      if (savedDebriefSnapshot) {
        const snap = savedDebriefSnapshot;
        savedDebriefSnapshot = null;
        tumorLayer.updateResected(snap.resectedIds);
        overlays.syncTags(snap.tags);
        if (snap.brainShift) tractLayer.setBrainShift(snap.brainShift);
      }
      renderNow();
      return;
    }

    if (replayFrameIndex === null && !savedDebriefSnapshot) {
      savedDebriefSnapshot = {
        resectedIds: [...tumorLayer.getResectedSet()],
        tags: overlays.getTagsSnapshot(),
        brainShift: tractLayer.getBrainShiftVec().toArray(),
      };
    }

    replayFrameIndex = Number.isFinite(Number(frame.index)) ? Number(frame.index) : 0;
    tumorLayer.updateResected(frame.resectedVoxelIds || []);
    overlays.syncTags(frame.tags || []);
    if (frame.brainShiftVector || frame.vectorMm) {
      tractLayer.setBrainShift(frame.brainShiftVector || frame.vectorMm);
    }
    overlays.setReplayMarker(frame);
    renderNow();
  }

  function updateResectedVoxels(resectedIds) {
    tumorLayer.updateResected(resectedIds);
    needsRender = true;
  }

  function syncTags(tagsArray) {
    overlays.syncTags(tagsArray);
    needsRender = true;
  }

  function triggerIrrigationEffect(point3 = null) {
    overlays.triggerIrrigationEffect(point3);
  }

  function resetCamera() {
    if (!activeScenario) return;
    frameCameraToScenario(computeCraniotomyConfig(activeScenario), true);
  }

  function getDebugState() {
    const target = controls.getTarget(new THREE.Vector3());
    const tutorialHintVisible = !!cortexUniforms.uTutorialHintMix.value && !gradedMode && !debriefReveal;
    const tutorialHintClientPoint = tutorialHintVisible
      ? input.projectWorldPoint(cortexUniforms.uTutorialHintPoint.value)
      : null;
    const lastHit = input.getLastHitInfo();
    return {
      ready,
      renderedFrames: renderer.info.render.frame,
      scenarioId: activeScenario?.id ?? null,
      visibleVoxelCount: tumorLayer.getVisibleCount(),
      totalVoxelCount: tumorLayer.getVoxels().length,
      resectedVoxelCount: tumorLayer.getResectedSet().size,
      tagCount: overlays.getTagCount(),
      xrayVisible,
      debriefReveal,
      activeTool,
      amplitudeMa,
      simState,
      gradedMode,
      brainShiftMm: tractLayer.getBrainShiftMm(),
      brainShiftVector: tractLayer.getBrainShiftArray(),
      replayFrameIndex,
      tutorialHintVisible,
      tutorialHintClientPoint,
      bleedClientPoint: fieldLayer.getBleedFocus() ? input.projectWorldPoint(fieldLayer.getBleedFocus()) : null,
      lastHit: lastHit && { surface: lastHit.surface, voxelId: lastHit.voxelId, siteId: lastHit.siteId },
      cameraPos: camera.position.toArray().map((n) => Math.round(n * 10) / 10),
      cameraTarget: target.toArray().map((n) => Math.round(n * 10) / 10),
      tractIds: tractLayer.getTractIds(),
    };
  }

  // --- Render Loop & Context Handling ---
  function renderFrame(now = performance.now()) {
    if (disposed || contextLost) return;
    rafId = requestAnimationFrame(renderFrame);
    if (isPaused?.()) { lastFrameMs = now; return; }

    const dt = lastFrameMs ? Math.min((now - lastFrameMs) / 1000, 0.05) : 0.016;
    lastFrameMs = now;
    elapsedSec += dt;

    const cameraMoved = controls.update(dt);
    const previousRadius = tumorLayer.getCavityRadius();
    const previousIrrigation = cortexUniforms.uIrrigationMix.value;
    headLight.position.copy(camera.position);
    overlays.updateAnimations(dt, elapsedSec, {
      ready,
      debriefReveal,
      reducedMotion: reducedMotion.matches,
      activeTool,
      amplitudeMa,
      spreadMm,
    });
    tumorLayer.advance(dt);
    fieldLayer.advance(elapsedSec, reducedMotion.matches);
    probes.update(elapsedSec);
    // Reuse the preserved buffer for static views. Redraw once when the probe
    // leaves or motion stops so the last animated frame never sticks onscreen.
    const idle = reducedMotion.matches && gradedMode && simState === 'IDLE'
      && !probes.group.visible && !cortexUniforms.uFeedbackMode.value
      && !cortexUniforms.uIrrigationMix.value && !tumorLayer.getCavityRadius();
    const unchanged = idle && wasIdle;
    wasIdle = idle;
    if ((debriefReveal || unchanged) && !needsRender && !cameraMoved && replayFrameIndex === null
      && !cortexUniforms.uFeedbackMode.value
      && previousRadius === tumorLayer.getCavityRadius()
      && previousIrrigation === cortexUniforms.uIrrigationMix.value) return;
    needsRender = false;
    renderer.render(scene, camera);
    overlays.updateTagProjections();
  }

  function startLoop() {
    if (!rafId && !disposed && !contextLost) {
      lastFrameMs = 0;
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  function onContextLost(ev) {
    ev.preventDefault();
    contextLost = true;
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  function onContextRestored() {
    contextLost = false;
    resize();
    startLoop();
  }
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(rafId);
    rafId = 0;
    resizeObserver.disconnect();
    input.dispose();
    renderer.domElement.removeEventListener('wheel', onCanvasWheel);
    renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
    renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

    overlays.dispose();
    tumorLayer.dispose();
    tractLayer.dispose();
    fieldLayer.dispose();
    probes.dispose();
    for (const host of Object.values(hemis)) {
      host.geo?.disposeBoundsTree?.();
      host.geo?.dispose();
      host.material?.dispose();
    }
    draco?.dispose();
    controls.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  }

  const controller = {
    loadScenario,
    setTool,
    setAmplitudeMa,
    setStimVisualState,
    setGradedMode,
    setXrayVisible,
    setDebriefReveal,
    setTutorialHintPoint,
    setBrainShift,
    setReplayFrame,
    updateResectedVoxels,
    setHemostasis: (field) => fieldLayer.update(field, elapsedSec),
    syncTags,
    triggerIrrigationEffect,
    getTractData: tractLayer.getTractData,
    getDebugState,
    simulateClickAtWorldPoint: input.simulateClickAtWorldPoint,
    projectWorldPoint: input.projectWorldPoint,
    resetCamera,
    dispose,
  };

  // --- Load Real HCP S1200 Cortex + HCP1065 Tracts in Parallel ---
  try {
    const [cortexAssets, tractAssets] = await Promise.all([
      loadCortexGeometries({ resolvedAssetRoot, resolvedDracoPath }),
      loadTractAssets(resolvedAssetRoot),
    ]);
    draco = cortexAssets.draco;

    if (disposed) {
      cortexAssets.leftGeo.disposeBoundsTree?.();
      cortexAssets.leftGeo.dispose();
      cortexAssets.rightGeo.disposeBoundsTree?.();
      cortexAssets.rightGeo.dispose();
      draco?.dispose();
      return controller;
    }

    tractLayer.setCatalog(tractAssets.tractsJson, tractAssets.tractsBinBuffer);

    for (const [h, geo] of [
      ['L', cortexAssets.leftGeo],
      ['R', cortexAssets.rightGeo],
    ]) {
      const material = createCortexMaterial(cortexUniforms, {
        isActiveHemisphere: h === activeHemisphere,
      });
      const shell = new THREE.Mesh(geo, material);
      shell.name = `cortex-${h}`;
      shell.userData = { kind: 'cortex', hemisphere: h };
      brainGroup.add(shell);
      hemis[h] = { geo, shell, material };
    }

    syncVisualModes();
    ready = true;
    renderer.render(scene, camera);
    startLoop();
    onReady?.({
      tractsJson: tractAssets.tractsJson,
      tractsBinBuffer: tractAssets.tractsBinBuffer,
      controller,
    });
    return controller;
  } catch (error) {
    onError?.(error);
    dispose();
    throw error;
  }
}
