// Top-down curling rink renderer: aurora arena ambience, pebbled ice texture, house rings, granite stones, predicted path, and camera framing.

import { SHEET, TEAMS, VIEW_WIDTH, VIEW_HEIGHT } from './constants.js';
import { drawBrushTrails, drawBroomAnimation, drawIceParticles } from './particles-ice.js';

export function createSheetRenderer() {
  const iceTexture = buildIceTextureCanvas();
  const crowdDots = generateArenaSpectators();
  return {
    iceTexture,
    crowdDots,
    camera: {
      x: 820,
      y: 0,
      scale: 0.81,
      targetX: 820,
      targetY: 0,
      targetScale: 0.81,
      shakeMag: 0,
      shakeX: 0,
      shakeY: 0,
    },
  };
}

function buildIceTextureCanvas() {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');

  // Subtle glacial ice pebble mottling.
  g.fillStyle = '#e7f3fb';
  g.fillRect(0, 0, w, h);

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 2400; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 0.6 + rand() * 1.4;
    g.fillStyle = rand() < 0.55 ? 'rgba(255,255,255,0.42)' : 'rgba(176,208,230,0.22)';
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }

  // Fine lengthwise stone scratches and subtle rink grain.
  g.lineWidth = 0.8;
  for (let i = 0; i < 65; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const len = 32 + rand() * 110;
    const dy = (rand() - 0.5) * 6;
    g.strokeStyle = rand() < 0.5 ? 'rgba(255,255,255,0.28)' : 'rgba(148,186,214,0.16)';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + len, y + dy);
    g.stroke();
  }

  return c;
}

function generateArenaSpectators() {
  const dots = [];
  let seed = 42019;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const coatColors = [
    '#334155', '#475569', '#1e3a5f', '#0e7490', '#9a3412',
    '#6b21a8', '#155e75', '#7c2d12', '#3f6212', '#1d4ed8',
  ];
  const hatColors = ['#e2e8f0', '#38bdf8', '#fb923c', '#f43f5e', '#2dd4bf', '#fde047', '#cbd5e1'];

  for (const side of [-1, 1]) {
    for (let row = 0; row < 2; row++) {
      const baseY = side * (SHEET.halfWidth + 56 + row * 28);
      for (let x = 40; x <= 1520; x += 26 + rand() * 16) {
        if (rand() < 0.16) continue;
        dots.push({
          x: x + (rand() - 0.5) * 8,
          y: baseY + (rand() - 0.5) * 5,
          r: 6.5 + rand() * 2.2,
          coat: coatColors[Math.floor(rand() * coatColors.length)],
          hat: hatColors[Math.floor(rand() * hatColors.length)],
          phase: rand() * Math.PI * 2,
        });
      }
    }
  }
  return dots;
}

export function triggerCameraShake(renderer, magnitude) {
  renderer.camera.shakeMag = Math.max(renderer.camera.shakeMag, Math.min(11, magnitude));
}

export function setCameraImmediate(renderer, x, y, scale) {
  const c = renderer.camera;
  c.x = x;
  c.y = y;
  c.scale = scale;
  c.targetX = x;
  c.targetY = y;
  c.targetScale = scale;
}

