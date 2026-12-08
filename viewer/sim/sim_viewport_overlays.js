// Sterile numbered surgical tags (3D + projected HTML pins), 3D replay beacon, and stim/AD/irrigation VFX.
import * as THREE from '../vendor/three.module.js';
import { vec3FromAny } from './sim_viewport_cortex.js';

export const SIM_STATE_TO_MODE = Object.freeze({
  IDLE: 0,
  STIMULATING: 1,
  RESPONSE_WINDOW: 1,
  AFTERDISCHARGE: 2,
  SEIZURE: 3,
  RECOVERY: 4,
});

function createFeedbackOverlay() {
  const group = new THREE.Group();
  group.name = 'sim-feedback-overlay';
  group.visible = false;

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38e8ff,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
  const ring1 = new THREE.Mesh(new THREE.RingGeometry(0.82, 1.0, 48), ringMat);
  ring1.renderOrder = 9;

  const ring2Mat = new THREE.MeshBasicMaterial({
    color: 0x38e8ff,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
  const ring2 = new THREE.Mesh(new THREE.RingGeometry(0.84, 1.0, 48), ring2Mat);
  ring2.renderOrder = 9;

  const glowMat = new THREE.MeshBasicMaterial({
    color: 0x38e8ff,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    toneMapped: false,
  });
  const glowSphere = new THREE.Mesh(new THREE.SphereGeometry(1.0, 24, 16), glowMat);
  glowSphere.renderOrder = 8;

  group.add(ring1, ring2, glowSphere);
  return { group, ring1, ring2, glowSphere, ringMat, ring2Mat, glowMat };
}

function createReplayMarker() {
  const group = new THREE.Group();
  group.name = 'debrief-replay-marker';
  group.visible = false;

  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x38e8ff,
    emissive: 0x38e8ff,
    emissiveIntensity: 0.72,
    roughness: 0.25,
    metalness: 0.1,
  });
  const coreSphere = new THREE.Mesh(new THREE.SphereGeometry(3.1, 24, 18), coreMat);
  coreSphere.renderOrder = 10;

  const haloMat = new THREE.MeshBasicMaterial({
    color: 0x38e8ff,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    toneMapped: false,
  });
  const haloSphere = new THREE.Mesh(new THREE.SphereGeometry(5.2, 24, 16), haloMat);
  haloSphere.renderOrder = 9;

  const stemMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: 0x38e8ff,
    emissiveIntensity: 0.4,
    roughness: 0.3,
    metalness: 0.4,
  });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.24, 18, 12), stemMat);
  stem.rotation.x = Math.PI * 0.5;
  stem.position.set(0, 0, 9.0);
  stem.renderOrder = 10;

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.55, 16, 12), coreMat);
  beacon.position.set(0, 0, 18.2);
  beacon.renderOrder = 10;

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38e8ff,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
  const baseRing = new THREE.Mesh(new THREE.RingGeometry(3.8, 4.9, 40), ringMat);
  baseRing.position.z = 0.4;
  baseRing.renderOrder = 10;

  group.add(coreSphere, haloSphere, stem, beacon, baseRing);
  return { group, coreSphere, haloSphere, stem, beacon, baseRing, coreMat, haloMat, stemMat, ringMat };
}

function replayColorForFrame(frame) {
  if (!frame) return 0x38e8ff;
  if (frame.isSeizure || frame.simState === 'SEIZURE') return 0xff2e3b;
  if (frame.isAd || frame.simState === 'AFTERDISCHARGE') return 0xffb300;
  if (frame.isFalseNegative) return 0xa855f7;
  if (
    frame.actionType === 'PLACE_TAG' ||
    frame.isPositive ||
    frame.positive ||
    frame.deficitTriggered
  ) {
    return 0xffd166;
  }
  return 0x38e8ff;
}

function createSterileTagMesh(numberText) {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, size - 6, size - 6);
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 54px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(numberText), size / 2, size / 2 + 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const topMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65, metalness: 0.0 });
  const sideMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.8 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(4.4, 4.4, 0.35), [
    sideMat,
    sideMat,
    sideMat,
    sideMat,
    topMat,
    topMat,
  ]);
  mesh.renderOrder = 7;
  mesh.userData.texture = tex;
  return mesh;
}

