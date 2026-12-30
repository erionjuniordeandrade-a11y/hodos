// Raycasting, surgical tool pointer handling, and deterministic Playwright click hook for the 3D viewport.
import * as THREE from '../vendor/three.module.js';
import { bindViewportKeyboard } from './sim_viewport_keyboard.js';
import { vec3FromAny } from './sim_viewport_cortex.js';

export function createViewportInput({
  container,
  renderer,
  camera,
  controls,
  probes,
  cortexUniforms,
  raycaster,
  getContext,
  callbacks,
}) {
  const {
    onSurfaceHover,
    onSurfaceClick,
    onStimHoldStart,
    onStimHoldEnd,
    onResectStep,
    onOutsideWindowClick,
    onMissSurfaceClick,
  } = callbacks;

  const ndc = new THREE.Vector2();
  let lastHoverHit = null;
  let pointerDownInfo = null;
  let activePointerId = null;
  let stimHoldActive = false;
  let stimHoldStartMs = 0;
  let stimHoldHit = null;
  let resectDragActive = false;
  let resectIntervalId = 0;

  function findNearestSiteInfo(pointVec, activeScenario) {
    const sites = activeScenario?.craniotomy_window?.exposedCorticalSites;
    if (!Array.isArray(sites) || !sites.length) return null;
    let best = null;
    let bestD2 = 64; // within 8 mm
    for (const s of sites) {
      if (!s?.point) continue;
      const dx = pointVec.x - s.point[0];
      const dy = pointVec.y - s.point[1];
      const dz = pointVec.z - s.point[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = s;
      }
    }
    return best;
  }

  function isInsideCorticotomyOpening(worldPoint, debriefReveal) {
    const openR = cortexUniforms.uCavityOpenRadius.value;
    if (openR <= 0.5 || debriefReveal) return false;
    const rel = worldPoint.clone().sub(cortexUniforms.uCavityCenter.value);
    const along = rel.dot(cortexUniforms.uCranioNormal.value);
    if (along <= -5.5) return false;
    const tan = rel.addScaledVector(cortexUniforms.uCranioNormal.value, -along);
    return tan.length() < openR - 0.5;
  }

  function isInsideCraniotomyWindow(worldPoint) {
    const rel = worldPoint.clone().sub(cortexUniforms.uCranioCenter.value);
    const along = rel.dot(cortexUniforms.uCranioNormal.value);
    if (along < -36) return false;
    const tan = rel.addScaledVector(cortexUniforms.uCranioNormal.value, -along);
    return tan.length() <= cortexUniforms.uCranioRadius.value + 4.0;
  }

  function buildHitInfo({ pointVec, normalVec, surface, voxelId = null, screen = null }) {
    const ctx = getContext();
    const site = findNearestSiteInfo(pointVec, ctx.activeScenario);
    const hideSiteHints = Boolean(ctx.gradedMode && !ctx.debriefReveal);
    const fallbackLabel =
      surface === 'tumor'
        ? 'Lesion core'
        : surface === 'subcortical'
          ? 'Resection cavity'
          : 'Exposed cortex';
    // Internal spatial key for engine repeat-site irritability tracking (never displayed to user)
    const gyrusKey =
      site?.gyrus ||
      site?.id ||
      `g_${Math.round(pointVec.x / 8)}_${Math.round(pointVec.y / 8)}_${Math.round(pointVec.z / 8)}`;
    // Strictly human-readable label (never exposes internal bucket IDs or graded site hints)
    const gyrusLabel = hideSiteHints ? fallbackLabel : site?.gyrus || fallbackLabel;
    const siteLabel = hideSiteHints ? null : site?.label ?? null;
    const pt = [
      Math.round(pointVec.x * 10) / 10,
      Math.round(pointVec.y * 10) / 10,
      Math.round(pointVec.z * 10) / 10,
    ];
    return {
      point: pt,
      point3: [...pt],
      normal: [
        Math.round(normalVec.x * 1000) / 1000,
        Math.round(normalVec.y * 1000) / 1000,
        Math.round(normalVec.z * 1000) / 1000,
      ],
      surface,
      voxelId,
      hemisphere: ctx.activeHemisphere,
      gyrusKey,
      gyrusLabel,
      gyrusId: gyrusLabel,
      siteLabel,
      siteId: hideSiteHints ? null : site?.id ?? null,
      inWindow: surface === 'bleeder' || isInsideCraniotomyWindow(pointVec),
      screen,
    };
  }

  function projectWorldPoint(point3) {
    const projected = vec3FromAny(point3).project(camera);
    if (projected.z < -1 || projected.z > 1 || Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    return {
      x: rect.left + (projected.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-projected.y * 0.5 + 0.5) * rect.height,
    };
  }

  function hitTestClientXY(clientX, clientY) {
    const ctx = getContext();
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(ndc, camera);
    const screen = { x: clientX - rect.left, y: clientY - rect.top };

    const focus = ctx.activeTool === 'cautery' && ctx.getBleedFocus();
    if (focus && raycaster.ray.distanceSqToPoint(focus) <= 12.25) {
      return buildHitInfo({ pointVec: focus, normalVec: cortexUniforms.uCranioNormal.value, surface: 'bleeder', screen });
    }

    const candidates = [];
    const { tumorInstancedMesh, cavityInstancedMesh } = ctx.tumorLayer.getMeshes();
    const tumorVoxels = ctx.tumorLayer.getVoxels();
    const resectedSet = ctx.tumorLayer.getResectedSet();
    let aspiratorTarget = null;

    if (ctx.activeTool === 'aspirator' && ctx.activeScenario?.tumor_mesh) {
      const normal = cortexUniforms.uCranioNormal.value;
      const targetRadius = (Number(ctx.activeScenario.tumor_mesh.voxelSizeMm) || 5) * 0.9;
      const targetRadiusSq = targetRadius * targetRadius;
      const ray = raycaster.ray;
      for (const voxel of tumorVoxels) {
        const resected = resectedSet.has(voxel.id);
        const targetCenter = new THREE.Vector3(voxel.x, voxel.y, voxel.z);
        if (resected) targetCenter.addScaledVector(normal, -3.8);
        if (!isInsideCraniotomyWindow(targetCenter)) continue;

        const fromRay = targetCenter.clone().sub(ray.origin);
        const alongRay = fromRay.dot(ray.direction);
        if (alongRay <= 0) continue;
        const perpendicularSq = Math.max(0, fromRay.lengthSq() - alongRay * alongRay);
        if (perpendicularSq > targetRadiusSq) continue;

        const distance = alongRay - Math.sqrt(targetRadiusSq - perpendicularSq);
        if (aspiratorTarget && distance >= aspiratorTarget.distance) continue;
        aspiratorTarget = {
          distance,
          surface: resected ? 'subcortical' : 'tumor',
          pointVec: new THREE.Vector3(voxel.x, voxel.y, voxel.z),
          normalVec: normal.clone(),
          voxelId: voxel.id,
        };
      }
    }

    if (tumorInstancedMesh) {
      const tHits = raycaster.intersectObject(tumorInstancedMesh, false);
      for (const h of tHits) {
        if (h.instanceId == null) continue;
        const voxel = tumorVoxels[h.instanceId];
        if (!voxel || resectedSet.has(voxel.id)) continue;
        const n = h.face ? h.face.normal.clone().normalize() : cortexUniforms.uCranioNormal.value.clone();
        candidates.push({
          distance: h.distance,
          surface: ctx.activeTool === 'monopolar' ? 'subcortical' : 'tumor',
          pointVec: h.point.clone(),
          normalVec: n,
          voxelId: voxel.id,
        });
        break;
      }
    }

    if (cavityInstancedMesh && resectedSet.size > 0) {
      const cHits = raycaster.intersectObject(cavityInstancedMesh, false);
      for (const h of cHits) {
        if (h.instanceId == null) continue;
        const voxel = tumorVoxels[h.instanceId];
        if (!voxel || !resectedSet.has(voxel.id)) continue;
        candidates.push({
          distance: h.distance,
          surface: 'subcortical',
          pointVec: h.point.clone(),
          normalVec: cortexUniforms.uCranioNormal.value.clone(),
          voxelId: voxel.id,
        });
        break;
      }
    }

    const activeShell = ctx.hemis[ctx.activeHemisphere]?.shell;
    if (activeShell && !ctx.debriefReveal) {
      const prevFirstOnly = raycaster.firstHitOnly;
      raycaster.firstHitOnly = false;
      const cortexHits = raycaster.intersectObject(activeShell, false);
      raycaster.firstHitOnly = prevFirstOnly;
      for (const h of cortexHits) {
        if (isInsideCorticotomyOpening(h.point, ctx.debriefReveal)) continue;
        const n = h.face ? h.face.normal.clone().normalize() : cortexUniforms.uCranioNormal.value.clone();
        candidates.push({
          distance: h.distance,
          surface: 'cortical',
          pointVec: h.point.clone(),
          normalVec: n,
          voxelId: null,
        });
        break;
      }
    }

    if (!candidates.length && !aspiratorTarget) return null;
    candidates.sort((a, b) => a.distance - b.distance);
    const best = aspiratorTarget || candidates[0];
    return buildHitInfo({
      pointVec: best.pointVec,
      normalVec: best.normalVec,
      surface: best.surface,
      voxelId: best.voxelId,
      screen,
    });
  }

  function stopResectLoop() {
    resectDragActive = false;
    if (resectIntervalId) {
      clearInterval(resectIntervalId);
      resectIntervalId = 0;
    }
  }

  function releaseCapture() {
    if (activePointerId != null) {
      try {
        if (renderer.domElement.hasPointerCapture?.(activePointerId)) {
          renderer.domElement.releasePointerCapture(activePointerId);
        }
      } catch {}
      activePointerId = null;
    }
  }

  function finishStimHold(cancelled = false) {
    if (!stimHoldActive) return;
    const ctx = getContext();
    stimHoldActive = false;
    probes.setActive(false, ctx.simState);
    const durationSec = Math.max(0.05, (performance.now() - stimHoldStartMs) / 1000);
    const isHold = durationSec >= 0.45;
    const hit = stimHoldHit;
    stimHoldHit = null;
    if (hit) {
      if (onStimHoldEnd) {
        onStimHoldEnd({ ...hit, durationSec, isHold, cancelled: Boolean(cancelled) });
      } else if (!cancelled && !onStimHoldStart && onSurfaceClick) {
        onSurfaceClick({ ...hit, durationSec, isHold, cancelled: false });
      }
    }
  }

  function onPointerMove(e) {
    const ctx = getContext();
    if (ctx.disposed) return;
    if ((stimHoldActive || resectDragActive) && activePointerId != null && e.pointerId != null && activePointerId !== e.pointerId) {
      return;
    }
    const hit = hitTestClientXY(e.clientX, e.clientY);
    lastHoverHit = hit;

    if (hit && hit.inWindow && !ctx.debriefReveal) {
      probes.setPose(hit.point, hit.normal, camera.position);
      renderer.domElement.style.cursor = 'none';
    } else {
      probes.setVisible(false);
      renderer.domElement.style.cursor = ctx.debriefReveal ? 'grab' : 'default';
    }

    if (outsideDown && (e.pointerId == null || outsideDown.pointerId === e.pointerId)) {
      outsideDown.maxMoved = Math.max(outsideDown.maxMoved, Math.hypot(e.clientX - outsideDown.x, e.clientY - outsideDown.y));
    }
    if (missDown && (e.pointerId == null || missDown.pointerId === e.pointerId)) {
      missDown.maxMoved = Math.max(missDown.maxMoved, Math.hypot(e.clientX - missDown.x, e.clientY - missDown.y));
    }
    if (stimHoldActive && (activePointerId == null || e.pointerId == null || activePointerId === e.pointerId) && hit && hit.inWindow) {
      stimHoldHit = hit;
      ctx.overlays.setFeedbackPoint(hit.point);
    }

    onSurfaceHover?.(hit);
  }

  let outsideDown = null;
  let missDown = null;
  function onPointerDown(e) {
    const ctx = getContext();
    if (ctx.disposed || keyboard.isHolding() || e.button !== 0 || e.shiftKey || e.altKey || ctx.debriefReveal) return;
    // Ignore secondary pointers while a stimulation hold or resection drag is owned by another contact.
    if ((stimHoldActive || resectDragActive) && activePointerId != null && e.pointerId != null && activePointerId !== e.pointerId) {
      const secondaryHit = hitTestClientXY(e.clientX, e.clientY);
      if (secondaryHit && secondaryHit.inWindow && (ctx.activeTool === 'bipolar' || ctx.activeTool === 'monopolar')) {
        onStimHoldStart?.(secondaryHit);
      }
      return;
    }
    const hit = hitTestClientXY(e.clientX, e.clientY);
    lastHoverHit = hit;
    // A stationary click (not an orbit drag) outside the craniotomy or off the surface says why nothing happened.
    outsideDown = hit && !hit.inWindow ? { pointerId: e.pointerId ?? null, x: e.clientX, y: e.clientY, maxMoved: 0, hit } : null;
    missDown = !hit ? { pointerId: e.pointerId ?? null, x: e.clientX, y: e.clientY, maxMoved: 0 } : null;
    if (!hit || !hit.inWindow) return;

    controls.enabled = false;
    pointerDownInfo = { x: e.clientX, y: e.clientY, hit };
    activePointerId = e.pointerId ?? null;
    if (activePointerId != null) {
      try {
        renderer.domElement.setPointerCapture?.(activePointerId);
      } catch {}
    }
    probes.setPose(hit.point, hit.normal, camera.position);

    if (ctx.activeTool === 'bipolar' || ctx.activeTool === 'monopolar') {
      stimHoldActive = true;
      stimHoldStartMs = performance.now();
      stimHoldHit = hit;
      probes.setActive(true, 'STIMULATING');
      ctx.overlays.setFeedbackPoint(hit.point);
      onStimHoldStart?.(hit);
    } else if (ctx.activeTool === 'aspirator') {
      resectDragActive = true;
      probes.setActive(true, ctx.simState);
      if (onResectStep) {
        onResectStep(hit);
        resectIntervalId = setInterval(() => {
          if (!resectDragActive || getContext().disposed) return;
          if (lastHoverHit && lastHoverHit.inWindow) onResectStep(lastHoverHit);
        }, 220);
      } else {
        onSurfaceClick?.(hit);
      }
    }
  }

  function onPointerUp(e) {
    const ctx = getContext();
    if (ctx.disposed) return;
    if (outsideDown && (e.pointerId == null || outsideDown.pointerId === e.pointerId)) {
      const moved = Math.max(outsideDown.maxMoved, Math.hypot(e.clientX - outsideDown.x, e.clientY - outsideDown.y));
      if (moved < 5) onOutsideWindowClick?.(outsideDown.hit);
      outsideDown = null;
    }
    if (missDown && (e.pointerId == null || missDown.pointerId === e.pointerId)) {
      const moved = Math.max(missDown.maxMoved, Math.hypot(e.clientX - missDown.x, e.clientY - missDown.y));
      if (moved < 5) onMissSurfaceClick?.();
      missDown = null;
    }

    // Only the owning pointer may release capture or complete an active stimulation/resection.
    if (activePointerId != null && e.pointerId != null && activePointerId !== e.pointerId) return;
    releaseCapture();
    controls.enabled = true;

    if (stimHoldActive) finishStimHold(false);
    if (resectDragActive) {
      stopResectLoop();
      probes.setActive(false, ctx.simState);
    }

    if (pointerDownInfo && (ctx.activeTool === 'tag' || ctx.activeTool === 'cautery')) {
      const dist = Math.hypot(e.clientX - pointerDownInfo.x, e.clientY - pointerDownInfo.y);
      if (dist <= 8) {
        const hit = hitTestClientXY(e.clientX, e.clientY) || pointerDownInfo.hit;
        if (hit) onSurfaceClick?.(hit);
      }
    }
    pointerDownInfo = null;
  }

  function onPointerLeave() {
    probes.setVisible(false);
    renderer.domElement.style.cursor = 'default';
    lastHoverHit = null;
    onSurfaceHover?.(null);
  }

  function onPointerCancel(e) {
    if (outsideDown && (!e?.pointerId || outsideDown.pointerId === e.pointerId)) outsideDown = null;
    if (missDown && (!e?.pointerId || missDown.pointerId === e.pointerId)) missDown = null;
    if (activePointerId != null && e?.pointerId != null && activePointerId !== e.pointerId) return;
    releaseCapture();
    controls.enabled = true;
    finishStimHold(true);
    stopResectLoop();
    probes.setActive(false, getContext().simState);
    pointerDownInfo = null;
  }

  const keyboard = bindViewportKeyboard({
    canvas: renderer.domElement, container, callbacks, getContext, hitTestClientXY,
    pointerBusy: () => activePointerId != null || stimHoldActive || resectDragActive,
  });
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  globalThis.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointerleave', onPointerLeave);
  renderer.domElement.addEventListener('pointercancel', onPointerCancel);
  renderer.domElement.addEventListener('lostpointercapture', onPointerCancel);
  globalThis.addEventListener('blur', onPointerCancel);

  function simulateClickAtWorldPoint(point3, opts = {}) {
    const ctx = getContext();
    const pt = vec3FromAny(point3);
    const normal = cortexUniforms.uCranioNormal.value.clone().normalize();
    const tumorVoxels = ctx.tumorLayer.getVoxels();
    const resectedSet = ctx.tumorLayer.getResectedSet();

    let surface = opts.surface || null;
    let voxelId = null;
    if (!surface) {
      let nearestDist = Infinity;
      let nearestVoxel = null;
      for (const v of tumorVoxels) {
        const d = Math.hypot(v.x - pt.x, v.y - pt.y, v.z - pt.z);
        if (d < nearestDist) {
          nearestDist = d;
          nearestVoxel = v;
        }
      }
      if (nearestVoxel && nearestDist <= 6.5) {
        voxelId = nearestVoxel.id;
        surface =
          resectedSet.has(nearestVoxel.id) || ctx.activeTool === 'monopolar'
            ? 'subcortical'
            : 'tumor';
      } else {
        surface = ctx.activeTool === 'monopolar' ? 'subcortical' : 'cortical';
      }
    }

    const projected = pt.clone().project(camera);
    const w = container.clientWidth || renderer.domElement.clientWidth || 1;
    const h = container.clientHeight || renderer.domElement.clientHeight || 1;
    const screen = {
      x: Math.round((projected.x * 0.5 + 0.5) * w),
      y: Math.round((-projected.y * 0.5 + 0.5) * h),
    };

    const hitInfo = buildHitInfo({ pointVec: pt, normalVec: normal, surface, voxelId, screen });
    hitInfo.inWindow = true;

    if (!ctx.debriefReveal) probes.setPose(hitInfo.point, hitInfo.normal, camera.position);
    ctx.overlays.setFeedbackPoint(pt);
    onSurfaceHover?.(hitInfo);

    const durationSec = Number(opts.durationSec ?? 2.0);
    const isHold = Boolean(opts.isHold);
    if (ctx.activeTool === 'bipolar' || ctx.activeTool === 'monopolar') {
      if (onStimHoldStart || onStimHoldEnd) {
        onStimHoldStart?.(hitInfo);
        onStimHoldEnd?.({ ...hitInfo, durationSec, isHold, cancelled: false });
      } else {
        onSurfaceClick?.({ ...hitInfo, durationSec, isHold, cancelled: false });
      }
    } else if (ctx.activeTool === 'aspirator') {
      if (onResectStep) onResectStep(hitInfo);
      else onSurfaceClick?.(hitInfo);
    } else {
      onSurfaceClick?.(hitInfo);
    }

    ctx.renderNow();
    return hitInfo;
  }

  function dispose() {
    releaseCapture();
    stopResectLoop();
    keyboard.dispose();
    renderer.domElement.removeEventListener('pointermove', onPointerMove);
    renderer.domElement.removeEventListener('pointerdown', onPointerDown);
    globalThis.removeEventListener('pointerup', onPointerUp);
    renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
    renderer.domElement.removeEventListener('pointercancel', onPointerCancel);
    renderer.domElement.removeEventListener('lostpointercapture', onPointerCancel);
    globalThis.removeEventListener('blur', onPointerCancel);
  }

  return {
    hitTestClientXY,
    simulateClickAtWorldPoint,
    projectWorldPoint,
    getLastHitInfo: () => lastHoverHit,
    isStimHoldActive: () => stimHoldActive,
    dispose,
  };
}