export function updateCamera(renderer, dt, state) {
  const c = renderer.camera;
  const mode = state.cameraMode; // 'auto' | 'full' | 'house'

  if (mode === 'full') {
    c.targetX = 785;
    c.targetY = 0;
    c.targetScale = 0.8;
  } else if (mode === 'house') {
    c.targetX = 1130;
    c.targetY = 0;
    c.targetScale = 1.24;
  } else {
    // Smooth automatic director camera by phase.
    if (state.phase === 'title') {
      c.targetX = 1090;
      c.targetY = 0;
      c.targetScale = 1.18;
    } else if (state.phase === 'aiming' || state.phase === 'charging') {
      c.targetX = 795;
      c.targetY = 0;
      c.targetScale = 0.805;
    } else if (state.phase === 'delivering' || state.phase === 'sliding' || state.phase === 'ai_thinking') {
      const s = state.activeStone;
      if (s && s.active) {
        const progress = Math.max(0, Math.min(1, (s.x - SHEET.nearHogX) / (SHEET.teeX - SHEET.nearHogX)));
        c.targetScale = 0.88 + progress * 0.36;
        const desiredX = Math.max(760, Math.min(1135, s.x + 210 - progress * 220));
        c.targetX = desiredX;
        c.targetY = s.y * 0.14;
      } else {
        c.targetX = 1105;
        c.targetY = 0;
        c.targetScale = 1.2;
      }
    } else {
      // House focus for settling, end scoring, final ceremony.
      c.targetX = 1110;
      c.targetY = 0;
      c.targetScale = 1.25;
    }
  }

  const ease = 1 - Math.exp(-dt * 5.2);
  c.x += (c.targetX - c.x) * ease;
  c.y += (c.targetY - c.y) * ease;
  c.scale += (c.targetScale - c.scale) * ease;

  if (c.shakeMag > 0.05) {
    c.shakeX = (Math.random() - 0.5) * 2 * c.shakeMag;
    c.shakeY = (Math.random() - 0.5) * 2 * c.shakeMag;
    c.shakeMag *= Math.exp(-dt * 14);
  } else {
    c.shakeMag = 0;
    c.shakeX = 0;
    c.shakeY = 0;
  }
}

export function screenToWorld(renderer, sx, sy) {
  const c = renderer.camera;
  const centerX = VIEW_WIDTH * 0.5;
  const centerY = VIEW_HEIGHT * 0.5 + 12;
  return {
    x: (sx - centerX) / c.scale + c.x,
    y: (sy - centerY) / c.scale + c.y,
  };
}

export function worldToScreen(renderer, wx, wy) {
  const c = renderer.camera;
  const centerX = VIEW_WIDTH * 0.5;
  const centerY = VIEW_HEIGHT * 0.5 + 12;
  return {
    x: (wx - c.x) * c.scale + centerX,
    y: (wy - c.y) * c.scale + centerY,
  };
}

export function renderSheetScene(ctx, renderer, state, fx, timeSec) {
  const c = renderer.camera;

  // 1. Boreal arena backdrop with subtle aurora shimmer.
  drawArenaBackdrop(ctx, timeSec);

  ctx.save();
  const centerX = VIEW_WIDTH * 0.5 + c.shakeX;
  const centerY = VIEW_HEIGHT * 0.5 + 12 + c.shakeY;
  ctx.translate(centerX, centerY);
  ctx.scale(c.scale, c.scale);
  ctx.translate(-c.x, -c.y);

  // 2. Arena walkways, tiered spectator seating, club banners, and side boards.
  drawArenaStandingsAndBoards(ctx, renderer, timeSec, state.cheerEnergy);

  // 3. Ice sheet surface, markings, house rings, hacks, and subtle aurora reflections.
  drawIceSurfaceAndMarkings(ctx, renderer, timeSec, state.fgzActive);

  // 4. Persistent brushed sweep trails on the ice.
  drawBrushTrails(ctx, fx);

  // 5. Trajectory preview during aiming / charging (or AI target broom during ai_thinking).
  if (state.phase === 'aiming' || state.phase === 'charging') {
    drawTrajectoryPreview(ctx, state, timeSec);
  } else if (state.phase === 'ai_thinking' && state.aiTarget) {
    drawSkipTargetBroom(ctx, state.aiTarget.x, state.aiTarget.y, TEAMS.ai.bright, timeSec);
  }

  // 6. Counting stone golden highlights (live subtle ring or bright ceremony highlight).
  if (state.countingHighlights && state.countingHighlights.length > 0) {
    drawCountingHighlights(ctx, state.countingHighlights, state.phase === 'end_scoring' || state.phase === 'match_over', timeSec);
  }

  // 7. Curling stones (with shadow, granite body, collar, angled handle, rotation).
  const sortedStones = state.stones.filter((s) => s.active).sort((a, b) => a.y - b.y);
  for (const stone of sortedStones) {
    drawGraniteStone(ctx, stone, stone.id === state.activeStone?.id);
  }

  // 8. Preview stone sitting in the hack during player aiming/charging.
  if ((state.phase === 'aiming' || state.phase === 'charging') && state.match.currentTurn === 'player') {
    const pullback = state.phase === 'charging' ? state.controls.power * 20 : 0;
    const previewStone = {
      team: 'player',
      x: SHEET.hackX - pullback,
      y: 0,
      angle: state.controls.aimAngle + (state.controls.curl >= 0 ? -0.45 : 0.45),
      curl: state.controls.curl,
      flash: 0,
      sweeping: 0,
    };
    drawDeliveryCurlerShadow(ctx, previewStone.x, previewStone.y, state.controls.aimAngle, TEAMS.player);
    drawGraniteStone(ctx, previewStone, true);
  }

  // 9. Animated sweeping brooms and ice spray / impact particles.
  drawBroomAnimation(ctx, fx);
  drawIceParticles(ctx, fx);

  ctx.restore();
}

