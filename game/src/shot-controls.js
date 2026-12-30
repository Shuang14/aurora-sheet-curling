// Keyboard and mouse delivery controls: aim angle, curl handle, hold-release weight meter, sweeping input, and UI button clicks.

import { SHEET, PHYSICS, VIEW_WIDTH, VIEW_HEIGHT } from './constants.js';
import { screenToWorld } from './sheet-render.js';
import { hitTestHud } from './hud-scoreboard.js';

export function createShotControls() {
  return {
    aimAngle: -0.042,
    power: 0.45, // Default preview sits right at Draw / Button weight!
    curl: 0.68, // Default clockwise In-Turn so curved path is immediately clear.
    chargeDir: 1,
    pointerDown: false,
    spaceDown: false,
    sweepHeld: false,
    mouseCanvasX: VIEW_WIDTH * 0.72,
    mouseCanvasY: VIEW_HEIGHT * 0.5,
    keys: Object.create(null),
  };
}

export function clientToCanvas(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
  return {
    x: ((clientX - rect.left) / rect.width) * VIEW_WIDTH,
    y: ((clientY - rect.top) / rect.height) * VIEW_HEIGHT,
  };
}

export function bindShotControls({ canvas, controls, renderer, hud, getState, callbacks }) {
  function updateAimFromPointer(sx, sy) {
    controls.mouseCanvasX = sx;
    controls.mouseCanvasY = sy;

    const state = getState();
    const hit = hitTestHud(hud, sx, sy);
    hud.hoveredId = hit ? hit.id : null;
    canvas.style.cursor = hit ? 'pointer' : state.phase === 'aiming' || state.phase === 'charging' ? 'crosshair' : 'default';

    if ((state.phase === 'aiming' || state.phase === 'charging') && state.match.currentTurn === 'player' && !state.paused && !state.showHelp) {
      // Only steer aim when pointer is inside the rink viewport (not over top HUD or bottom control bar).
      if (sy > 74 && sy < VIEW_HEIGHT - 66) {
        const world = screenToWorld(renderer, sx, sy);
        const dx = Math.max(120, world.x - SHEET.hackX);
        const dy = world.y;
        const rawAngle = Math.atan2(dy, dx);
        controls.aimAngle = Math.max(-PHYSICS.maxAimAngle, Math.min(PHYSICS.maxAimAngle, rawAngle));
      }
    }
  }

  function onPointerMove(ev) {
    const pt = clientToCanvas(canvas, ev.clientX, ev.clientY);
    updateAimFromPointer(pt.x, pt.y);
  }

  function onPointerDown(ev) {
    if (ev.button !== 0) return;
    callbacks.onUserGesture();
    const pt = clientToCanvas(canvas, ev.clientX, ev.clientY);
    updateAimFromPointer(pt.x, pt.y);

    const hit = hitTestHud(hud, pt.x, pt.y);
    if (hit) {
      if (hit.id === 'bar_weight') {
        const ratio = Math.max(0.05, Math.min(1, (pt.x - hit.x) / hit.w));
        controls.power = ratio;
        callbacks.onUiClick(580);
        return;
      }
      callbacks.onHudButton(hit);
      return;
    }

    const state = getState();
    if (state.paused || state.showHelp) return;

    controls.pointerDown = true;

    if (state.phase === 'aiming' && state.match.currentTurn === 'player') {
      controls.power = 0.08;
      controls.chargeDir = 1;
      callbacks.onStartCharge();
    } else if (state.phase === 'sliding' && state.activeStone?.team === 'player') {
      controls.sweepHeld = true;
    }
  }

  function onPointerUp(ev) {
    if (ev.button !== 0) return;
    const state = getState();
    const wasDown = controls.pointerDown;
    controls.pointerDown = false;
    controls.sweepHeld = controls.spaceDown;

    if (wasDown && state.phase === 'charging' && state.match.currentTurn === 'player' && !state.paused && !state.showHelp) {
      callbacks.onReleaseShot();
    }
  }

  function onWheel(ev) {
    const state = getState();
    if ((state.phase === 'aiming' || state.phase === 'charging') && state.match.currentTurn === 'player' && !state.paused && !state.showHelp) {
      ev.preventDefault();
      const step = ev.deltaY > 0 ? 0.1 : -0.1;
      controls.curl = Math.max(-1, Math.min(1, controls.curl + step));
    }
  }

  function onKeyDown(ev) {
    callbacks.onUserGesture();
    const code = ev.code;
    controls.keys[code] = true;
    const state = getState();

    if (code === 'KeyH') {
      callbacks.onToggleHelp();
      return;
    }
    if (code === 'KeyP' || code === 'Escape') {
      if (state.showHelp) callbacks.onToggleHelp();
      else if (state.phase !== 'title') callbacks.onTogglePause();
      return;
    }
    if (code === 'KeyM') {
      callbacks.onToggleMute();
      return;
    }
    if (code === 'KeyZ') {
      callbacks.onCycleCamera();
      return;
    }
    if (code === 'KeyF') {
      callbacks.onToggleFastForward();
      return;
    }

    if (state.paused || state.showHelp) return;

    if (state.phase === 'title' && (code === 'Enter' || code === 'Space')) {
      ev.preventDefault();
      callbacks.onStartMatch();
      return;
    }

    if (state.phase === 'end_scoring' && (code === 'Enter' || code === 'Space')) {
      ev.preventDefault();
      callbacks.onNextEnd();
      return;
    }

    if (state.phase === 'match_over' && (code === 'Enter' || code === 'KeyR')) {
      ev.preventDefault();
      callbacks.onRestartMatch();
      return;
    }

    // Curl quick flip & weight presets during aiming.
    if (state.phase === 'aiming' && state.match.currentTurn === 'player') {
      if (code === 'Tab' || code === 'KeyC') {
        ev.preventDefault();
        controls.curl = Math.abs(controls.curl) < 0.15 ? 0.65 : -controls.curl;
        callbacks.onUiClick(680);
      } else if (code === 'Digit1') {
        controls.power = 0.25;
        callbacks.onUiClick(520);
      } else if (code === 'Digit2') {
        controls.power = 0.45;
        callbacks.onUiClick(580);
      } else if (code === 'Digit3') {
        controls.power = 0.54;
        callbacks.onUiClick(620);
      } else if (code === 'Digit4') {
        controls.power = 0.72;
        callbacks.onUiClick(680);
      } else if (code === 'Digit5') {
        controls.power = 0.89;
        callbacks.onUiClick(740);
      }
    }

    if (code === 'Space' && !ev.repeat) {
      ev.preventDefault();
      controls.spaceDown = true;
      if (state.phase === 'aiming' && state.match.currentTurn === 'player') {
        controls.power = 0.08;
        controls.chargeDir = 1;
        callbacks.onStartCharge();
      } else if (state.phase === 'sliding' && state.activeStone?.team === 'player') {
        controls.sweepHeld = true;
      }
    }
  }

  function onKeyUp(ev) {
    const code = ev.code;
    controls.keys[code] = false;
    const state = getState();

    if (code === 'Space') {
      const wasDown = controls.spaceDown;
      controls.spaceDown = false;
      controls.sweepHeld = controls.pointerDown;
      if (wasDown && state.phase === 'charging' && state.match.currentTurn === 'player' && !state.paused && !state.showHelp) {
        callbacks.onReleaseShot();
      }
    }
  }

  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  return () => {
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('wheel', onWheel);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
  };
}

