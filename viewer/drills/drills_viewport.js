// Full-canvas 3D surgical puzzle viewport for /labs/drills. Reuses the Awake Sim cortex shader,
// HCP S1200 cortex, and HCP1065 streamlines. Prompt view: pial cortex + mid-OR cavity + probe.
// Revealed view: Fresnel glass shell + ghosted group prior vs luminous patient-shifted tracts.
import * as THREE from '../vendor/three.module.js';
import CameraControls from '../vendor/camera-controls.js';
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from '../vendor/three-mesh-bvh.js';
import {
  clamp,
  createCortexUniforms,
  createCortexMaterial,
  applyCortexOpacityMode,
  loadCortexGeometries,
} from '../sim/sim_viewport_cortex.js';
import { loadTractAssets } from '../sim/sim_viewport_tracts.js';
import {
  createPuzzleTractLayer,
  normalizeShifts,
  threatenedIdList,
  toVec,
} from './drills_viewport_tracts.js';
import { createCavityMesh, createProbeMarker, clearTags, syncTagSprites } from './drills_viewport_props.js';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;
CameraControls.install({ THREE });

const BRAIN_CENTER = new THREE.Vector3(0, -18, 12);

/**
 * Mounts the puzzle viewport. Returns the controller:
 * { loadPuzzle, setRevealed, setSculptDepthMm, resetCamera, projectWorldPoint, getTractData, getDebugState, dispose }.
 */
