// Front-page explore and live DES mapping brain: real HCP S1200 cortex plus HCP1065 bundles.
// Page-scroll safe: plain wheel never zooms; Ctrl or Cmd plus wheel does. Educational draft only.
import * as THREE from 'three';
import CameraControls from 'camera-controls';
import {acceleratedRaycast, computeBoundsTree, disposeBoundsTree} from 'three-mesh-bvh';
import {ATLAS_VIEWS} from './atlas_data.js';
import {buildTractSpatialIndex} from './sim/sim_spatial.js';
import {loadCortexGeometries} from './sim/sim_viewport_cortex.js';
import {createSurgicalProbes} from './sim/sim_probes.js';
import {HERO_TRACT_IDS, probeHeroBrain} from './hero_map_probe.js';
import {createHeroCortex, lightHeroStudio, loadInferiorContext, makePulse, buildHeroTractMeshes, styleHeroTracts} from './hero_atlas_layers.js';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;
CameraControls.install({THREE});

const CENTRE = [0, -16, 17];
const ORBIT_RAD_PER_SEC = 0.1;
const ORBIT_RESUME_MS = 5000;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export async function mountHeroAtlas(container, options = {}) {
  if (!container) throw new TypeError('mountHeroAtlas requires a DOM container');
  const {assetBaseUrl = './atlas/', onReady, onInteract, onProbeResult, onError} = options;
  const root = new URL(assetBaseUrl.endsWith('/') ? assetBaseUrl : `${assetBaseUrl}/`, document.baseURI);
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') ?? {matches: false};
  const emit = (event) => { try { onInteract?.(event); } catch (error) { console.error(error); } };

  const scene = new THREE.Scene();
  const renderer = new THREE.WebGLRenderer({antialias: true, alpha: true, powerPreference: 'high-performance'});
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.domElement.setAttribute('aria-label', 'Interactive 3D brain: drag to orbit, click to explore, toggle Map It to stimulate');
  renderer.domElement.tabIndex = 0;
  container.appendChild(renderer.domElement);

  const camera = new THREE.PerspectiveCamera(35, 1, 0.5, 2000);
  camera.up.set(0, 0, 1);
  const controls = new CameraControls(camera, renderer.domElement);
  controls.updateCameraUp();
  controls.minDistance = 120;
  controls.maxDistance = 700;
  controls.smoothTime = reduced.matches ? 0 : 0.2;
  controls.draggingSmoothTime = reduced.matches ? 0 : 0.1;
  controls.mouseButtons.wheel = CameraControls.ACTION.NONE;
  controls.mouseButtons.right = CameraControls.ACTION.TRUCK;
  controls.touches.two = CameraControls.ACTION.TOUCH_DOLLY_TRUCK;

  const shadow = lightHeroStudio(scene, renderer);
  const brain = new THREE.Group();
  const tractGroup = new THREE.Group();
  scene.add(brain, tractGroup);
  const probes = createSurgicalProbes();
  scene.add(probes.group);
  const pulse = makePulse();
  scene.add(pulse.group);

  let cortexLayer;
  let inferiorContext;
  const tractMeshes = new Map();
  let spatialIndex = null;
  let tractsJson = null;
  let tractsBinBuffer = null;
  let mode = 'explore';
  let probeMode = 'bipolar';
  let amplitudeMa = 3.5;
  let peel = 0;
  let peelTarget = 0;
  let highlighted = null;
  let lastProbe = null;
  let ready = false;
  let disposed = false;
  let visible = true;
  let needsRender = true;
  let orbitPausedAt = -Infinity;
  let frames = 0;
  let rafId = 0;
  let lastMs = 0;
  let lastHover = 0;
  let down = null;
  let hoverFrame = 0;
  let framedByUser = false;

  const dir = new THREE.Vector3(...ATLAS_VIEWS.oblique).normalize();
  const centre = new THREE.Vector3(...CENTRE);
  const fitDistance = () => {
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    return Math.max(260 / (2 * t), 230 / (2 * t * Math.max(camera.aspect, 0.3)));
  };
  function frame(animate) {
    const d = fitDistance();
    controls.maxDistance = Math.max(700, d * 2);
    const p = centre.clone().addScaledVector(dir, d);
    controls.setLookAt(p.x, p.y, p.z, centre.x, centre.y, centre.z, Boolean(animate) && !reduced.matches);
    needsRender = true;
  }
  function resize() {
    if (disposed) return;
    const w = Math.max(1, container.clientWidth || 640);
    const h = Math.max(1, container.clientHeight || 480);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    if (!framedByUser) frame(false);
    needsRender = true;
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();

  const visibilityObserver = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => { visible = entries.some((e) => e.isIntersecting); needsRender = true; })
    : null;
  visibilityObserver?.observe(container);

  controls.addEventListener('controlstart', () => {
    orbitPausedAt = performance.now();
    framedByUser = true;
    probes.setVisible(false);
    emit({type: 'orbit-pause'});
  });
  controls.addEventListener('controlend', () => { orbitPausedAt = performance.now(); needsRender = true; });
  controls.addEventListener('update', () => { needsRender = true; });

  function onWheel(event) {
    if (!(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    event.stopPropagation();
    framedByUser = true;
    orbitPausedAt = performance.now();
    controls.dolly(clamp(-event.deltaY * 0.45, -48, 48), !reduced.matches);
    needsRender = true;
  }
  renderer.domElement.addEventListener('wheel', onWheel, {passive: false});

  // ---- peel and tract styling ------------------------------------------------------------------
  function applyPeel() {
    cortexLayer?.setPeel(peel);
    renderer.shadowMap.needsUpdate = true;
    needsRender = true;
  }
  const onReducedMotionChange = () => {
    controls.smoothTime = reduced.matches ? 0 : 0.2;
    controls.draggingSmoothTime = reduced.matches ? 0 : 0.1;
    if (reduced.matches && peel !== peelTarget) {
      peel = peelTarget;
      applyPeel();
    }
    needsRender = true;
  };
  reduced.addEventListener?.('change', onReducedMotionChange);
  function setPeel(value) {
    peelTarget = clamp(Number(value) || 0, 0, 1);
    if (reduced.matches) { peel = peelTarget; applyPeel(); }
    needsRender = true;
    emit({type: 'peel', value: peelTarget});
  }
  function highlightTract(id) {
    highlighted = id && tractMeshes.has(id) ? id : null;
    if (highlighted && peelTarget < 0.55) setPeel(0.6);
    styleHeroTracts(tractMeshes, highlighted);
    needsRender = true;
    emit({type: 'highlight', tractId: highlighted});
  }

  // ---- picking and probing ---------------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  raycaster.firstHitOnly = true;
  const ndc = new THREE.Vector2();
  function pickAt(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    if (!cortexLayer) return null;
    const {width, height} = renderer.domElement;
    const x = clamp(Math.floor((clientX - rect.left) * width / rect.width), 0, width - 1);
    const y = clamp(height - 1 - Math.floor((clientY - rect.top) * height / rect.height), 0, height - 1);
    ndc.set((x + 0.5) * 2 / width - 1, (y + 0.5) * 2 / height - 1);
    raycaster.setFromCamera(ndc, camera);
    raycaster.firstHitOnly = peel === 1;
    const tract = peel > 0 ? raycaster.intersectObjects(tractGroup.children, false)
      .find(hit => cortexLayer.tractPlane.distanceToPoint(hit.point) >= 0) : null;
    raycaster.firstHitOnly = peel === 0 || peel === 1;
    const hits = raycaster.intersectObjects(cortexLayer.shells, false);
    const solid = cortexLayer.visibleHit(hits, tract, peel, renderer, camera, x, y);
    if (tract && (!solid || tract.distance < solid.distance)) {
      if (inferiorContext?.occludes(tract, raycaster)) return null;
      return {kind: 'tract', point: tract.point, normal: raycaster.ray.direction.clone().negate(), tractId: tract.object.userData.tractId};
    }
    // Keep the ghost available to the probe through an empty opening.
    const surface = solid || hits[0];
    if (inferiorContext?.occludes(surface, raycaster)) return null;
    return surface ? {kind: 'cortex', point: surface.point, normal: surface.face.normal, tractId: null} : null;
  }

  function runProbe(point3, preferTractId = null) {
    if (!spatialIndex) return null;
    const result = probeHeroBrain(point3, {mode, amplitudeMa, probeMode, spatialIndex, preferTractId});
    lastProbe = result;
    if (mode === 'explore') highlightTract(result.hit ? result.tractId : null);
    try { onProbeResult?.(result); } catch (error) { console.error(error); }
    return result;
  }
  function firePulse(point, normal, positive) {
    const color = positive ? 0x34d399 : 0xfbbf24;
    pulse.ringMat.color.setHex(color);
    pulse.glowMat.color.setHex(color);
    pulse.group.position.copy(point);
    pulse.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal.clone().normalize());
    pulse.t0 = performance.now();
    pulse.group.visible = true;
    needsRender = true;
  }
  function pointerClick(event) {
    const hit = pickAt(event.clientX, event.clientY);
    if (!hit) { emit({type: 'miss'}); return; }
    const point3 = [hit.point.x, hit.point.y, hit.point.z];
    const result = runProbe(point3, hit.tractId);
    if (mode === 'map' && result) {
      probes.setPose(point3, [hit.normal.x, hit.normal.y, hit.normal.z], camera.position);
      probes.setActive(true, 'STIMULATING');
      setTimeout(() => probes.setActive(false, 'IDLE'), 650);
      firePulse(hit.point, hit.normal, result.positive);
    }
    emit({type: 'click', kind: hit.kind, mode});
  }
  function probeAtWorldPoint(point3) {
    const p = new THREE.Vector3(...point3);
    const result = runProbe(point3, null);
    if (mode === 'map' && result) {
      const n = p.clone().sub(centre).normalize();
      probes.setPose(point3, [n.x, n.y, n.z], camera.position);
      firePulse(p, n, result.positive);
    }
    return result;
  }

  const onPointerDown = (e) => { down = {x: e.clientX, y: e.clientY, t: performance.now()}; orbitPausedAt = performance.now(); };
  const onPointerUp = (e) => {
    if (!down || e.button !== 0) { down = null; return; }
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const quick = performance.now() - down.t < 450;
    down = null;
    if (moved <= 5 && quick) pointerClick(e);
  };
  const onPointerMove = (e) => {
    if (mode !== 'map' || e.buttons || e.pointerType === 'touch') return;
    cancelAnimationFrame(hoverFrame);
    hoverFrame = requestAnimationFrame(() => {
      hoverFrame = 0;
      const hit = pickAt(e.clientX, e.clientY);
      if (hit) probes.setPose([hit.point.x, hit.point.y, hit.point.z], [hit.normal.x, hit.normal.y, hit.normal.z], camera.position);
      else probes.setVisible(false);
      lastHover = performance.now();
      needsRender = true;
    });
  };
  const onPointerLeave = () => { probes.setVisible(false); needsRender = true; };
  const el = renderer.domElement;
  el.addEventListener('pointerdown', onPointerDown);
  el.addEventListener('pointerup', onPointerUp);
  el.addEventListener('pointermove', onPointerMove);
  el.addEventListener('pointerleave', onPointerLeave);

  // ---- controller ------------------------------------------------------------------------------
  function setMode(next) {
    mode = next === 'map' ? 'map' : 'explore';
    probes.setVisible(false);
    if (mode === 'map') probes.setTool(probeMode);
    emit({type: 'mode', mode});
    needsRender = true;
  }
  function setAmplitudeMa(ma) {
    const v = Number(ma);
    if (!Number.isFinite(v)) return;
    amplitudeMa = clamp(v, 0.5, 15);
    probes.setAmplitudeMa(amplitudeMa);
  }
  function setProbeMode(next) {
    probeMode = next === 'monopolar' ? 'monopolar' : 'bipolar';
    probes.setTool(probeMode);
    needsRender = true;
  }
  function resetCamera() { framedByUser = false; orbitPausedAt = performance.now(); frame(true); }
  function getDebugState() {
    return {
      ready, mode, probeMode, amplitudeMa, peel: Math.round(peel * 1000) / 1000, peelTarget,
      highlightedTract: highlighted, tractCount: tractMeshes.size, tractIds: [...tractMeshes.keys()],
      vertexCounts: cortexLayer?.shells.map(m => m.geometry.attributes.position.count) ?? [], spatialIndexReady: Boolean(spatialIndex),
      orbiting: mode === 'explore' && !reduced.matches && performance.now() - orbitPausedAt > ORBIT_RESUME_MS,
      cameraPos: camera.position.toArray().map((n) => Math.round(n * 10) / 10), frames,
      lastProbe: lastProbe && {outcome: lastProbe.outcome, tractId: lastProbe.tractId, deficit: lastProbe.deficit ?? null, mode: lastProbe.mode},
    };
  }

  function tick(now = performance.now()) {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);
    const dt = lastMs ? Math.min((now - lastMs) / 1000, 0.05) : 0.016;
    lastMs = now;
    if (!visible || document.hidden) return;
    let animating = false;
    if (Math.abs(peelTarget - peel) > 0.001) {
      peel += clamp(peelTarget - peel, -dt * 2.2, dt * 2.2);
      applyPeel();
      animating = true;
    } else if (peel !== peelTarget) { peel = peelTarget; applyPeel(); }
    if (mode === 'explore' && !reduced.matches && now - orbitPausedAt > ORBIT_RESUME_MS && ready) {
      controls.rotate(ORBIT_RAD_PER_SEC * dt, 0, false);
      animating = true;
    }
    if (pulse.group.visible) {
      const u = (now - pulse.t0) / 900;
      if (u >= 1) { pulse.group.visible = false; } else {
        pulse.ring.scale.setScalar(3 + u * 12);
        pulse.glow.scale.setScalar(2 + u * 4);
        pulse.ringMat.opacity = (1 - u) * 0.95;
        pulse.glowMat.opacity = (1 - u) * 0.28;
      }
      animating = true;
    }
    probes.update(now / 1000);
    const moved = controls.update(dt);
    if (moved || animating || needsRender) {
      renderer.render(scene, camera);
      frames++;
      needsRender = false;
    }
  }
  const start = () => { if (!rafId && !disposed) { lastMs = 0; rafId = requestAnimationFrame(tick); } };

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(rafId);
    cancelAnimationFrame(hoverFrame);
    rafId = 0;
    resizeObserver.disconnect();
    visibilityObserver?.disconnect();
    reduced.removeEventListener?.('change', onReducedMotionChange);
    el.removeEventListener('wheel', onWheel);
    el.removeEventListener('pointerdown', onPointerDown);
    el.removeEventListener('pointerup', onPointerUp);
    el.removeEventListener('pointermove', onPointerMove);
    el.removeEventListener('pointerleave', onPointerLeave);
    for (const entry of tractMeshes.values()) { entry.mesh.geometry.disposeBoundsTree?.(); entry.mesh.geometry.dispose(); entry.material.dispose(); }
    tractMeshes.clear();
    cortexLayer?.dispose();
    inferiorContext?.dispose();
    shadow.dispose();
    probes.dispose();
    pulse.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    controls.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  }

  const controller = {
    setMode, setPeel, setAmplitudeMa, setProbeMode, highlightTract, resetCamera, probeAtWorldPoint,
    getDebugState, getTractData: () => ({tractsJson, tractsBinBuffer}), dispose,
  };

  try {
    const draco = new URL('../vendor/addons/libs/draco/gltf/', root).href;
    const tractFetch = Promise.all([fetch(new URL('tracts.json', root)), fetch(new URL('tracts.bin', root))]).then(async ([j, b]) => {
      if (!j.ok || !b.ok) throw new Error(`Atlas tracts unavailable (${j.status}/${b.status})`);
      return {json: await j.json(), bin: await b.arrayBuffer()};
    });
    tractFetch.catch(() => {});
    const cortex = await loadCortexGeometries({resolvedAssetRoot: root, resolvedDracoPath: draco});
    cortex.draco.dispose();
    if (disposed) return controller;
    cortexLayer = createHeroCortex(brain, [cortex.leftGeo, cortex.rightGeo]);
    applyPeel();
    // Optional context must never delay Explore or Map, including on a missing asset.
    loadInferiorContext(root).then(context => {
      if (disposed) { context.dispose(); return; }
      inferiorContext = context;
      scene.add(context.scene);
      renderer.shadowMap.needsUpdate = true;
      needsRender = true;
    }).catch(error => console.warn('Hero inferior context unavailable', error.message));
    frame(false);
    ready = true;
    start();
    needsRender = true;

    const {json, bin} = await tractFetch;
    if (disposed) return controller;
    tractsJson = json;
    tractsBinBuffer = bin;
    spatialIndex = buildTractSpatialIndex(json, bin, HERO_TRACT_IDS);
    for (const [id, entry] of buildHeroTractMeshes(json, bin, tractGroup, cortexLayer.tractPlane)) tractMeshes.set(id, entry);
    applyPeel();
    onReady?.({controller, tractsJson, tractsBinBuffer, spatialIndex});
    return controller;
  } catch (error) {
    onError?.(error);
    dispose();
    throw error;
  }
}