export function stepControls(controls, dt, state) {
  if (state.paused || state.showHelp) return;

  if ((state.phase === 'aiming' || state.phase === 'charging') && state.match.currentTurn === 'player') {
    // Smooth keyboard aim adjustments (W/S or Up/Down).
    const aimSpeed = 0.24;
    if (controls.keys.ArrowUp || controls.keys.KeyW) {
      controls.aimAngle = Math.max(-PHYSICS.maxAimAngle, controls.aimAngle - aimSpeed * dt);
    }
    if (controls.keys.ArrowDown || controls.keys.KeyS) {
      controls.aimAngle = Math.min(PHYSICS.maxAimAngle, controls.aimAngle + aimSpeed * dt);
    }

    // Smooth keyboard curl adjustments (Q/E or A/D or Left/Right).
    const curlSpeed = 1.15;
    if (controls.keys.KeyQ || controls.keys.KeyA || controls.keys.ArrowLeft) {
      controls.curl = Math.max(-1, controls.curl - curlSpeed * dt);
    }
    if (controls.keys.KeyE || controls.keys.KeyD || controls.keys.ArrowRight) {
      controls.curl = Math.min(1, controls.curl + curlSpeed * dt);
    }
  }

  // Smooth power oscillation while holding Left Mouse or Space to charge weight.
  if (state.phase === 'charging' && state.match.currentTurn === 'player') {
    const rate = 0.68;
    controls.power += controls.chargeDir * rate * dt;
    if (controls.power >= 1) {
      controls.power = 1;
      controls.chargeDir = -1;
    } else if (controls.power <= 0.08) {
      controls.power = 0.08;
      controls.chargeDir = 1;
    }
  }
}