export async function mountDrillsViewport(container, options = {}) {
  if (!container) throw new TypeError('mountDrillsViewport requires a DOM container');
  const { assetBaseUrl = './atlas/', onReady = null, onError = null } = options;
  const root = new URL(assetBaseUrl.endsWith('/') ? assetBaseUrl : `${assetBaseUrl}/`, document.baseURI);
  const dracoPath = new URL('../vendor/addons/libs/draco/gltf/', root).href;

  const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') ?? { matches: false };

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a1017);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  const canvas = renderer.domElement;
  canvas.className = 'drills-canvas';
  canvas.setAttribute('aria-label', 'Interactive 3D surgical puzzle viewport');
  canvas.tabIndex = 0;
  container.appendChild(canvas);

  const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 1200);
  camera.up.set(0, 0, 1);
  camera.position.set(-170, -20, 50);
  const controls = new CameraControls(camera, canvas);
  controls.updateCameraUp();
  controls.smoothTime = reducedMotion.matches ? 0 : 0.2;
  controls.draggingSmoothTime = reducedMotion.matches ? 0 : 0.1;
  controls.minDistance = 70;
  controls.maxDistance = 360;
  controls.mouseButtons.left = CameraControls.ACTION.ROTATE;
  controls.mouseButtons.right = CameraControls.ACTION.TRUCK;
  controls.mouseButtons.middle = CameraControls.ACTION.DOLLY;
  controls.mouseButtons.wheel = CameraControls.ACTION.NONE; // plain wheel scrolls the page
  controls.touches.one = CameraControls.ACTION.TOUCH_ROTATE;
  controls.touches.two = CameraControls.ACTION.TOUCH_DOLLY_TRUCK;

  let disposed = false;
  function onWheel(ev) {
    if (disposed || !(ev.ctrlKey || ev.metaKey)) return;
    ev.preventDefault();
    ev.stopPropagation();
    controls.dolly(clamp(-ev.deltaY * 0.45, -48, 48), !reducedMotion.matches);
  }
  canvas.addEventListener('wheel', onWheel, { passive: false });

  scene.add(new THREE.HemisphereLight(0xf6f0f5, 0x1a2533, 0.86));
  const keyLight = new THREE.DirectionalLight(0xfff6ec, 1.9);
  keyLight.position.set(-180, 60, 180);
  const rimLight = new THREE.DirectionalLight(0xc2daff, 0.9);
  rimLight.position.set(160, -140, 120);
  const headLight = new THREE.PointLight(0xfff4ea, 0.45, 360, 1.2);
  scene.add(keyLight, rimLight, headLight);

  const cortexUniforms = createCortexUniforms();
  const brainGroup = new THREE.Group();
  const ghostGroup = new THREE.Group();
  const patientGroup = new THREE.Group();
  const tagGroup = new THREE.Group();
  const cavityMesh = createCavityMesh();
  const marker = createProbeMarker();
  cavityMesh.visible = false;
  ghostGroup.visible = false;
  patientGroup.visible = false;
  scene.add(brainGroup, ghostGroup, patientGroup, cavityMesh, tagGroup, marker.group);
  const tractLayer = createPuzzleTractLayer({ ghostGroup, patientGroup });

  const hemis = {};
  let tractsJson = null;
  let tractsBinBuffer = null;
  let ready = false;
  let contextLost = false;
  let rafId = 0;
  let lastMs = 0;
  let elapsed = 0;
  let draco = null;

  let puzzle = null;
  let hemisphere = 'L';
  let revealed = false;
  let revealInfo = null;
  let sculptDepthMm = 0;
  let sculptTouched = false;
  let cavityRadius = 8;
  let normal = new THREE.Vector3(-0.9, 0.1, 0.4).normalize();
  let shifts = new Map();
  let probeAd = false;

  const tractIdSet = () => new Set([...(puzzle?.keyTracts || []).map(String), ...shifts.keys()]);

  function restyleTracts() {
    if (!puzzle) return [];
    const forced = sculptTouched ? [] : threatenedIdList(revealInfo?.threatenedTracts);
    return tractLayer.refreshStyles(toVec(puzzle.cavityCenter), cavityRadius, forced);
  }

  function applyCavity() {
    if (!puzzle) return;
    const center = toVec(puzzle.cavityCenter);
    cavityMesh.position.copy(center);
    cavityMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    cavityMesh.scale.setScalar(Math.max(0.1, cavityRadius));
    cavityMesh.visible = true;
    cortexUniforms.uCavityCenter.value.copy(center);
    cortexUniforms.uCavityOpenRadius.value = cavityRadius;
    cortexUniforms.uTumorCenter.value.copy(center);
    cortexUniforms.uTumorRadius.value = cavityRadius;
  }

  function applyVisualMode() {
    applyCortexOpacityMode({
      hemis, cortexUniforms, activeHemisphere: hemisphere, xrayVisible: false, debriefReveal: revealed, craniotomyRing: null,
    });
    ghostGroup.visible = revealed;
    patientGroup.visible = revealed;
    marker.group.visible = Boolean(puzzle && !revealed);
    cortexUniforms.uFeedbackMode.value = revealed || !puzzle ? 0 : probeAd ? 2 : 1;
    marker.material.color.setHex(probeAd ? 0xf59e0b : 0x38e8ff);
  }

  function frameCamera(animate) {
    if (!puzzle) return;
    const tween = Boolean(animate && !reducedMotion.matches);
    const center = toVec(puzzle.cavityCenter);
    const sign = hemisphere === 'R' ? 1 : -1;
    let target;
    let pos;
    if (revealed) {
      target = center.clone().lerp(BRAIN_CENTER, 0.3);
      const dir = normal.clone().multiplyScalar(0.6).add(new THREE.Vector3(sign * 0.5, -0.5, 0.35)).normalize();
      pos = target.clone().addScaledVector(dir, 235);
    } else {
      target = center.clone().lerp(toVec(puzzle.probePoint, [center.x, center.y, center.z]), 0.35);
      pos = target.clone().addScaledVector(normal, 150).add(new THREE.Vector3(0, -14, 10));
    }
    controls.setLookAt(pos.x, pos.y, pos.z, target.x, target.y, target.z, tween);
    keyLight.position.copy(pos).add(new THREE.Vector3(0, 35, 75));
    controls.update(0);
  }

  function loadPuzzle(next) {
    if (!next) return;
    puzzle = next;
    hemisphere = next.hemisphere === 'R' ? 'R' : 'L';
    revealed = false;
    revealInfo = null;
    sculptDepthMm = 0;
    sculptTouched = false;
    shifts = normalizeShifts(next.tractShifts);
    probeAd = next.ecogState === 'AFTERDISCHARGE';
    cavityRadius = clamp(Number(next.cavityRadiusMm) || 8, 4, 60);

    const center = toVec(next.cavityCenter);
    const sign = hemisphere === 'R' ? 1 : -1;
    const out = center.clone().sub(BRAIN_CENTER);
    out.x = out.x * 0.5 + sign * 18; // bias toward the lateral convexity
    normal = out.lengthSq() > 1 ? out.normalize() : new THREE.Vector3(sign * 0.9, 0.05, 0.4).normalize();
    cortexUniforms.uCranioCenter.value.copy(center);
    cortexUniforms.uCranioNormal.value.copy(normal);
    cortexUniforms.uCranioRadius.value = Math.max(30, cavityRadius + 22);
    cortexUniforms.uResectionFraction.value = clamp((Number(next.eorStartPct) || 0) / 100, 0, 1);
    cortexUniforms.uFeedbackPoint.value.copy(toVec(next.probePoint));

    tractLayer.sync(tractIdSet(), shifts, toVec(next.atlasShiftMm));
    marker.place(next.probePoint, normal);
    syncTagSprites(tagGroup, next.tags, next.cavityCenter, cavityRadius, normal);
    applyCavity();
    applyVisualMode();
    restyleTracts();
    frameCamera(false);
  }

  function setRevealed(enabled, info = null) {
    revealed = Boolean(enabled);
    revealInfo = revealed ? info || {} : null;
    if (revealed && info?.tractShifts) shifts = normalizeShifts(info.tractShifts);
    if (puzzle) {
      const ids = tractIdSet();
      if (revealed) for (const id of threatenedIdList(info?.threatenedTracts)) ids.add(id);
      tractLayer.sync(ids, shifts, toVec(puzzle.atlasShiftMm));
    }
    applyVisualMode();
    const threatened = restyleTracts();
    frameCamera(true);
    return threatened;
  }

  function setSculptDepthMm(mm) {
    if (!puzzle) return { cavityRadiusMm: cavityRadius, threatenedTracts: [] };
    sculptDepthMm = clamp(Number(mm) || 0, -5, 10);
    sculptTouched = sculptTouched || sculptDepthMm !== 0;
    cavityRadius = Math.max(4, (Number(puzzle.cavityRadiusMm) || 8) + sculptDepthMm);
    applyCavity();
    return { cavityRadiusMm: cavityRadius, threatenedTracts: restyleTracts().map((t) => ({ ...t })) };
  }

  function resize() {
    if (disposed) return;
    const w = Math.max(1, container.clientWidth || container.getBoundingClientRect().width || 640);
    const h = Math.max(1, container.clientHeight || container.getBoundingClientRect().height || 480);
    camera.aspect = w / h;
    const half = THREE.MathUtils.degToRad(17);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(half) * Math.max(1, 1.28 / camera.aspect)));
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();

  function renderFrame(now = performance.now()) {
    if (disposed || contextLost) return;
    rafId = requestAnimationFrame(renderFrame);
    const dt = lastMs ? Math.min((now - lastMs) / 1000, 0.05) : 0.016;
    lastMs = now;
    elapsed += dt;
    controls.update(dt);
    headLight.position.copy(camera.position);
    cortexUniforms.uTime.value = elapsed;
    cortexUniforms.uPulseOffset.value = reducedMotion.matches || revealed ? 0 : 0.16 * Math.sin(elapsed * Math.PI * 2 * 1.1);
    if (marker.group.visible) {
      const rate = probeAd ? 5.2 : 2.2;
      marker.ring.scale.setScalar(reducedMotion.matches ? 1 : 1 + 0.28 * Math.sin(elapsed * rate));
      marker.material.opacity = reducedMotion.matches ? 0.9 : 0.62 + 0.33 * (0.5 + 0.5 * Math.sin(elapsed * rate));
    }
    renderer.render(scene, camera);
  }
  function startLoop() {
    if (!rafId && !disposed && !contextLost) {
      lastMs = 0;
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
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);

  function getDebugState() {
    const target = controls.getTarget(new THREE.Vector3());
    return {
      ready,
      puzzleNumber: puzzle?.number ?? null,
      puzzleId: puzzle?.id ?? null,
      hemisphere,
      revealed,
      sculptDepthMm,
      cavityRadiusMm: Math.round(cavityRadius * 100) / 100,
      probeState: probeAd ? 'AFTERDISCHARGE' : 'IDLE',
      ghostVisible: ghostGroup.visible,
      patientVisible: patientGroup.visible,
      glassMix: cortexUniforms.uDebriefReveal.value,
      tractIds: tractLayer.getVisibleIds(),
      threatenedTracts: tractLayer.getThreatened(),
      tagCount: tagGroup.children.length,
      cameraPos: camera.position.toArray().map((n) => Math.round(n * 10) / 10),
      cameraTarget: target.toArray().map((n) => Math.round(n * 10) / 10),
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(rafId);
    rafId = 0;
    resizeObserver.disconnect();
    canvas.removeEventListener('wheel', onWheel);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    canvas.removeEventListener('webglcontextrestored', onContextRestored);
    tractLayer.dispose();
    clearTags(tagGroup);
    cavityMesh.geometry.dispose();
    cavityMesh.material.dispose();
    marker.dispose();
    for (const host of Object.values(hemis)) {
      host.geo?.disposeBoundsTree?.();
      host.geo?.dispose();
      host.material?.dispose();
    }
    draco?.dispose();
    controls.dispose();
    renderer.dispose();
    canvas.remove();
  }

  const controller = {
    loadPuzzle,
    setRevealed,
    setSculptDepthMm,
    resetCamera: () => frameCamera(true),
    projectWorldPoint(point3) {
      const v = toVec(point3).project(camera);
      const rect = canvas.getBoundingClientRect();
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
    },
    getTractData: () => ({ tractsJson, tractsBinBuffer }),
    getDebugState,
    dispose,
  };

  try {
    const [cortex, tracts] = await Promise.all([
      loadCortexGeometries({ resolvedAssetRoot: root, resolvedDracoPath: dracoPath }),
      loadTractAssets(root),
    ]);
    draco = cortex.draco;
    if (disposed) {
      for (const geo of [cortex.leftGeo, cortex.rightGeo]) {
        geo.disposeBoundsTree?.();
        geo.dispose();
      }
      draco?.dispose();
      return controller;
    }
    tractsJson = tracts.tractsJson;
    tractsBinBuffer = tracts.tractsBinBuffer;
    tractLayer.setCatalog(tractsJson, tractsBinBuffer);
    for (const [h, geo] of [['L', cortex.leftGeo], ['R', cortex.rightGeo]]) {
      const material = createCortexMaterial(cortexUniforms, { isActiveHemisphere: h === hemisphere });
      const shell = new THREE.Mesh(geo, material);
      shell.name = `cortex-${h}`;
      shell.raycast = () => {};
      brainGroup.add(shell);
      hemis[h] = { geo, shell, material };
    }
    ready = true;
    if (puzzle) loadPuzzle(puzzle); // a puzzle queued before assets finished loading
    applyVisualMode();
    renderer.render(scene, camera);
    startLoop();
    onReady?.({ tractsJson, tractsBinBuffer, controller });
    return controller;
  } catch (error) {
    onError?.(error);
    dispose();
    throw error;
  }
}