export function createViewportOverlays({
  container,
  scene,
  camera,
  renderer,
  cortexUniforms,
  tumorGroup,
  probes,
  onTagClick,
}) {
  const tagMeshGroup = new THREE.Group();
  tagMeshGroup.name = 'sterile-tags-3d-group';
  scene.add(tagMeshGroup);

  const feedbackOverlay = createFeedbackOverlay();
  scene.add(feedbackOverlay.group);

  const replayMarker = createReplayMarker();
  scene.add(replayMarker.group);

  // HTML overlay for crisp sterile tag badges (CSSOM only — CSP style-src 'self' compliant)
  const tagLayer = document.createElement('div');
  tagLayer.className = 'sim-tag-layer';
  tagLayer.setAttribute('role', 'list');
  tagLayer.setAttribute('aria-label', 'Sterile surgical mapping tags');
  tagLayer.style.position = 'absolute';
  tagLayer.style.inset = '0';
  tagLayer.style.pointerEvents = 'none';
  tagLayer.style.overflow = 'hidden';
  tagLayer.style.zIndex = '4';
  container.appendChild(tagLayer);

  let tagRecords = [];
  let hideConfirmedVisuals = true;
  let irrigationTimer = 0;
  const activeFeedbackPoint = new THREE.Vector3();
  const tmpProj = new THREE.Vector3();

  function clearTagVisuals() {
    for (const rec of tagRecords) {
      rec.el.remove();
      if (rec.mesh3d) {
        tagMeshGroup.remove(rec.mesh3d);
        rec.mesh3d.userData.texture?.dispose();
        rec.mesh3d.geometry.dispose();
        if (Array.isArray(rec.mesh3d.material)) {
          for (const m of rec.mesh3d.material) m.dispose();
        } else {
          rec.mesh3d.material?.dispose();
        }
      }
    }
    tagRecords = [];
  }

  function updateTagProjections() {
    if (!tagRecords.length) return;
    const w = container.clientWidth || renderer.domElement.clientWidth || 1;
    const h = container.clientHeight || renderer.domElement.clientHeight || 1;
    for (const rec of tagRecords) {
      tmpProj.copy(rec.pointVec).project(camera);
      if (tmpProj.z < -1 || tmpProj.z > 1) {
        rec.el.style.visibility = 'hidden';
        continue;
      }
      const x = (tmpProj.x * 0.5 + 0.5) * w;
      const y = (-tmpProj.y * 0.5 + 0.5) * h;
      rec.el.style.visibility = 'visible';
      rec.el.style.transform = `translate3d(${(x - 10).toFixed(1)}px, ${(y - 26).toFixed(1)}px, 0)`;
    }
  }

  function applyTagBorderStyles() {
    for (const rec of tagRecords) {
      const showConfirmed = !hideConfirmedVisuals && Boolean(rec.tag?.confirmed);
      rec.el.dataset.confirmed = hideConfirmedVisuals ? 'hidden' : String(Boolean(rec.tag?.confirmed));
      rec.el.style.border = showConfirmed
        ? '1px solid rgba(56, 232, 255, 0.85)'
        : '1px solid rgba(226, 232, 240, 0.65)';
    }
  }

  function setHideConfirmedVisuals(hide) {
    hideConfirmedVisuals = Boolean(hide);
    applyTagBorderStyles();
  }

  function syncTags(tagsArray) {
    clearTagVisuals();
    const list = Array.isArray(tagsArray) ? tagsArray : [];
    const zAxis = new THREE.Vector3(0, 0, 1);
    const normal = cortexUniforms.uCranioNormal.value.clone().normalize();

    list.forEach((rawTag, idx) => {
      if (!rawTag) return;
      const pointVec = vec3FromAny(rawTag.point3 ?? rawTag.point ?? rawTag);
      const numberLabel = rawTag.number ?? idx + 1;
      const labelText = rawTag.label || rawTag.text || `Site ${numberLabel}`;
      const confirmed = Boolean(rawTag.confirmed);
      const showConfirmed = !hideConfirmedVisuals && confirmed;

      const mesh3d = createSterileTagMesh(numberLabel);
      mesh3d.position.copy(pointVec).addScaledVector(normal, 0.55);
      mesh3d.quaternion.setFromUnitVectors(zAxis, normal);
      tagMeshGroup.add(mesh3d);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sim-tag-pin';
      btn.setAttribute('role', 'listitem');
      btn.dataset.tagId = String(rawTag.id ?? idx);
      btn.dataset.confirmed = hideConfirmedVisuals ? 'hidden' : String(confirmed);
      Object.assign(btn.style, {
        position: 'absolute',
        left: '0',
        top: '0',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        padding: '2px 7px 2px 2px',
        borderRadius: '4px',
        border: showConfirmed
          ? '1px solid rgba(56, 232, 255, 0.85)'
          : '1px solid rgba(226, 232, 240, 0.65)',
        background: 'rgba(11, 17, 24, 0.88)',
        color: '#f8fafc',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '11px',
        fontWeight: '600',
        lineHeight: '1.2',
        whiteSpace: 'nowrap',
        cursor: 'pointer',
        pointerEvents: 'auto',
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.45)',
        willChange: 'transform',
      });

      const square = document.createElement('span');
      square.className = 'sim-tag-badge';
      square.textContent = String(numberLabel);
      Object.assign(square.style, {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '18px',
        height: '18px',
        borderRadius: '2px',
        background: '#f8fafc',
        color: '#0f172a',
        fontWeight: '800',
        fontSize: '11px',
        border: '1px solid #94a3b8',
      });

      const textSpan = document.createElement('span');
      textSpan.className = 'sim-tag-label';
      textSpan.textContent = labelText;

      btn.append(square, textSpan);
      btn.addEventListener('pointerdown', (ev) => ev.stopPropagation());
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onTagClick?.(rawTag, ev);
      });

      tagLayer.appendChild(btn);
      tagRecords.push({ tag: rawTag, pointVec, el: btn, mesh3d });
    });

    probes.setNextTagNumber(list.length + 1);
    updateTagProjections();
  }

  function setStimVisualState(nextSimState, activePoint3, { debriefReveal, stimHoldActive }) {
    const mode = SIM_STATE_TO_MODE[nextSimState] ?? 0;
    cortexUniforms.uFeedbackMode.value = mode;

    if (activePoint3) {
      activeFeedbackPoint.copy(vec3FromAny(activePoint3));
      cortexUniforms.uFeedbackPoint.value.copy(activeFeedbackPoint);
    }

    const showOverlay = mode === 1 || mode === 2 || mode === 3;
    feedbackOverlay.group.visible = showOverlay && !debriefReveal;
    if (showOverlay) {
      feedbackOverlay.group.position.copy(activeFeedbackPoint);
      feedbackOverlay.group.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 0, 1),
        cortexUniforms.uCranioNormal.value.clone().normalize()
      );
      if (mode === 1) {
        feedbackOverlay.ringMat.color.setHex(0x38e8ff);
        feedbackOverlay.ring2Mat.color.setHex(0x7dd3fc);
        feedbackOverlay.glowMat.color.setHex(0x38e8ff);
      } else if (mode === 2) {
        feedbackOverlay.ringMat.color.setHex(0xffb300);
        feedbackOverlay.ring2Mat.color.setHex(0xffd54f);
        feedbackOverlay.glowMat.color.setHex(0xffa000);
      } else if (mode === 3) {
        feedbackOverlay.ringMat.color.setHex(0xff2e3b);
        feedbackOverlay.ring2Mat.color.setHex(0xff6b78);
        feedbackOverlay.glowMat.color.setHex(0xff1744);
      }
    }
    probes.setActive(stimHoldActive || nextSimState === 'STIMULATING', nextSimState);
  }

  function setFeedbackPoint(pt) {
    activeFeedbackPoint.copy(vec3FromAny(pt));
    cortexUniforms.uFeedbackPoint.value.copy(activeFeedbackPoint);
  }

  function triggerIrrigationEffect(point3 = null) {
    irrigationTimer = 2.2;
    cortexUniforms.uIrrigationMix.value = 1.0;
    const pt = point3 ? vec3FromAny(point3) : cortexUniforms.uCranioCenter.value.clone();
    cortexUniforms.uIrrigationPoint.value.copy(pt);
  }

  function setReplayMarker(frame) {
    const ptRaw = frame?.point3 ?? frame?.point ?? null;
    if (!frame || !ptRaw || (Array.isArray(ptRaw) ? ptRaw.length < 3 : !('x' in ptRaw))) {
      replayMarker.group.visible = false;
      return;
    }
    const pt = vec3FromAny(ptRaw);
    const colorHex = replayColorForFrame(frame);
    replayMarker.coreMat.color.setHex(colorHex);
    replayMarker.coreMat.emissive.setHex(colorHex);
    replayMarker.haloMat.color.setHex(colorHex);
    replayMarker.stemMat.emissive.setHex(colorHex);
    replayMarker.ringMat.color.setHex(colorHex);

    const normal = cortexUniforms.uCranioNormal.value.clone().normalize();
    replayMarker.group.position.copy(pt);
    replayMarker.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    replayMarker.group.visible = true;
  }

  function updateAnimations(dt, elapsedSec, { ready, debriefReveal, reducedMotion, activeTool, amplitudeMa, spreadMm }) {
    cortexUniforms.uTime.value = elapsedSec;

    // 1.1 Hz cardiac pulsation (~0.16 mm systolic/dicrotic wave along craniotomy normal)
    if (!debriefReveal && !reducedMotion && ready) {
      const phase = elapsedSec * Math.PI * 2 * 1.1;
      const systole = Math.pow(0.5 + 0.5 * Math.sin(phase), 2.2);
      const dicrotic = 0.22 * Math.pow(0.5 + 0.5 * Math.sin(phase - 1.15), 4.0);
      const pulseMm = Math.min(1.0, systole + dicrotic) * 0.16;
      cortexUniforms.uPulseOffset.value = pulseMm;
      const n = cortexUniforms.uCranioNormal.value;
      tumorGroup.position.set(n.x * pulseMm, n.y * pulseMm, n.z * pulseMm);
      tagMeshGroup.position.set(n.x * pulseMm, n.y * pulseMm, n.z * pulseMm);
    } else if (cortexUniforms.uPulseOffset.value !== 0) {
      cortexUniforms.uPulseOffset.value = 0;
      tumorGroup.position.set(0, 0, 0);
      tagMeshGroup.position.set(0, 0, 0);
    }

    if (replayMarker.group.visible) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * 5.2);
      replayMarker.haloSphere.scale.setScalar(0.92 + pulse * 0.24);
      replayMarker.haloMat.opacity = 0.18 + pulse * 0.16;
      replayMarker.baseRing.scale.setScalar(0.95 + pulse * 0.15);
    }

    if (irrigationTimer > 0) {
      irrigationTimer = Math.max(0, irrigationTimer - dt);
      cortexUniforms.uIrrigationMix.value = irrigationTimer / 2.2;
    } else if (cortexUniforms.uIrrigationMix.value > 0) {
      cortexUniforms.uIrrigationMix.value = 0;
    }

    if (feedbackOverlay.group.visible) {
      const mode = cortexUniforms.uFeedbackMode.value;
      if (mode === 1) {
        const w1 = (elapsedSec * 1.6) % 1;
        const w2 = (elapsedSec * 1.6 + 0.5) % 1;
        feedbackOverlay.ring1.scale.setScalar(2.0 + w1 * 7.5);
        feedbackOverlay.ringMat.opacity = (1 - w1) * 0.85;
        feedbackOverlay.ring2.scale.setScalar(2.0 + w2 * 7.5);
        feedbackOverlay.ring2Mat.opacity = (1 - w2) * 0.55;
        feedbackOverlay.glowSphere.scale.setScalar(
          activeTool === 'monopolar' ? amplitudeMa : spreadMm
        );
        feedbackOverlay.glowMat.opacity = 0.14 + 0.08 * Math.sin(elapsedSec * 14);
      } else if (mode === 2) {
        const w1 = (elapsedSec * 2.4) % 1;
        feedbackOverlay.ring1.scale.setScalar(3.0 + w1 * 18.0);
        feedbackOverlay.ringMat.opacity = (1 - w1) * 0.9;
        feedbackOverlay.ring2.scale.setScalar(4.5 + ((w1 + 0.45) % 1) * 14.0);
        feedbackOverlay.ring2Mat.opacity = (1 - ((w1 + 0.45) % 1)) * 0.65;
        feedbackOverlay.glowSphere.scale.setScalar(7.5 + Math.sin(elapsedSec * 18) * 1.5);
        feedbackOverlay.glowMat.opacity = 0.18 + 0.12 * Math.sin(elapsedSec * 18);
      } else if (mode === 3) {
        const w1 = (elapsedSec * 3.8) % 1;
        feedbackOverlay.ring1.scale.setScalar(4.0 + w1 * 28.0);
        feedbackOverlay.ringMat.opacity = (1 - w1) * 0.95;
        feedbackOverlay.ring2.scale.setScalar(4.0 + ((w1 + 0.5) % 1) * 28.0);
        feedbackOverlay.ring2Mat.opacity = (1 - ((w1 + 0.5) % 1)) * 0.8;
        feedbackOverlay.glowSphere.scale.setScalar(11.0 + Math.sin(elapsedSec * 28) * 2.5);
        feedbackOverlay.glowMat.opacity = 0.22 + 0.14 * Math.sin(elapsedSec * 28);
      }
    }
  }

  function resetForScenario() {
    cortexUniforms.uFeedbackMode.value = 0;
    cortexUniforms.uPulseOffset.value = 0;
    cortexUniforms.uIrrigationMix.value = 0;
    irrigationTimer = 0;
    feedbackOverlay.group.visible = false;
    replayMarker.group.visible = false;
    tumorGroup.position.set(0, 0, 0);
    tagMeshGroup.position.set(0, 0, 0);
    syncTags([]);
  }

  function dispose() {
    clearTagVisuals();
    for (const grp of [feedbackOverlay.group, replayMarker.group]) {
      grp.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
    }
    tagLayer.remove();
  }

  return {
    syncTags,
    setHideConfirmedVisuals,
    updateTagProjections,
    setStimVisualState,
    setFeedbackPoint,
    triggerIrrigationEffect,
    setReplayMarker,
    hideFeedback: () => {
      feedbackOverlay.group.visible = false;
    },
    hideReplayMarker: () => {
      replayMarker.group.visible = false;
    },
    updateAnimations,
    resetForScenario,
    getTagCount: () => tagRecords.length,
    getTagsSnapshot: () => tagRecords.map((r) => r.tag),
    dispose,
  };
}
