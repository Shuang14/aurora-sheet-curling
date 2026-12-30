// Application bootstrap, fixed-timestep curling game loop, state machine, shot presets, and debug inspection hook.

import { SHEET, PHYSICS, VIEW_WIDTH, VIEW_HEIGHT, TEAMS, STONES_PER_TEAM } from './constants.js';
import {
  createStone,
  resetStoneIdCounter,
  stepPhysicsWorld,
  isAnyStoneMoving,
  getStoneSpeed,
  launchDeliveredStone,
  predictShotTrajectory,
} from './stones-physics.js';
import {
  createMatchState,
  evaluateHouse,
  capturePreShotSnapshot,
  enforcePostShotRules,
  consumeStoneAndAdvanceTurn,
  scoreCurrentEnd,
  startNextEnd,
  isFgzActive,
  isLastStoneOfEnd,
  otherTeam,
} from './match-rules.js';
import { planAiShot, decideAiSweep } from './ai-skip.js';
import { createShotControls, bindShotControls, stepControls } from './shot-controls.js';
import {
  createIceEffects,
  clearIceEffectsForNewEnd,
  beginStoneTrail,
  endStoneTrail,
  spawnCollisionChips,
  spawnCelebrationFrost,
  updateIceEffects,
  addStaticSweepTrail,
  spawnSweepSpray,
} from './particles-ice.js';
import {
  createSheetRenderer,
  updateCamera,
  setCameraImmediate,
  triggerCameraShake,
  renderSheetScene,
} from './sheet-render.js';
import { createHudState, showBanner, updateHud, renderHud } from './hud-scoreboard.js';
import {
  createRinkAudio,
  unlockRinkAudio,
  setAudioMuted,
  updateSlideAndSweepSound,
  playStoneClack,
  playBoardThud,
  playReleaseWhoosh,
  playCrowdCheer,
  playUiClick,
} from './audio-rink.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const renderer = createSheetRenderer();
const hud = createHudState();
const fx = createIceEffects();
const audio = createRinkAudio();
const controls = createShotControls();

const state = {
  phase: 'title', // 'title' | 'aiming' | 'charging' | 'sliding' | 'ai_thinking' | 'end_scoring' | 'match_over'
  controls,
  selectedEnds: 4,
  selectedDifficulty: 'pro',
  match: createMatchState({ totalEnds: 4, difficulty: 'pro', initialHammer: 'ai' }),
  stones: [],
  activeStone: null,
  preShotSnapshot: null,
  aiPlan: null,
  aiTarget: null,
  aiThinkTimer: 0,
  isSweeping: false,
  fastForward: false,
  cameraMode: 'auto',
  muted: false,
  paused: false,
  showHelp: false,
  prediction: null,
  sweptPrediction: null,
  houseEvaluation: evaluateHouse([]),
  countingHighlights: [],
  lastEndResult: null,
  fgzActive: true,
  cheerEnergy: 0,
  timeSec: 0,
  accumulator: 0,
  frozenPreset: false,
};

function announceStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

function resizeCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const aspect = VIEW_WIDTH / VIEW_HEIGHT;
  let cssW = vw;
  let cssH = vw / aspect;
  if (cssH > vh) {
    cssH = vh;
    cssW = vh * aspect;
  }
  canvas.style.width = `${Math.floor(cssW)}px`;
  canvas.style.height = `${Math.floor(cssH)}px`;
  canvas.width = Math.round(VIEW_WIDTH * dpr);
  canvas.height = Math.round(VIEW_HEIGHT * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function refreshHouseEvaluation() {
  state.houseEvaluation = evaluateHouse(state.stones);
  state.countingHighlights = state.houseEvaluation.countingStones;
  state.fgzActive = isFgzActive(state.match);
}

function refreshPrediction() {
  if (state.phase !== 'aiming' && state.phase !== 'charging') {
    state.prediction = null;
    state.sweptPrediction = null;
    return;
  }
  state.prediction = predictShotTrajectory({
    existingStones: state.stones,
    aimAngle: controls.aimAngle,
    power: controls.power,
    curl: controls.curl,
    sweepAmount: 0,
    sampleStep: 7,
    maxSteps: 1100,
  });
  state.sweptPrediction = predictShotTrajectory({
    existingStones: state.stones,
    aimAngle: controls.aimAngle,
    power: controls.power,
    curl: controls.curl,
    sweepAmount: 1,
    sampleStep: 12,
    maxSteps: 1200,
  });
}

function populateTitleShowcaseStones() {
  resetStoneIdCounter(1);
  state.stones = [
    createStone({ team: 'player', x: 1304, y: -12, angle: 0.4 }),
    createStone({ team: 'ai', x: 1344, y: 26, angle: 2.1 }),
    createStone({ team: 'player', x: 1255, y: 46, angle: -0.9 }),
    createStone({ team: 'ai', x: 1278, y: -62, angle: 1.4 }),
    createStone({ team: 'player', x: 1052, y: -14, angle: 0.2 }),
    createStone({ team: 'ai', x: 1090, y: 74, angle: -1.6 }),
  ];
  clearIceEffectsForNewEnd(fx);
  addStaticSweepTrail(
    fx,
    [
      { x: 900, y: -46, swept: true },
      { x: 1020, y: -38, swept: true },
      { x: 1150, y: -26, swept: true },
      { x: 1296, y: -12, swept: true },
    ],
    'player'
  );
  refreshHouseEvaluation();
}

function startNewMatch() {
  state.frozenPreset = false;
  resetStoneIdCounter(1);
  state.match = createMatchState({
    totalEnds: state.selectedEnds,
    difficulty: state.selectedDifficulty,
    initialHammer: 'ai', // Player throws rock 1 immediately, AI holds End 1 Hammer!
  });
  state.stones = [];
  state.activeStone = null;
  state.lastEndResult = null;
  state.paused = false;
  state.showHelp = false;
  state.fastForward = false;
  clearIceEffectsForNewEnd(fx);
  prepareNextTurn(true);
  showBanner(hud, {
    title: `END 1 OF ${state.match.totalEnds} — GAME ON!`,
    subtitle: 'Glacier delivers first · Ember holds Hammer · 5-Rock Free Guard Zone active',
    kind: 'info',
    duration: 2.9,
  });
  announceStatus(`Match started: End 1 of ${state.match.totalEnds}. Your turn to throw.`);
}

function restartCurrentEnd() {
  state.stones = [];
  state.activeStone = null;
  state.match.stonesRemaining.player = STONES_PER_TEAM;
  state.match.stonesRemaining.ai = STONES_PER_TEAM;
  state.match.stonesDeliveredInEnd = 0;
  state.match.currentTurn = otherTeam(state.match.hammer);
  state.paused = false;
  state.showHelp = false;
  clearIceEffectsForNewEnd(fx);
  prepareNextTurn(false);
  showBanner(hud, {
    title: `END ${state.match.currentEnd} RESTARTED`,
    subtitle: `${TEAMS[state.match.hammer].name} holds Hammer`,
    kind: 'info',
    duration: 2.1,
  });
}

function prepareNextTurn(isFreshEnd) {
  state.activeStone = null;
  state.aiPlan = null;
  state.aiTarget = null;
  state.isSweeping = false;
  state.fastForward = false;
  controls.sweepHeld = false;
  controls.pointerDown = false;
  controls.spaceDown = false;
  refreshHouseEvaluation();

  if (isLastStoneOfEnd(state.match)) {
    const holder = TEAMS[state.match.hammer];
    showBanner(hud, {
      title: `LAST STONE — ${holder.name} HAMMER!`,
      subtitle: 'Final rock of the end decides the score',
      kind: 'drama',
      duration: 2.6,
    });
  } else if (isFreshEnd && state.match.currentEnd === state.match.totalEnds) {
    showBanner(hud, {
      title: 'FINAL REGULATION END — MATCH POINT!',
      subtitle: `${TEAMS[state.match.hammer].name} holds the Hammer`,
      kind: 'drama',
      duration: 2.8,
    });
  } else if (isFreshEnd && state.match.isExtraEnd) {
    showBanner(hud, {
      title: 'SUDDEN DEATH — EXTRA END!',
      subtitle: `Tied at ${state.match.scores.player}-${state.match.scores.ai} · ${TEAMS[state.match.hammer].name} holds Hammer`,
      kind: 'drama',
      duration: 3.0,
    });
  }

  if (state.match.currentTurn === 'player') {
    state.phase = 'aiming';
    controls.power = 0.45;
    refreshPrediction();
    announceStatus(`End ${state.match.currentEnd}: Your shot. ${state.match.stonesRemaining.player} stones left.`);
  } else {
    state.phase = 'ai_thinking';
    state.aiPlan = planAiShot(state.stones, state.match);
    state.aiTarget = { x: state.aiPlan.targetX, y: state.aiPlan.targetY, call: state.aiPlan.call };
    state.aiThinkTimer = 0.72;
    announceStatus(`End ${state.match.currentEnd}: Ember AI planning ${state.aiPlan.call}.`);
  }
}

function deliverStone({ team, aimAngle, power, curl }) {
  state.preShotSnapshot = capturePreShotSnapshot(state.stones, team, state.match);
  const stone = launchDeliveredStone({ team, aimAngle, power, curl });
  state.stones.push(stone);
  state.activeStone = stone;
  state.phase = 'sliding';
  state.prediction = null;
  state.sweptPrediction = null;
  beginStoneTrail(fx, stone);
  playReleaseWhoosh(audio);
}

function handleShotSettled() {
  endStoneTrail(fx);
  updateSlideAndSweepSound(audio, 0, false, PHYSICS.fixedDt);

  const ruleOutcome = enforcePostShotRules({
    stones: state.stones,
    deliveredStone: state.activeStone,
    preShotSnapshot: state.preShotSnapshot,
    match: state.match,
  });
  state.stones = ruleOutcome.stones;
  state.activeStone = null;
  state.preShotSnapshot = null;
  state.isSweeping = false;

  if (ruleOutcome.notices.length > 0) {
    const n = ruleOutcome.notices[0];
    showBanner(hud, { title: n.title, subtitle: n.subtitle, kind: n.kind, duration: 2.8 });
  } else if (ruleOutcome.takeoutCount >= 2) {
    showBanner(hud, {
      title: 'DOUBLE TAKE-OUT!',
      subtitle: `${ruleOutcome.takeoutCount} opponent stones cleared from the sheet`,
      kind: 'drama',
      duration: 2.4,
    });
    playCrowdCheer(audio, true);
    state.cheerEnergy = 1.0;
  } else if (ruleOutcome.takeoutCount === 1) {
    playCrowdCheer(audio, false);
    state.cheerEnergy = 0.55;
  }

  const { endFinished } = consumeStoneAndAdvanceTurn(state.match);
  refreshHouseEvaluation();

  if (endFinished) {
    finalizeCurrentEnd();
  } else {
    prepareNextTurn(false);
  }
}

function finalizeCurrentEnd() {
  const result = scoreCurrentEnd(state.match, state.stones);
  state.lastEndResult = result;
  refreshHouseEvaluation();

  if (result.endRecord.scoringTeam) {
    playCrowdCheer(audio, result.endRecord.points >= 2 || result.endRecord.isSteal || result.matchComplete);
    state.cheerEnergy = 1.0;
    for (const entry of result.evaluation.countingStones) {
      spawnCelebrationFrost(fx, entry.stone.x, entry.stone.y, result.endRecord.scoringTeam);
    }
  }

  if (result.matchComplete) {
    state.phase = 'match_over';
    announceStatus(
      `Match complete! Final score Glacier ${state.match.scores.player} to Ember ${state.match.scores.ai}.`
    );
  } else {
    state.phase = 'end_scoring';
    const teamText = result.endRecord.scoringTeam
      ? `${TEAMS[result.endRecord.scoringTeam].name} scores ${result.endRecord.points}`
      : 'Blank end';
    announceStatus(`End ${result.endRecord.end} finished: ${teamText}.`);
  }
}

function proceedToNextEnd() {
  startNextEnd(state.match);
  state.stones = [];
  state.lastEndResult = null;
  clearIceEffectsForNewEnd(fx);
  prepareNextTurn(true);
}

function handleHudButton(hit) {
  playUiClick(audio);
  const id = hit.id;

  if (id.startsWith('opt_ends_')) {
    state.selectedEnds = hit.data;
    return;
  }
  if (id.startsWith('opt_diff_')) {
    state.selectedDifficulty = hit.data;
    return;
  }
  if (id === 'btn_start_match') {
    startNewMatch();
    return;
  }
  if (id === 'btn_next_end') {
    proceedToNextEnd();
    return;
  }
  if (id === 'btn_restart_match') {
    startNewMatch();
    return;
  }
  if (id === 'btn_restart_end') {
    restartCurrentEnd();
    return;
  }
  if (id === 'btn_to_title') {
    state.phase = 'title';
    state.paused = false;
    state.showHelp = false;
    populateTitleShowcaseStones();
    return;
  }
  if (id === 'btn_resume') {
    state.paused = false;
    return;
  }
  if (id === 'btn_pause') {
    state.paused = !state.paused;
    return;
  }
  if (id === 'btn_help' || id === 'btn_close_help') {
    state.showHelp = !state.showHelp;
    return;
  }
  if (id === 'btn_mute') {
    state.muted = !state.muted;
    setAudioMuted(audio, state.muted);
    return;
  }
  if (id === 'btn_cam') {
    state.cameraMode = state.cameraMode === 'auto' ? 'house' : state.cameraMode === 'house' ? 'full' : 'auto';
    return;
  }
  if (id === 'btn_ff') {
    state.fastForward = !state.fastForward;
    return;
  }
  if (id === 'btn_curl_left') {
    controls.curl = Math.max(-1, controls.curl - 0.2);
    return;
  }
  if (id === 'btn_curl_right') {
    controls.curl = Math.min(1, controls.curl + 0.2);
    return;
  }
  if (id === 'btn_curl_flip') {
    controls.curl = Math.abs(controls.curl) < 0.15 ? 0.68 : -controls.curl;
  }
}

bindShotControls({
  canvas,
  controls,
  renderer,
  hud,
  getState: () => state,
  callbacks: {
    onUserGesture: () => unlockRinkAudio(audio),
    onHudButton: handleHudButton,
    onUiClick: (pitch) => playUiClick(audio, pitch),
    onStartCharge: () => {
      state.phase = 'charging';
      playUiClick(audio, 540);
    },
    onReleaseShot: () => {
      deliverStone({
        team: 'player',
        aimAngle: controls.aimAngle,
        power: controls.power,
        curl: controls.curl,
      });
    },
    onToggleHelp: () => {
      state.showHelp = !state.showHelp;
      playUiClick(audio, 620);
    },
    onTogglePause: () => {
      state.paused = !state.paused;
      playUiClick(audio, 520);
    },
    onToggleMute: () => {
      state.muted = !state.muted;
      setAudioMuted(audio, state.muted);
    },
    onCycleCamera: () => {
      state.cameraMode = state.cameraMode === 'auto' ? 'house' : state.cameraMode === 'house' ? 'full' : 'auto';
      playUiClick(audio, 680);
    },
    onToggleFastForward: () => {
      if (state.phase === 'ai_thinking' || (state.phase === 'sliding' && state.activeStone?.team === 'ai')) {
        state.fastForward = !state.fastForward;
        playUiClick(audio, 760);
      }
    },
    onStartMatch: startNewMatch,
    onNextEnd: proceedToNextEnd,
    onRestartMatch: startNewMatch,
  },
});

function stepSimulation(dt) {
  state.timeSec += dt;
  if (state.frozenPreset) {
    return;
  }
  state.cheerEnergy = Math.max(0, state.cheerEnergy - dt * 0.55);
  updateHud(hud, dt);

  if (state.paused || state.showHelp) {
    updateSlideAndSweepSound(audio, 0, false, dt);
    return;
  }

  stepControls(controls, dt, state);

  if (state.phase === 'aiming' || state.phase === 'charging') {
    refreshPrediction();
  } else if (state.phase === 'ai_thinking') {
    const mult = state.fastForward ? 3.2 : 1;
    state.aiThinkTimer -= dt * mult;
    if (state.aiThinkTimer <= 0 && state.aiPlan) {
      deliverStone({
        team: 'ai',
        aimAngle: state.aiPlan.aimAngle,
        power: state.aiPlan.power,
        curl: state.aiPlan.curl,
      });
    }
  } else if (state.phase === 'sliding') {
    const simScale = state.activeStone?.team === 'ai' && state.fastForward ? 2.6 : 1;
    state.accumulator += dt * simScale;

    let maxSpeed = 0;
    while (state.accumulator >= PHYSICS.fixedDt) {
      state.accumulator -= PHYSICS.fixedDt;

      if (state.activeStone && state.activeStone.active) {
        if (state.activeStone.team === 'player') {
          state.isSweeping = (controls.sweepHeld || controls.spaceDown) && state.activeStone.x > SHEET.nearTeeX;
        } else {
          state.isSweeping = decideAiSweep(state.activeStone, state.stones, state.aiPlan);
        }
      } else {
        state.isSweeping = false;
      }

      const events = stepPhysicsWorld(
        state.stones,
        PHYSICS.fixedDt,
        state.activeStone?.id ?? null,
        state.isSweeping ? 1 : 0
      );

      for (const ev of events) {
        if (ev.type === 'collision') {
          playStoneClack(audio, ev.impactSpeed);
          spawnCollisionChips(fx, ev.x, ev.y, ev.impactSpeed);
          triggerCameraShake(renderer, Math.min(9, ev.impactSpeed / 52));
        } else if (ev.type === 'out' && ev.reason === 'board') {
          playBoardThud(audio, ev.speed);
          triggerCameraShake(renderer, 3.2);
        }
      }

      updateIceEffects(fx, PHYSICS.fixedDt, state.activeStone, state.isSweeping);

      if (!isAnyStoneMoving(state.stones)) {
        state.accumulator = 0;
        handleShotSettled();
        break;
      }
    }

    for (const s of state.stones) {
      if (s.active) maxSpeed = Math.max(maxSpeed, getStoneSpeed(s));
    }
    updateSlideAndSweepSound(audio, maxSpeed, state.isSweeping, dt);
    refreshHouseEvaluation();
  } else {
    updateIceEffects(fx, dt, null, false);
    updateSlideAndSweepSound(audio, 0, false, dt);
  }

  updateCamera(renderer, dt, state);
}

function renderFrame() {
  renderSheetScene(ctx, renderer, state, fx, state.timeSec);
  renderHud(ctx, hud, state, state.timeSec);
}

let lastRafTs = 0;
function loop(ts) {
  if (!lastRafTs) lastRafTs = ts;
  const dt = Math.min(0.05, Math.max(0.001, (ts - lastRafTs) / 1000));
  lastRafTs = ts;

  stepSimulation(dt);
  renderFrame();
  requestAnimationFrame(loop);
}

// Harmless screenshot & verification debug hook (never affects normal gameplay unless invoked).
function setupPresetScene(name) {
  state.frozenPreset = true;
  state.paused = false;
  state.showHelp = false;
  hud.banner = null;
  clearIceEffectsForNewEnd(fx);
  resetStoneIdCounter(1);

  if (name === 'cover') {
    state.match = createMatchState({ totalEnds: 4, difficulty: 'pro', initialHammer: 'player' });
    state.match.currentEnd = 3;
    state.match.scores = { player: 4, ai: 3 };
    state.match.stonesRemaining = { player: 2, ai: 2 };
    state.match.stonesDeliveredInEnd = 12;
    state.match.currentTurn = 'player';
    state.phase = 'sliding';
    state.cameraMode = 'house';

    const slidingStone = createStone({ team: 'player', x: 1126, y: -40, vx: 215, vy: 28, curl: 0.78, angle: 0.55 });
    state.stones = [
      createStone({ team: 'player', x: 1308, y: -8, angle: 0.4 }),
      createStone({ team: 'ai', x: 1344, y: 26, angle: 2.2 }),
      createStone({ team: 'player', x: 1266, y: 48, angle: -0.7 }),
      createStone({ team: 'ai', x: 1362, y: -52, angle: 1.5 }),
      createStone({ team: 'ai', x: 1244, y: -82, angle: -1.9 }),
      createStone({ team: 'player', x: 1404, y: 66, angle: 0.9 }),
      createStone({ team: 'ai', x: 1044, y: 6, angle: 0.15 }),
      createStone({ team: 'player', x: 992, y: 68, angle: 1.2 }),
      createStone({ team: 'ai', x: 1094, y: 102, angle: -0.8 }),
      slidingStone,
    ];
    state.activeStone = slidingStone;
    state.isSweeping = true;

    addStaticSweepTrail(
      fx,
      [
        { x: 840, y: -74, swept: false },
        { x: 890, y: -71, swept: true },
        { x: 955, y: -66, swept: true },
        { x: 1018, y: -58, swept: true },
        { x: 1076, y: -49, swept: true },
        { x: 1122, y: -40, swept: true },
      ],
      'player'
    );
    addStaticSweepTrail(
      fx,
      [
        { x: 935, y: 42, swept: true },
        { x: 1085, y: 36, swept: true },
        { x: 1220, y: 31, swept: true },
        { x: 1338, y: 26, swept: true },
      ],
      'ai'
    );
    fx.broomActive = true;
    fx.broomPhase = 0.72;
    fx.broomPos = { x: 1160, y: -35, ux: 0.991, uy: 0.13, team: 'player', intensity: 1 };
    spawnSweepSpray(fx, 1160, -35, 0.991, 0.13, 'player', 24);
    // Scale 1.07 cleanly reveals boards, club banners, aurora accents, AND spectator crowd dots while keeping house huge!
    setCameraImmediate(renderer, 1105, 0, 1.07);
    refreshHouseEvaluation();
    return;
  }

  if (name === 'delivery') {
    state.match = createMatchState({ totalEnds: 4, difficulty: 'pro', initialHammer: 'player' });
    state.match.currentEnd = 2;
    state.match.scores = { player: 2, ai: 1 };
    state.match.stonesRemaining = { player: 5, ai: 4 };
    state.match.stonesDeliveredInEnd = 7;
    state.match.currentTurn = 'player';
    state.phase = 'charging';
    state.cameraMode = 'full';
    controls.aimAngle = -0.068;
    controls.power = 0.495;
    controls.curl = 0.94;
    state.stones = [
      createStone({ team: 'ai', x: 1340, y: 18, angle: 1.9 }),
      createStone({ team: 'player', x: 1272, y: 74, angle: -0.5 }),
      createStone({ team: 'ai', x: 1042, y: 12, angle: 0.4 }),
      createStone({ team: 'player', x: 1098, y: 94, angle: 2.5 }),
      createStone({ team: 'ai', x: 1292, y: -76, angle: -1.2 }),
    ];
    setCameraImmediate(renderer, 790, 0, 0.805);
    refreshHouseEvaluation();
    refreshPrediction();
    return;
  }

  if (name === 'sweeping') {
    state.match = createMatchState({ totalEnds: 4, difficulty: 'pro', initialHammer: 'player' });
    state.match.currentEnd = 3;
    state.match.scores = { player: 3, ai: 3 };
    state.match.stonesRemaining = { player: 3, ai: 3 };
    state.match.stonesDeliveredInEnd = 10;
    state.match.currentTurn = 'player';
    state.phase = 'sliding';
    state.cameraMode = 'house';

    const mover = createStone({ team: 'player', x: 1076, y: -34, vx: 235, vy: 28, curl: 0.8, angle: 1.1 });
    state.stones = [
      createStone({ team: 'ai', x: 1326, y: 6, angle: 2.4 }),
      createStone({ team: 'player', x: 1288, y: -62, angle: 0.5 }),
      createStone({ team: 'ai', x: 1368, y: -44, angle: -1.1 }),
      createStone({ team: 'player', x: 1265, y: 76, angle: 0.9 }),
      createStone({ team: 'ai', x: 1018, y: 24, angle: -0.4 }),
      mover,
    ];
    state.activeStone = mover;
    state.isSweeping = true;
    addStaticSweepTrail(
      fx,
      [
        { x: 780, y: -68, swept: false },
        { x: 845, y: -63, swept: true },
        { x: 905, y: -57, swept: true },
        { x: 965, y: -49, swept: true },
        { x: 1022, y: -41, swept: true },
        { x: 1072, y: -34, swept: true },
      ],
      'player'
    );
    fx.broomActive = true;
    fx.broomPhase = 0.68;
    fx.broomPos = { x: 1111, y: -29, ux: 0.993, uy: 0.118, team: 'player', intensity: 1 };
    spawnSweepSpray(fx, 1111, -29, 0.993, 0.118, 'player', 34);
    setCameraImmediate(renderer, 1085, 0, 1.12);
    refreshHouseEvaluation();
    return;
  }

  if (name === 'scoring') {
    state.match = createMatchState({ totalEnds: 4, difficulty: 'pro', initialHammer: 'player' });
    state.match.currentEnd = 3;
    state.match.scores = { player: 3, ai: 2 };
    state.match.endHistory = [
      { end: 1, isExtra: false, player: 0, ai: 2, hammerBefore: 'ai', nextHammer: 'player', isBlank: false, isSteal: false, scoringTeam: 'ai', points: 2, countingStoneIds: [] },
      { end: 2, isExtra: false, player: 3, ai: 0, hammerBefore: 'player', nextHammer: 'ai', isBlank: false, isSteal: false, scoringTeam: 'player', points: 3, countingStoneIds: [] },
    ];
    state.match.hammer = 'ai';
    state.match.stonesRemaining = { player: 0, ai: 0 };
    state.match.stonesDeliveredInEnd = 16;
    state.cameraMode = 'house';

    state.stones = [
      createStone({ team: 'player', x: 1312, y: -6, angle: 0.3 }),
      createStone({ team: 'player', x: 1344, y: 28, angle: 1.7 }),
      createStone({ team: 'ai', x: 1260, y: -44, angle: 2.4 }),
      createStone({ team: 'player', x: 1390, y: -58, angle: -0.9 }),
      createStone({ team: 'ai', x: 1255, y: 78, angle: 0.6 }),
      createStone({ team: 'ai', x: 1152, y: -12, angle: -1.4 }),
    ];
    addStaticSweepTrail(
      fx,
      [
        { x: 1090, y: -32, swept: true },
        { x: 1165, y: -23, swept: true },
        { x: 1240, y: -14, swept: true },
        { x: 1308, y: -6, swept: true },
      ],
      'player'
    );
    const res = scoreCurrentEnd(state.match, state.stones);
    state.lastEndResult = res;
    state.phase = 'end_scoring';
    setCameraImmediate(renderer, 995, 0, 1.12);
    refreshHouseEvaluation();
  }
}

window.__curlingDebug = {
  getState: () => ({
    phase: state.phase,
    match: JSON.parse(JSON.stringify(state.match)),
    stonesCount: state.stones.filter((s) => s.active).length,
    stones: state.stones.map((s) => ({
      id: s.id,
      team: s.team,
      x: Math.round(s.x * 10) / 10,
      y: Math.round(s.y * 10) / 10,
      active: s.active,
      removedReason: s.removedReason,
    })),
    controls: { aimAngle: controls.aimAngle, power: controls.power, curl: controls.curl },
    isSweeping: state.isSweeping,
    cameraMode: state.cameraMode,
    buttons: hud.buttons.map((b) => ({ id: b.id, cx: Math.round(b.x + b.w * 0.5), cy: Math.round(b.y + b.h * 0.5) })),
  }),
  startMatch: (ends = 4, difficulty = 'pro') => {
    state.selectedEnds = ends;
    state.selectedDifficulty = difficulty;
    startNewMatch();
    renderFrame();
  },
  setAim: (aimAngle, power, curl) => {
    controls.aimAngle = aimAngle;
    controls.power = power;
    controls.curl = curl;
    refreshPrediction();
    renderFrame();
  },
  deliverNow: (aimAngle, power, curl) => {
    controls.aimAngle = aimAngle;
    controls.power = power;
    controls.curl = curl;
    deliverStone({ team: state.match.currentTurn, aimAngle, power, curl });
  },
  setStones: (stoneDefs) => {
    resetStoneIdCounter(1);
    state.stones = stoneDefs.map((d) => createStone(d));
    refreshHouseEvaluation();
    renderFrame();
  },
  completeEndNow: () => {
    state.match.stonesRemaining.player = 0;
    state.match.stonesRemaining.ai = 0;
    state.match.stonesDeliveredInEnd = 16;
    state.activeStone = null;
    finalizeCurrentEnd();
    renderFrame();
  },
  nextEndNow: () => {
    proceedToNextEnd();
    renderFrame();
  },
  setPreset: (name) => {
    setupPresetScene(name);
    renderFrame();
  },
  setFastForward: (enabled) => {
    state.fastForward = Boolean(enabled);
  },
  stepFrames: (count, dt = 1 / 60) => {
    for (let i = 0; i < count; i++) stepSimulation(dt);
    renderFrame();
  },
};

resizeCanvas();
window.addEventListener('resize', resizeCanvas);

const shotParam = new URLSearchParams(window.location.search).get('shot');
if (shotParam && ['cover', 'delivery', 'sweeping', 'scoring'].includes(shotParam)) {
  setupPresetScene(shotParam);
} else {
  populateTitleShowcaseStones();
}

renderFrame();
requestAnimationFrame(loop);