function drawArenaBackdrop(ctx, timeSec) {
  const bg = ctx.createLinearGradient(0, 0, 0, VIEW_HEIGHT);
  bg.addColorStop(0, '#071222');
  bg.addColorStop(0.22, '#0d1d33');
  bg.addColorStop(0.5, '#0a1628');
  bg.addColorStop(0.78, '#0d1d33');
  bg.addColorStop(1, '#060e1a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

  // Subtle aurora borealis ribbons glowing along top and bottom arena rafters.
  ctx.save();
  const wave = Math.sin(timeSec * 0.45) * 35;
  const auroraTop = ctx.createRadialGradient(
    VIEW_WIDTH * 0.36 + wave, 62, 20,
    VIEW_WIDTH * 0.42, 74, 520
  );
  auroraTop.addColorStop(0, 'rgba(20, 232, 196, 0.16)');
  auroraTop.addColorStop(0.45, 'rgba(56, 189, 248, 0.08)');
  auroraTop.addColorStop(1, 'rgba(14, 24, 42, 0)');
  ctx.fillStyle = auroraTop;
  ctx.fillRect(0, 0, VIEW_WIDTH, 220);

  const auroraRight = ctx.createRadialGradient(
    VIEW_WIDTH * 0.78 - wave * 0.7, 75, 16,
    VIEW_WIDTH * 0.78, 80, 440
  );
  auroraRight.addColorStop(0, 'rgba(139, 92, 246, 0.15)');
  auroraRight.addColorStop(0.5, 'rgba(20, 232, 196, 0.06)');
  auroraRight.addColorStop(1, 'rgba(14, 24, 42, 0)');
  ctx.fillStyle = auroraRight;
  ctx.fillRect(0, 0, VIEW_WIDTH, 220);
  ctx.restore();
}

function drawArenaStandingsAndBoards(ctx, renderer, timeSec, cheerEnergy) {
  const left = SHEET.leftBoard - 54;
  const right = SHEET.rightBoard + 54;
  const width = right - left;

  // Warm northern timber deck walkways above and below the rink.
  ctx.fillStyle = '#141f2e';
  ctx.fillRect(left - 80, -SHEET.halfWidth - 135, width + 160, 125);
  ctx.fillRect(left - 80, SHEET.halfWidth + 10, width + 160, 125);

  // Subtle timber plank lines along walkways.
  ctx.strokeStyle = 'rgba(148, 184, 214, 0.07)';
  ctx.lineWidth = 1;
  for (let offset = 28; offset <= 112; offset += 28) {
    ctx.beginPath();
    ctx.moveTo(left - 60, -SHEET.halfWidth - offset);
    ctx.lineTo(right + 60, -SHEET.halfWidth - offset);
    ctx.moveTo(left - 60, SHEET.halfWidth + offset);
    ctx.lineTo(right + 60, SHEET.halfWidth + offset);
    ctx.stroke();
  }

  // Rink club dasher banners along the boards.
  const banners = [
    { x: 200, w: 230, text: 'AURORA CURLING CLUB', accent: '#0ed4e6' },
    { x: 540, w: 220, text: 'NORTHERN OPEN', accent: '#7c5cff' },
    { x: 890, w: 230, text: 'HAMMER & FROST', accent: '#f9631c' },
    { x: 1220, w: 240, text: 'SHEET A · CHAMPIONSHIP', accent: '#22d3aa' },
  ];
  ctx.save();
  ctx.font = '700 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const b of banners) {
    for (const side of [-1, 1]) {
      const by = side < 0 ? -SHEET.halfWidth - 31 : SHEET.halfWidth + 15;
      ctx.fillStyle = '#0f1c2e';
      ctx.fillRect(b.x, by, b.w, 16);
      ctx.fillStyle = b.accent;
      ctx.fillRect(b.x, by, 5, 16);
      ctx.fillRect(b.x + b.w - 5, by, 5, 16);
      ctx.fillStyle = 'rgba(226, 240, 255, 0.78)';
      ctx.fillText(b.text, b.x + b.w * 0.5, by + 8.5);
    }
  }
  ctx.restore();

  // Spectators seated in upper and lower club stands (subtle celebratory bob on cheers!).
  for (const d of renderer.crowdDots) {
    const bob = cheerEnergy > 0.05 ? Math.sin(timeSec * 12 + d.phase) * 3.5 * cheerEnergy : Math.sin(timeSec * 1.4 + d.phase) * 0.4;
    ctx.fillStyle = d.coat;
    ctx.beginPath();
    ctx.arc(d.x, d.y + bob, d.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = d.hat;
    ctx.beginPath();
    ctx.arc(d.x, d.y + bob - 1, d.r * 0.56, 0, Math.PI * 2);
    ctx.fill();
  }

  // Outer hardwood side boards & brushed steel bumper rail framing the ice.
  const outerPad = 14;
  ctx.fillStyle = '#2c2019';
  ctx.beginPath();
  ctx.roundRect(
    SHEET.leftBoard - outerPad,
    -SHEET.halfWidth - outerPad,
    SHEET.rightBoard - SHEET.leftBoard + outerPad * 2,
    SHEET.halfWidth * 2 + outerPad * 2,
    10
  );
  ctx.fill();

  ctx.strokeStyle = '#64839e';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(
    SHEET.leftBoard - outerPad + 1,
    -SHEET.halfWidth - outerPad + 1,
    SHEET.rightBoard - SHEET.leftBoard + outerPad * 2 - 2,
    SHEET.halfWidth * 2 + outerPad * 2 - 2,
    10
  );
  ctx.stroke();

  // Subtle aurora LED accent trim along the inner coping rail.
  const railGrad = ctx.createLinearGradient(0, 0, SHEET.rightBoard, 0);
  railGrad.addColorStop(0, 'rgba(14, 212, 230, 0.55)');
  railGrad.addColorStop(0.5, 'rgba(124, 92, 255, 0.45)');
  railGrad.addColorStop(1, 'rgba(34, 211, 170, 0.58)');
  ctx.strokeStyle = railGrad;
  ctx.lineWidth = 2;
  ctx.strokeRect(
    SHEET.leftBoard - 2,
    -SHEET.halfWidth - 2,
    SHEET.rightBoard - SHEET.leftBoard + 4,
    SHEET.halfWidth * 2 + 4
  );
}

function drawIceSurfaceAndMarkings(ctx, renderer, timeSec, fgzActive) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(SHEET.leftBoard, -SHEET.halfWidth, SHEET.rightBoard - SHEET.leftBoard, SHEET.halfWidth * 2);
  ctx.clip();

  // Base tiled pebbled ice texture.
  const pattern = ctx.createPattern(renderer.iceTexture, 'repeat');
  ctx.fillStyle = pattern || '#e7f3fb';
  ctx.fillRect(SHEET.leftBoard, -SHEET.halfWidth, SHEET.rightBoard - SHEET.leftBoard, SHEET.halfWidth * 2);

  // Soft overhead arena lighting down the center lane + subtle frosty edge vignette.
  const centerLight = ctx.createLinearGradient(0, -SHEET.halfWidth, 0, SHEET.halfWidth);
  centerLight.addColorStop(0, 'rgba(124, 168, 206, 0.24)');
  centerLight.addColorStop(0.14, 'rgba(255, 255, 255, 0.08)');
  centerLight.addColorStop(0.5, 'rgba(255, 255, 255, 0.3)');
  centerLight.addColorStop(0.86, 'rgba(255, 255, 255, 0.08)');
  centerLight.addColorStop(1, 'rgba(124, 168, 206, 0.24)');
  ctx.fillStyle = centerLight;
  ctx.fillRect(SHEET.leftBoard, -SHEET.halfWidth, SHEET.rightBoard - SHEET.leftBoard, SHEET.halfWidth * 2);

  // Very subtle aurora reflection shimmer drifting softly near top edge of ice.
  const shimmerX = 950 + Math.sin(timeSec * 0.35) * 140;
  const auroraIce = ctx.createRadialGradient(shimmerX, -SHEET.halfWidth + 10, 12, shimmerX, -SHEET.halfWidth + 20, 320);
  auroraIce.addColorStop(0, 'rgba(45, 212, 191, 0.12)');
  auroraIce.addColorStop(0.5, 'rgba(129, 140, 248, 0.06)');
  auroraIce.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = auroraIce;
  ctx.fillRect(SHEET.leftBoard, -SHEET.halfWidth, SHEET.rightBoard - SHEET.leftBoard, SHEET.halfWidth * 2);

  // Subtle FGZ tint zone when 5-rock Free Guard Zone is active.
  if (fgzActive) {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.06)';
    ctx.fillRect(SHEET.farHogX, -SHEET.halfWidth, SHEET.teeX - SHEET.farHogX, SHEET.halfWidth * 2);
  }

  // Subtle embedded center-ice club crest ("AURORA SHEET").
  drawCenterIceLogo(ctx, SHEET.centerLogoX, 0);

  // Subtle muted near-end delivery rings (gives authentic symmetrical curling rink feel).
  ctx.save();
  ctx.globalAlpha = 0.24;
  drawHouseRings(ctx, SHEET.nearTeeX, 0, true);
  ctx.restore();

  // Main Far House rings (high contrast, crisp, unmistakable from above!).
  drawHouseRings(ctx, SHEET.teeX, SHEET.teeY, false);

  // Near & Far Hog Lines (thick authentic crimson-coral lines).
  drawVerticalLine(ctx, SHEET.nearHogX, '#be3648', 7, 0.72);
  drawVerticalLine(ctx, SHEET.farHogX, '#c73448', 8, 0.85);

  // Hog line & Free Guard Zone stencils painted under the ice.
  ctx.save();
  ctx.font = '800 12px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(162, 39, 58, 0.48)';
  ctx.fillText('HOG LINE', SHEET.farHogX - 38, -SHEET.halfWidth + 18);
  ctx.fillText('HOG LINE', SHEET.farHogX - 38, SHEET.halfWidth - 9);
  ctx.fillStyle = fgzActive ? 'rgba(14, 116, 144, 0.56)' : 'rgba(71, 85, 105, 0.34)';
  ctx.fillText(fgzActive ? 'FREE GUARD ZONE · ACTIVE' : 'GUARD ZONE', (SHEET.farHogX + SHEET.teeX - SHEET.ring12) * 0.5, -SHEET.halfWidth + 18);
  ctx.restore();

  // Backlines and Tee lines.
  drawVerticalLine(ctx, SHEET.nearBackline, '#334155', 2, 0.55);
  drawVerticalLine(ctx, SHEET.nearTeeX, '#334155', 1.5, 0.35);
  drawVerticalLine(ctx, SHEET.teeX, '#1e293b', 2.2, 0.65);
  drawVerticalLine(ctx, SHEET.backlineX, '#1e293b', 2.6, 0.72);

  // Center Line running full length from near hack to far backline.
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.45)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(SHEET.nearBackline, 0);
  ctx.lineTo(SHEET.backlineX, 0);
  ctx.stroke();

  // Twin black rubber delivery Hacks at near end.
  drawHacks(ctx, SHEET.hackX - 24, 0);

  // Inner edge frost shadow from boards.
  ctx.strokeStyle = 'rgba(15, 35, 58, 0.28)';
  ctx.lineWidth = 8;
  ctx.strokeRect(SHEET.leftBoard, -SHEET.halfWidth, SHEET.rightBoard - SHEET.leftBoard, SHEET.halfWidth * 2);

  ctx.restore();
}

