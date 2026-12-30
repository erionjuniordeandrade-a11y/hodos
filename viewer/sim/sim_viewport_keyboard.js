import * as THREE from '../vendor/three.module.js';

export function bindViewportKeyboard({ canvas, container, callbacks, getContext, hitTestClientXY, pointerBusy }) {
  const {
    onSurfaceHover, onSurfaceClick, onStimHoldStart, onStimHoldEnd, onResectStep,
    onOutsideWindowClick, onMissSurfaceClick,
  } = callbacks;
  // Keyboard and pointer users share the same visible surfaces and window
  // boundaries. Never jump to a hidden tract or a known positive site.
  const cursor = document.createElement('span');
  cursor.className = 'sim-aim';
  cursor.setAttribute('aria-hidden', 'true');
  cursor.hidden = true;
  container.appendChild(cursor);
  let aimX = 0.5;
  let aimY = 0.5;
  let heldKeyHit = null;
  let heldKeyStart = 0;
  const moves = new Map([['ArrowLeft', [-1, 0]], ['ArrowRight', [1, 0]],
    ['ArrowUp', [0, -1]], ['ArrowDown', [0, 1]]]);

  function keyboardTarget() {
    const rect = canvas.getBoundingClientRect();
    const hit = hitTestClientXY(rect.left + aimX * rect.width, rect.top + aimY * rect.height);
    cursor.style.left = `${100 * aimX}%`;
    cursor.style.top = `${100 * aimY}%`;
    cursor.dataset.inside = String(Boolean(hit?.inWindow));
    cursor.hidden = false;
    onSurfaceHover?.(hit);
    return hit;
  }

  function onKeyDown(e) {
    const ctx = getContext();
    if (e.metaKey || e.altKey || e.ctrlKey || ctx.disposed || !ctx.activeScenario || ctx.debriefReveal
      || pointerBusy() || heldKeyHit) return;
    const move = moves.get(e.key);
    if (move) {
      e.preventDefault();
      const step = e.shiftKey ? 2 : 12;
      aimX = THREE.MathUtils.clamp(aimX + move[0] * step / canvas.clientWidth, 0.01, 0.99);
      aimY = THREE.MathUtils.clamp(aimY + move[1] * step / canvas.clientHeight, 0.01, 0.99);
      keyboardTarget();
      return;
    }
    if (e.key !== 'Enter' || e.repeat) return;
    e.preventDefault();
    const hit = keyboardTarget();
    if (!hit) return onMissSurfaceClick?.();
    if (!hit.inWindow) return onOutsideWindowClick?.(hit);
    if (ctx.activeTool === 'bipolar' || ctx.activeTool === 'monopolar') {
      heldKeyStart = performance.now();
      heldKeyHit = hit;
      ctx.overlays.setFeedbackPoint(hit.point);
      onStimHoldStart?.(hit);
    } else if (ctx.activeTool === 'aspirator') onResectStep?.(hit);
    else onSurfaceClick?.(hit);
  }

  function releaseKey(e) {
    if (!heldKeyHit || (e.type === 'keyup' && e.key !== 'Enter')) return;
    const hit = heldKeyHit;
    heldKeyHit = null;
    onStimHoldEnd?.({ ...hit, durationSec: Math.max(0.05, (performance.now() - heldKeyStart) / 1000) });
  }

  function hideAim() { cursor.hidden = true; }
  function onFocus() {
    if (canvas.matches(':focus-visible') && getContext().activeScenario) keyboardTarget();
  }
  canvas.addEventListener('focus', onFocus);
  canvas.addEventListener('keydown', onKeyDown);
  canvas.addEventListener('keyup', releaseKey);
  canvas.addEventListener('blur', releaseKey);
  canvas.addEventListener('blur', hideAim);
  canvas.addEventListener('pointerdown', hideAim);
  globalThis.addEventListener('blur', releaseKey);

  function dispose() {
    canvas.removeEventListener('focus', onFocus);
    canvas.removeEventListener('keydown', onKeyDown);
    canvas.removeEventListener('keyup', releaseKey);
    canvas.removeEventListener('blur', releaseKey);
    canvas.removeEventListener('blur', hideAim);
    canvas.removeEventListener('pointerdown', hideAim);
    globalThis.removeEventListener('blur', releaseKey);
    cursor.remove();
  }

  return { isHolding: () => Boolean(heldKeyHit), dispose };
}