function drawHouseRings(ctx, cx, cy, muted) {
  // 12-ft outer ring (Deep Nordic Navy).
  ctx.beginPath();
  ctx.arc(cx, cy, SHEET.ring12, 0, Math.PI * 2);
  ctx.fillStyle = muted ? '#3b5e96' : '#1e4682';
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 32, 62, 0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Subtle frosty gloss inside 12-ft ring.
  if (!muted) {
    const g12 = ctx.createRadialGradient(cx - 28, cy - 32, 12, cx, cy, SHEET.ring12);
    g12.addColorStop(0, 'rgba(96, 165, 250, 0.25)');
    g12.addColorStop(1, 'rgba(15, 35, 72, 0.14)');
    ctx.fillStyle = g12;
    ctx.beginPath();
    ctx.arc(cx, cy, SHEET.ring12, 0, Math.PI * 2);
    ctx.fill();
  }

  // 8-ft ring (Crisp Frosted White).
  ctx.beginPath();
  ctx.arc(cx, cy, SHEET.ring8, 0, Math.PI * 2);
  ctx.fillStyle = '#eff7fd';
  ctx.fill();
  ctx.strokeStyle = 'rgba(30, 64, 124, 0.3)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 4-ft inner ring (Rich Aurora Crimson-Berry — contrasts cleanly with both Teal and Amber stones!).
  ctx.beginPath();
  ctx.arc(cx, cy, SHEET.ring4, 0, Math.PI * 2);
  ctx.fillStyle = muted ? '#a8425e' : '#a62649';
  ctx.fill();
  ctx.strokeStyle = 'rgba(90, 16, 38, 0.45)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Center Button (Bright Snow White + Brass Pin).
  ctx.beginPath();
  ctx.arc(cx, cy, SHEET.button, 0, Math.PI * 2);
  ctx.fillStyle = '#f8fcff';
  ctx.fill();
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.45)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Center pin dot.
  ctx.beginPath();
  ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = '#1e293b';
  ctx.fill();

  // Ring distance labels subtly printed on top vertical axis of the far house.
  if (!muted) {
    ctx.save();
    ctx.font = '700 9.5px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(235, 246, 255, 0.72)';
    ctx.fillText('12 FT', cx, cy - (SHEET.ring12 + SHEET.ring8) * 0.5);
    ctx.fillStyle = 'rgba(30, 64, 124, 0.56)';
    ctx.fillText('8 FT', cx, cy - (SHEET.ring8 + SHEET.ring4) * 0.5);
    ctx.fillStyle = 'rgba(255, 235, 240, 0.75)';
    ctx.fillText('4 FT', cx, cy - (SHEET.ring4 + SHEET.button) * 0.5);
    ctx.restore();
  }
}

function drawCenterIceLogo(ctx, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha = 0.2;

  ctx.strokeStyle = '#1d4f78';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 64, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, Math.PI * 2);
  ctx.stroke();

  // 8-point northern frost star.
  ctx.fillStyle = '#0e7490';
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 4);
    ctx.beginPath();
    ctx.moveTo(0, -44);
    ctx.lineTo(5, -12);
    ctx.lineTo(0, -18);
    ctx.lineTo(-5, -12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.font = '800 13px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#134e6f';
  ctx.fillText('AURORA SHEET', 0, 78);

  ctx.restore();
}

function drawVerticalLine(ctx, x, color, width, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x, -SHEET.halfWidth);
  ctx.lineTo(x, SHEET.halfWidth);
  ctx.stroke();
  ctx.restore();
}

function drawHacks(ctx, x, y) {
  ctx.save();
  for (const offset of [-14, 14]) {
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(x - 10, y + offset - 5, 16, 10, 2);
    ctx.fill();
    ctx.fillStyle = '#475569';
    ctx.fillRect(x - 7, y + offset - 3, 4, 6);
  }
  ctx.restore();
}

function drawDeliveryCurlerShadow(ctx, sx, sy, aimAngle, teamInfo) {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(aimAngle);
  // Subtle silhouette of curler sliding out of hack behind the stone.
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.beginPath();
  ctx.ellipse(-30, 0, 20, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = teamInfo.deep;
  ctx.strokeStyle = teamInfo.bright;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(-28, 0, 13, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Extended throwing arm gripping handle.
  ctx.strokeStyle = teamInfo.primary;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-18, 2);
  ctx.lineTo(-4, 0);
  ctx.stroke();
  ctx.restore();
}

export function drawGraniteStone(ctx, stone, isActive) {
  const r = SHEET.stoneRadius;
  const t = TEAMS[stone.team] ?? TEAMS.player;

  ctx.save();
  ctx.translate(stone.x, stone.y);

  // Soft directional drop shadow on the ice.
  ctx.fillStyle = 'rgba(8, 19, 34, 0.34)';
  ctx.beginPath();
  ctx.arc(3.2, 4.2, r * 1.03, 0, Math.PI * 2);
  ctx.fill();

  // Active stone subtle focus halo.
  if (isActive) {
    ctx.strokeStyle = t.glow;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(0, 0, r + 4.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Outer machined granite striking band (light bevel).
  const bodyGrad = ctx.createRadialGradient(-r * 0.32, -r * 0.32, r * 0.15, 0, 0, r);
  bodyGrad.addColorStop(0, t.graniteLight);
  bodyGrad.addColorStop(0.62, t.graniteMid);
  bodyGrad.addColorStop(1, t.graniteDark);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  // Crisp outer rim stroke for high readability over navy, white, and berry rings.
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Rotating granite speckle band and polished team collar.
  ctx.save();
  ctx.rotate(stone.angle || 0);

  // Subtle granite mineral flecks that visually show rotation as the stone curls!
  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + 0.25;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * (r * 0.8), Math.sin(a) * (r * 0.8), 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Vivid team color shoulder band (bold, clean, instantly legible when shrunk!).
  const bandGrad = ctx.createRadialGradient(-3, -3, 1, 0, 0, r * 0.72);
  bandGrad.addColorStop(0, t.bright);
  bandGrad.addColorStop(0.65, t.primary);
  bandGrad.addColorStop(1, t.deep);
  ctx.fillStyle = bandGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.69, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Inner polished granite cap ring.
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
  ctx.fill();

  // Classic curling goose-neck handle (3D shadow + sculpted top grip showing exact spin angle!).
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.roundRect(-3.2, -3.5, r * 0.88, 7.6, 3.6);
  ctx.fill();

  ctx.fillStyle = t.handleTop;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.roundRect(-4.5, -4.4, r * 0.86, 7.2, 3.5);
  ctx.fill();
  ctx.stroke();

  // Center bolt cap.
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(-1, -0.8, 2.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Non-rotating overhead specular ice-rink gleam.
  const gleam = ctx.createRadialGradient(-r * 0.35, -r * 0.38, 1, -r * 0.28, -r * 0.3, r * 0.55);
  gleam.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
  gleam.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = gleam;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.94, 0, Math.PI * 2);
  ctx.fill();

  // Collision energy flash overlay.
  if (stone.flash > 0.02) {
    ctx.fillStyle = `rgba(255, 255, 255, ${stone.flash * 0.65})`;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawTrajectoryPreview(ctx, state, timeSec) {
  const pred = state.prediction;
  if (!pred || !pred.path || pred.path.length < 2) return;

  ctx.save();

  // Faint swept-carry comparison curve (shows how sweeping holds line straighter & carries further!).
  if (state.sweptPrediction && state.sweptPrediction.path.length > 2) {
    const sp = state.sweptPrediction.path;
    ctx.strokeStyle = 'rgba(103, 243, 255, 0.34)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.moveTo(sp[0].x, sp[0].y);
    for (let i = 1; i < sp.length; i++) {
      ctx.lineTo(sp[i].x, sp[i].y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Main unswept predicted curved path line.
  const lineColor = pred.hogShort
    ? 'rgba(248, 113, 113, 0.78)'
    : pred.outOfBounds
      ? 'rgba(251, 146, 60, 0.8)'
      : 'rgba(14, 212, 230, 0.88)';

  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(pred.path[0].x, pred.path[0].y);
  for (let i = 1; i < pred.path.length; i++) {
    ctx.lineTo(pred.path[i].x, pred.path[i].y);
  }
  ctx.stroke();

  // Animated tapered trajectory dots along predicted curve.
  const pulseOffset = (timeSec * 3.5) % 1;
  for (let i = 2; i < pred.path.length; i += 2) {
    const p = pred.path[i];
    const ratio = i / pred.path.length;
    const dotR = 2.5 + (1 - ratio * 0.35) * 2.2 + Math.sin(ratio * 12 - pulseOffset * Math.PI * 2) * 0.5;
    ctx.fillStyle = pred.hogShort ? '#fca5a5' : '#e0faff';
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1.8, dotR), 0, Math.PI * 2);
    ctx.fill();
  }

  // Ghost landing ring at predicted stop/impact point.
  const endPt = pred.path[pred.path.length - 1];
  ctx.strokeStyle = pred.hogShort ? '#ef4444' : pred.firstImpact ? '#fde047' : '#22d3ee';
  ctx.lineWidth = 2.6;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.arc(endPt.x, endPt.y, SHEET.stoneRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = pred.hogShort
    ? 'rgba(239, 68, 68, 0.18)'
    : pred.firstImpact
      ? 'rgba(253, 224, 71, 0.22)'
      : 'rgba(14, 212, 230, 0.16)';
  ctx.beginPath();
  ctx.arc(endPt.x, endPt.y, SHEET.stoneRadius, 0, Math.PI * 2);
  ctx.fill();

  // If shot hits another stone, draw target deflection vector arrow!
  if (pred.targetDeflection) {
    const d = pred.targetDeflection;
    const len = Math.min(95, Math.max(32, d.speed * 0.28));
    const tx = d.x + d.ux * len;
    const ty = d.y + d.uy * len;
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(d.x, d.y);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    const ang = Math.atan2(d.uy, d.ux);
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx - Math.cos(ang - 0.45) * 11, ty - Math.sin(ang - 0.45) * 11);
    ctx.lineTo(tx - Math.cos(ang + 0.45) * 11, ty - Math.sin(ang + 0.45) * 11);
    ctx.closePath();
    ctx.fill();
  }

  // Draw skip's aiming broom target marker at the landing zone!
  drawSkipTargetBroom(ctx, endPt.x, endPt.y, pred.hogShort ? '#f87171' : '#67f3ff', timeSec);

  ctx.restore();
}

function drawSkipTargetBroom(ctx, x, y, color, timeSec) {
  const pulse = 1 + Math.sin(timeSec * 6) * 0.12;
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.arc(0, 0, 7 * pulse, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-10, 0);
  ctx.lineTo(10, 0);
  ctx.moveTo(0, -10);
  ctx.lineTo(0, 10);
  ctx.stroke();
  ctx.restore();
}

function drawCountingHighlights(ctx, countingEntries, ceremonial, timeSec) {
  ctx.save();
  const pulse = 1 + Math.sin(timeSec * 5.2) * 0.08;
  countingEntries.forEach((entry, idx) => {
    const s = entry.stone;
    if (!s || !s.active) return;

    const ringR = SHEET.stoneRadius + (ceremonial ? 8 * pulse : 5);
    ctx.strokeStyle = ceremonial ? '#fde047' : 'rgba(253, 224, 71, 0.72)';
    ctx.lineWidth = ceremonial ? 3.8 : 2.2;
    ctx.beginPath();
    ctx.arc(s.x, s.y, ringR, 0, Math.PI * 2);
    ctx.stroke();

    if (ceremonial) {
      ctx.fillStyle = 'rgba(253, 224, 71, 0.22)';
      ctx.beginPath();
      ctx.arc(s.x, s.y, ringR, 0, Math.PI * 2);
      ctx.fill();

      // Score callout tag (+1, +2, ...) above each counting stone!
      const tagX = s.x;
      const tagY = s.y - SHEET.stoneRadius - 18;
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(tagX - 16, tagY - 10, 32, 20, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.font = '800 12px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`+${idx + 1}`, tagX, tagY + 0.5);
    }
  });
  ctx.restore();
}
