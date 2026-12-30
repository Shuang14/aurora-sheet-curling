// Championship curling scoreboard HUD, weight/curl control bar, title screen, end-by-end scoring ceremony, final results, pause/help overlays, and hit-tested buttons.

import {
  VIEW_WIDTH,
  VIEW_HEIGHT,
  TEAMS,
  DIFFICULTIES,
  MATCH_END_OPTIONS,
  WEIGHT_ZONES,
  STONES_PER_TEAM,
  getWeightZone,
} from './constants.js';
import { distPixelsToFeet, isFgzActive } from './match-rules.js';

export function createHudState() {
  return {
    buttons: [], // Interactive hit rects populated every draw frame: [{ id, x, y, w, h, data }]
    hoveredId: null,
    banner: null, // { title, subtitle, kind, timer, maxTimer }
  };
}

export function showBanner(hud, { title, subtitle = '', kind = 'info', duration = 2.6 }) {
  hud.banner = {
    title,
    subtitle,
    kind,
    timer: duration,
    maxTimer: duration,
  };
}

export function updateHud(hud, dt) {
  if (hud.banner) {
    hud.banner.timer -= dt;
    if (hud.banner.timer <= 0) {
      hud.banner = null;
    }
  }
}

export function hitTestHud(hud, sx, sy) {
  for (let i = hud.buttons.length - 1; i >= 0; i--) {
    const b = hud.buttons[i];
    if (sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h) {
      return b;
    }
  }
  return null;
}

function registerButton(hud, id, x, y, w, h, data = null) {
  hud.buttons.push({ id, x, y, w, h, data });
}

export function renderHud(ctx, hud, state, timeSec) {
  hud.buttons.length = 0;

  if (state.phase === 'title') {
    drawTitleOverlay(ctx, hud, state, timeSec);
    return;
  }

  // Always-on Championship Top Scoreboard HUD (END, HAMMER, SCORE, remaining stones, turn).
  drawTopScoreboard(ctx, hud, state, timeSec);

  // Bottom control bar during active play.
  if (
    state.phase === 'aiming' ||
    state.phase === 'charging' ||
    state.phase === 'delivering' ||
    state.phase === 'sliding' ||
    state.phase === 'ai_thinking'
  ) {
    drawBottomControlBar(ctx, hud, state, timeSec);
  }

  // Dramatic callout banner (HAMMER, STEAL, FGZ, HOG LINE, EXTRA END).
  if (hud.banner && state.phase !== 'end_scoring' && state.phase !== 'match_over') {
    drawDramaBanner(ctx, hud.banner);
  }

  // End-of-end scoring ceremony card (positioned on left so the highlighted house stays visible on the right!).
  if (state.phase === 'end_scoring' && state.lastEndResult) {
    drawEndScoringCard(ctx, hud, state);
  }

  // Final match result scoreboard card.
  if (state.phase === 'match_over') {
    drawFinalMatchCard(ctx, hud, state);
  }

  // Help or Pause modal overlays.
  if (state.showHelp) {
    drawHelpModal(ctx, hud);
  } else if (state.paused) {
    drawPauseModal(ctx, hud);
  }
}

function drawTopScoreboard(ctx, hud, state, timeSec) {
  const m = state.match;
  const barH = 74;

  // Frosted dark championship scoreboard bar.
  const barGrad = ctx.createLinearGradient(0, 0, 0, barH);
  barGrad.addColorStop(0, 'rgba(7, 15, 28, 0.96)');
  barGrad.addColorStop(1, 'rgba(13, 25, 44, 0.92)');
  ctx.fillStyle = barGrad;
  ctx.fillRect(0, 0, VIEW_WIDTH, barH);

  // Aurora highlight hairline under scoreboard.
  const lineGrad = ctx.createLinearGradient(0, 0, VIEW_WIDTH, 0);
  lineGrad.addColorStop(0, '#0ed4e6');
  lineGrad.addColorStop(0.5, '#7c5cff');
  lineGrad.addColorStop(1, '#f9631c');
  ctx.fillStyle = lineGrad;
  ctx.fillRect(0, barH - 2, VIEW_WIDTH, 2);

  // ---- FAR-LEFT CLUB CREST ----
  ctx.fillStyle = 'rgba(15, 29, 52, 0.9)';
  ctx.strokeStyle = 'rgba(14, 212, 230, 0.38)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(12, 8, 102, 56, 10);
  ctx.fill();
  ctx.stroke();
  ctx.font = '900 13px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#67f3ff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('AURORA', 63, 27);
  ctx.font = '800 10.5px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#fde68a';
  ctx.fillText('SHEET A', 63, 46);

  // ---- LEFT TEAM BLOCK: PLAYER (GLACIER TEAL) ----
  const pActive = m.currentTurn === 'player' && state.phase !== 'end_scoring' && state.phase !== 'match_over';
  drawTeamScoreBlock(ctx, {
    x: 122,
    y: 8,
    w: 390,
    h: 56,
    team: TEAMS.player,
    label: 'GLACIER · YOU',
    score: m.scores.player,
    stonesLeft: m.stonesRemaining.player,
    hasHammer: m.hammer === 'player',
    isTurn: pActive,
    alignRight: false,
    timeSec,
  });

  // ---- CENTER BLOCK: END NUMBER, TURN & FGZ BADGE ----
  const cx = VIEW_WIDTH * 0.5;
  ctx.fillStyle = 'rgba(20, 36, 62, 0.94)';
  ctx.strokeStyle = 'rgba(148, 197, 232, 0.36)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(cx - 118, 7, 236, 58, 10);
  ctx.fill();
  ctx.stroke();

  const endText = m.isExtraEnd ? `EXTRA END` : `END ${m.currentEnd} OF ${m.totalEnds}`;
  ctx.font = '900 20px "Trebuchet MS", sans-serif';
  ctx.fillStyle = m.isExtraEnd ? '#fde047' : '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(endText, cx, 25);

  // Turn status pill inside center block.
  let turnLabel = 'YOUR SHOT';
  let turnColor = TEAMS.player.bright;
  if (state.phase === 'sliding' && state.activeStone?.team === 'player') {
    turnLabel = state.isSweeping ? 'SWEEPING HARD!' : 'SLIDING · SWEEP [SPACE]';
    turnColor = state.isSweeping ? '#fde047' : '#67f3ff';
  } else if (state.phase === 'ai_thinking' || (state.phase === 'sliding' && state.activeStone?.team === 'ai')) {
    turnLabel = state.isSweeping ? 'EMBER SWEEPING!' : `EMBER AI (${DIFFICULTIES[m.difficulty].label})`;
    turnColor = TEAMS.ai.bright;
  } else if (state.phase === 'end_scoring') {
    turnLabel = 'END COMPLETE · SCORING';
    turnColor = '#fde047';
  } else if (state.phase === 'match_over') {
    turnLabel = 'FINAL RESULT';
    turnColor = '#fde047';
  } else if (m.currentTurn === 'ai') {
    turnLabel = 'EMBER AI TURN';
    turnColor = TEAMS.ai.bright;
  }

  ctx.font = '800 11.5px "Trebuchet MS", sans-serif';
  ctx.fillStyle = turnColor;
  ctx.fillText(turnLabel, cx, 49);

  // Compact FGZ badge tucked cleanly below center block when 5-rock rule is active.
  if (isFgzActive(m) && state.phase !== 'end_scoring' && state.phase !== 'match_over') {
    ctx.fillStyle = 'rgba(14, 165, 233, 0.28)';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(cx - 52, barH + 5, 104, 19, 9);
    ctx.fill();
    ctx.stroke();
    ctx.font = '800 10.5px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#bae6fd';
    ctx.fillText('FGZ · 5-ROCK', cx, barH + 15);
  }

  // ---- RIGHT TEAM BLOCK: AI (EMBER AMBER-RED) ----
  const aiActive = m.currentTurn === 'ai' && state.phase !== 'end_scoring' && state.phase !== 'match_over';
  drawTeamScoreBlock(ctx, {
    x: 768,
    y: 8,
    w: 390,
    h: 56,
    team: TEAMS.ai,
    label: `EMBER · ${DIFFICULTIES[m.difficulty].label}`,
    score: m.scores.ai,
    stonesLeft: m.stonesRemaining.ai,
    hasHammer: m.hammer === 'ai',
    isTurn: aiActive,
    alignRight: true,
    timeSec,
  });

  // ---- FAR-RIGHT 2x2 UTILITY BUTTON GRID ----
  const btnSpecs = [
    { id: 'btn_mute', label: state.muted ? 'MUTE' : 'SFX', active: !state.muted, col: 0, row: 0 },
    { id: 'btn_cam', label: state.cameraMode === 'auto' ? 'AUTO' : state.cameraMode === 'house' ? 'ZOOM' : 'FULL', active: state.cameraMode !== 'auto', col: 1, row: 0 },
    { id: 'btn_help', label: 'HELP', active: state.showHelp, col: 0, row: 1 },
    { id: 'btn_pause', label: 'II', active: state.paused, col: 1, row: 1 },
  ];
  const gridX = 1166;
  const gridY = 8;
  const bw = 48;
  const bh = 25;
  for (const spec of btnSpecs) {
    const bx = gridX + spec.col * (bw + 6);
    const by = gridY + spec.row * (bh + 6);
    const hovered = hud.hoveredId === spec.id;
    ctx.fillStyle = hovered ? 'rgba(56, 189, 248, 0.28)' : spec.active ? 'rgba(30, 58, 95, 0.9)' : 'rgba(15, 23, 42, 0.85)';
    ctx.strokeStyle = hovered ? '#67f3ff' : 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 6);
    ctx.fill();
    ctx.stroke();

    ctx.font = '800 10px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#e2e8f0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(spec.label, bx + bw * 0.5, by + bh * 0.5 + 0.5);

    registerButton(hud, spec.id, bx, by, bw, bh);
  }
}

function drawTeamScoreBlock(ctx, { x, y, w, h, team, label, score, stonesLeft, hasHammer, isTurn, alignRight, timeSec }) {
  ctx.save();
  ctx.fillStyle = isTurn ? 'rgba(22, 42, 70, 0.92)' : 'rgba(15, 27, 46, 0.72)';
  ctx.strokeStyle = isTurn ? team.bright : 'rgba(148, 163, 184, 0.24)';
  ctx.lineWidth = isTurn ? 2 : 1.2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();

  // Score box placed toward the center scoreboard for classic curling readability!
  const scoreBoxW = 60;
  const scoreBoxX = alignRight ? x + 8 : x + w - scoreBoxW - 8;
  ctx.fillStyle = '#07111f';
  ctx.strokeStyle = team.primary;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(scoreBoxX, y + 6, scoreBoxW, h - 12, 8);
  ctx.fill();
  ctx.stroke();

  ctx.font = '900 32px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(score), scoreBoxX + scoreBoxW * 0.5, y + h * 0.5 + 1);

  // Team badge + label + Hammer indicator.
  const infoX = alignRight ? scoreBoxX + scoreBoxW + 14 : x + 14;
  const infoW = w - scoreBoxW - 30;

  // Mini granite stone icon.
  const iconX = alignRight ? x + w - 24 : infoX + 12;
  ctx.fillStyle = team.graniteMid;
  ctx.beginPath();
  ctx.arc(iconX, y + 18, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = team.primary;
  ctx.beginPath();
  ctx.arc(iconX, y + 18, 6.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '900 15px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = alignRight ? 'right' : 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, alignRight ? iconX - 16 : iconX + 16, y + 18);

  // HAMMER GOLD BADGE (bold & crisp so judges & players immediately see who holds last stone!).
  if (hasHammer) {
    const pulse = 0.85 + Math.sin(timeSec * 4) * 0.15;
    const badgeW = 88;
    const badgeX = alignRight ? infoX : scoreBoxX - badgeW - 10;
    ctx.fillStyle = `rgba(245, 158, 11, ${0.22 * pulse + 0.12})`;
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(badgeX, y + 7, badgeW, 22, 6);
    ctx.fill();
    ctx.stroke();

    // Drawn curling hammer icon.
    drawHammerIcon(ctx, badgeX + 14, y + 18, '#fde047');

    ctx.font = '900 11px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#fef08a';
    ctx.textAlign = 'left';
    ctx.fillText('HAMMER', badgeX + 25, y + 18.5);
  }

  // Remaining stones dots row (8 slots per team).
  const dotsStartX = alignRight ? x + w - 18 : infoX + 6;
  const dir = alignRight ? -1 : 1;
  for (let i = 0; i < STONES_PER_TEAM; i++) {
    const cx = dotsStartX + dir * (i * 16);
    const cy = y + 41;
    const filled = i < stonesLeft;
    ctx.beginPath();
    ctx.arc(cx, cy, 5.2, 0, Math.PI * 2);
    if (filled) {
      ctx.fillStyle = team.primary;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.1;
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(100, 116, 139, 0.25)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  ctx.font = '700 11px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = alignRight ? 'left' : 'right';
  ctx.fillText(`${stonesLeft} LEFT`, alignRight ? infoX : infoX + infoW, y + 41.5);

  ctx.restore();
}

function drawHammerIcon(ctx, cx, cy, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.55);
  ctx.fillStyle = color;
  ctx.fillRect(-1.4, -2, 2.8, 9);
  ctx.fillRect(-6, -6.5, 12, 5);
  ctx.restore();
}

function drawBottomControlBar(ctx, hud, state, timeSec) {
  const barH = 66;
  const barY = VIEW_HEIGHT - barH;

  ctx.fillStyle = 'rgba(7, 15, 28, 0.93)';
  ctx.fillRect(0, barY, VIEW_WIDTH, barH);
  ctx.fillStyle = 'rgba(148, 197, 232, 0.22)';
  ctx.fillRect(0, barY, VIEW_WIDTH, 1.5);

  // ---- LEFT: CURL / HANDLE DIAL ----
  const curlVal = state.controls.curl;
  const curlX = 22;
  const curlY = barY + 10;
  ctx.fillStyle = 'rgba(15, 28, 48, 0.9)';
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.roundRect(curlX, curlY, 274, 46, 8);
  ctx.fill();
  ctx.stroke();

  const isInTurn = curlVal >= 0;
  ctx.font = '800 11px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('CURL [Q/E or A/D]', curlX + 12, curlY + 14);

  ctx.font = '900 14px "Trebuchet MS", sans-serif';
  ctx.fillStyle = isInTurn ? '#38bdf8' : '#2dd4bf';
  const curlPct = Math.round(Math.abs(curlVal) * 100);
  ctx.fillText(`${isInTurn ? 'IN-TURN ↻' : 'OUT-TURN ↺'} ${curlPct}%`, curlX + 12, curlY + 33);

  // Curl flip buttons (- / FLIP / +).
  const cBtns = [
    { id: 'btn_curl_left', text: '↺', x: curlX + 166, w: 30 },
    { id: 'btn_curl_flip', text: 'FLIP', x: curlX + 200, w: 36 },
    { id: 'btn_curl_right', text: '↻', x: curlX + 240, w: 28 },
  ];
  for (const cb of cBtns) {
    const hov = hud.hoveredId === cb.id;
    ctx.fillStyle = hov ? 'rgba(56, 189, 248, 0.35)' : 'rgba(30, 58, 95, 0.85)';
    ctx.strokeStyle = hov ? '#67f3ff' : 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(cb.x, curlY + 10, cb.w, 26, 6);
    ctx.fill();
    ctx.stroke();
    ctx.font = '800 12px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.fillText(cb.text, cb.x + cb.w * 0.5, curlY + 23.5);
    registerButton(hud, cb.id, cb.x, curlY + 10, cb.w, 26);
  }

  // ---- CENTER: WEIGHT METER OR SWEEP BAR ----
  const meterX = 324;
  const meterW = 632;
  const meterY = barY + 10;

  if (state.phase === 'sliding' && state.activeStone) {
    const isPlayerStone = state.activeStone.team === 'player';
    ctx.fillStyle = 'rgba(15, 28, 48, 0.92)';
    ctx.strokeStyle = state.isSweeping ? '#fde047' : 'rgba(56, 189, 248, 0.4)';
    ctx.lineWidth = state.isSweeping ? 2.2 : 1.3;
    ctx.beginPath();
    ctx.roundRect(meterX, meterY, meterW, 46, 8);
    ctx.fill();
    ctx.stroke();

    const speed = Math.hypot(state.activeStone.vx, state.activeStone.vy);
    const speedRatio = Math.min(1, speed / 600);

    // Live stone speed bar.
    ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
    ctx.beginPath();
    ctx.roundRect(meterX + 14, meterY + 24, meterW - 28, 14, 6);
    ctx.fill();

    const barGrad = ctx.createLinearGradient(meterX + 14, 0, meterX + meterW - 14, 0);
    barGrad.addColorStop(0, '#0ea5e9');
    barGrad.addColorStop(0.6, '#22d3ee');
    barGrad.addColorStop(1, state.isSweeping ? '#fde047' : '#67f3ff');
    ctx.fillStyle = barGrad;
    ctx.beginPath();
    ctx.roundRect(meterX + 14, meterY + 24, Math.max(8, (meterW - 28) * speedRatio), 14, 6);
    ctx.fill();

    ctx.font = '900 13px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = state.isSweeping ? '#fef08a' : '#e0f2fe';
    if (isPlayerStone) {
      ctx.fillText(
        state.isSweeping
          ? 'SWEEPING ACTIVE — REDUCING FRICTION & HOLDING LINE!'
          : 'HOLD SPACE OR LEFT MOUSE TO SWEEP (CARRY FURTHER & STRAIGHTEN)',
        meterX + 14,
        meterY + 13
      );
    } else {
      ctx.fillText(
        state.isSweeping
          ? 'EMBER AI SWEEPING ITS STONE · PRESS [F] TO FAST-FORWARD'
          : 'EMBER AI STONE SLIDING · PRESS [F] TO FAST-FORWARD',
        meterX + 14,
        meterY + 13
      );
    }

    // Fast-forward button for AI turn.
    if (!isPlayerStone) {
      const ffx = meterX + meterW - 116;
      const hov = hud.hoveredId === 'btn_ff';
      ctx.fillStyle = state.fastForward ? 'rgba(245, 158, 11, 0.42)' : hov ? 'rgba(56, 189, 248, 0.35)' : 'rgba(30, 58, 95, 0.9)';
      ctx.strokeStyle = state.fastForward ? '#fbbf24' : '#67f3ff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(ffx, meterY + 4, 102, 18, 5);
      ctx.fill();
      ctx.stroke();
      ctx.font = '800 10.5px "Trebuchet MS", sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.fillText(state.fastForward ? 'FAST 2.5x ON' : 'FAST-FWD [F]', ffx + 51, meterY + 13.5);
      registerButton(hud, 'btn_ff', ffx, meterY + 4, 102, 18);
    }
  } else {
    // AIMING / CHARGING WEIGHT METER.
    const power = state.controls.power;
    const zone = getWeightZone(power);

    ctx.fillStyle = 'rgba(15, 28, 48, 0.92)';
    ctx.strokeStyle = state.phase === 'charging' ? '#67f3ff' : 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = state.phase === 'charging' ? 2 : 1.3;
    ctx.beginPath();
    ctx.roundRect(meterX, meterY, meterW, 46, 8);
    ctx.fill();
    ctx.stroke();

    ctx.font = '800 11.5px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(
      state.phase === 'charging'
        ? 'RELEASE MOUSE / SPACE TO DELIVER!'
        : 'AIM WITH MOUSE · HOLD CLICK / SPACE TO SET WEIGHT & DELIVER',
      meterX + 14,
      meterY + 12
    );

    ctx.textAlign = 'right';
    ctx.font = '900 12.5px "Trebuchet MS", sans-serif';
    ctx.fillStyle = zone.color;
    ctx.fillText(`${zone.label} · ${Math.round(power * 100)}%`, meterX + meterW - 14, meterY + 12);

    // Segmented weight bar.
    const trackX = meterX + 14;
    const trackY = meterY + 23;
    const trackW = meterW - 28;
    const trackH = 16;

    for (const z of WEIGHT_ZONES) {
      const zx = trackX + z.min * trackW;
      const zw = (z.max - z.min) * trackW;
      ctx.fillStyle = z.color;
      ctx.globalAlpha = 0.24;
      ctx.fillRect(zx, trackY, zw - 1.5, trackH);
      ctx.globalAlpha = 1;
    }

    // Active filled bar up to current power.
    const fillW = Math.max(3, power * trackW);
    const fillGrad = ctx.createLinearGradient(trackX, 0, trackX + trackW, 0);
    fillGrad.addColorStop(0, '#38bdf8');
    fillGrad.addColorStop(0.45, '#22d3aa');
    fillGrad.addColorStop(0.72, '#f59e0b');
    fillGrad.addColorStop(1, '#ef4444');
    ctx.fillStyle = fillGrad;
    ctx.globalAlpha = state.phase === 'charging' ? 0.85 : 0.65;
    ctx.beginPath();
    ctx.roundRect(trackX, trackY, fillW, trackH, 4);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Crisp zone labels rendered above fill so every curling weight zone stays readable!
    for (const z of WEIGHT_ZONES) {
      const zx = trackX + z.min * trackW;
      const zw = (z.max - z.min) * trackW;
      ctx.font = '800 9.5px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(7, 15, 28, 0.72)';
      ctx.fillText(z.label.split(' ')[0], zx + zw * 0.5 + 0.8, trackY + trackH * 0.5 + 1.3);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(z.label.split(' ')[0], zx + zw * 0.5, trackY + trackH * 0.5 + 0.5);
    }

    // Button-sweet-spot reference notch (45% power = dead center Tee!).
    const teeTickX = trackX + 0.45 * trackW;
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(teeTickX, trackY - 3);
    ctx.lineTo(teeTickX, trackY + trackH + 3);
    ctx.stroke();

    // Live cursor marker handle.
    const knobX = trackX + power * trackW;
    const pulse = state.phase === 'charging' ? 1 + Math.sin(timeSec * 14) * 0.15 : 1;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(knobX - 4.5 * pulse, trackY - 3, 9 * pulse, trackH + 6, 3);
    ctx.fill();
    ctx.stroke();

    // Allow clicking directly on the weight bar to set preview power cleanly.
    registerButton(hud, 'bar_weight', trackX, trackY - 4, trackW, trackH + 8);
  }

  // ---- RIGHT: LIVE HOUSE SITUATION READOUT ----
  const sitX = VIEW_WIDTH - 296;
  const sitY = barY + 10;
  ctx.fillStyle = 'rgba(15, 28, 48, 0.9)';
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.roundRect(sitX, sitY, 274, 46, 8);
  ctx.fill();
  ctx.stroke();

  const evalHouse = state.houseEvaluation;
  ctx.font = '800 11px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'left';
  ctx.fillText('HOUSE SITUATION', sitX + 12, sitY + 14);

  if (evalHouse && evalHouse.scoringTeam) {
    const t = TEAMS[evalHouse.scoringTeam];
    const distFt = distPixelsToFeet(evalHouse.closestDist).toFixed(1);
    ctx.font = '900 15px "Trebuchet MS", sans-serif';
    ctx.fillStyle = t.bright;
    ctx.fillText(`SITTING ${t.name} +${evalHouse.points}`, sitX + 12, sitY + 33);

    ctx.font = '700 12px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.textAlign = 'right';
    ctx.fillText(`${distFt} ft to pin`, sitX + 262, sitY + 33);
  } else {
    ctx.font = '800 14px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText('OPEN HOUSE · NO COUNT', sitX + 12, sitY + 33);
  }
}

function drawDramaBanner(ctx, banner) {
  const progress = Math.min(1, (banner.maxTimer - banner.timer) * 5);
  const fadeOut = Math.min(1, banner.timer * 2.5);
  const alpha = Math.min(progress, fadeOut);

  ctx.save();
  ctx.globalAlpha = Math.max(0, alpha);

  const w = 480;
  const h = banner.subtitle ? 64 : 44;
  const x = (VIEW_WIDTH - w) * 0.5;
  const y = 96;

  const accent =
    banner.kind === 'warning'
      ? '#f59e0b'
      : banner.kind === 'drama'
        ? '#fde047'
        : banner.kind === 'player'
          ? TEAMS.player.bright
          : '#38bdf8';

  ctx.fillStyle = 'rgba(8, 17, 32, 0.92)';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.stroke();

  ctx.font = '900 21px "Trebuchet MS", sans-serif';
  ctx.fillStyle = accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(banner.title, VIEW_WIDTH * 0.5, y + (banner.subtitle ? 23 : h * 0.5));

  if (banner.subtitle) {
    ctx.font = '700 13px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(banner.subtitle, VIEW_WIDTH * 0.5, y + 46);
  }
  ctx.restore();
}

function drawEndScoringCard(ctx, hud, state) {
  const m = state.match;
  const res = state.lastEndResult;
  const rec = res.endRecord;

  // Positioned neatly on the left half so the highlighted counting stones in the house shine clearly on the right!
  const x = 34;
  const y = 104;
  const w = 552;
  const h = 472;

  ctx.save();
  ctx.fillStyle = 'rgba(7, 15, 29, 0.94)';
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 16);
  ctx.fill();
  ctx.stroke();

  // Header strip.
  ctx.font = '800 13px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(rec.isExtra ? 'EXTRA END COMPLETE' : `END ${rec.end} OF ${m.totalEnds} COMPLETE`, x + 26, y + 32);

  let headline = 'BLANK END — 0 POINTS';
  let headColor = '#e2e8f0';
  if (rec.scoringTeam === 'player') {
    headline = rec.isSteal ? `STEAL OF ${rec.points} FOR GLACIER!` : `GLACIER SCORES ${rec.points}!`;
    headColor = TEAMS.player.bright;
  } else if (rec.scoringTeam === 'ai') {
    headline = rec.isSteal ? `EMBER STEALS ${rec.points}!` : `EMBER SCORES ${rec.points}`;
    headColor = TEAMS.ai.bright;
  }

  ctx.font = '900 30px "Trebuchet MS", sans-serif';
  ctx.fillStyle = headColor;
  ctx.fillText(headline, x + 26, y + 68);

  const hammerTeam = TEAMS[rec.nextHammer];
  const hammerReason = rec.isBlank
    ? `Blank end: ${hammerTeam.name} retains the Hammer.`
    : `${hammerTeam.name} takes the Hammer for the next end.`;
  ctx.font = '700 14px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#fde68a';
  ctx.fillText(hammerReason, x + 26, y + 100);

  // End-by-End Curling Club Scoreboard Table.
  drawEndByEndTable(ctx, m, x + 24, y + 126, w - 48, 178);

  // Scoring breakdown summary.
  ctx.fillStyle = 'rgba(15, 29, 52, 0.85)';
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(x + 24, y + 322, w - 48, 66, 10);
  ctx.fill();
  ctx.stroke();

  ctx.font = '800 12px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('HOUSE MEASUREMENT', x + 40, y + 344);
  ctx.font = '700 13.5px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#f8fafc';
  if (rec.scoringTeam) {
    const closestFt = distPixelsToFeet(res.evaluation.closestDist).toFixed(2);
    ctx.fillText(
      `Closest: ${TEAMS[rec.scoringTeam].name} (${closestFt} ft to pin) · ${rec.points} counting stone${rec.points > 1 ? 's' : ''} highlighted`,
      x + 40,
      y + 368
    );
  } else {
    ctx.fillText('No stones in the 12-ft house — blank end retains hammer.', x + 40, y + 368);
  }

  // Primary Action Button: NEXT END or EXTRA END!
  const btnLabel = res.needsExtraEnd ? 'PLAY EXTRA END!' : `START END ${m.currentEnd + 1}`;
  drawPrimaryButton(ctx, hud, 'btn_next_end', btnLabel, x + 24, y + 404, 280, 48, '#0ed4e6');
  drawSecondaryButton(ctx, hud, 'btn_restart_match', 'RESTART MATCH', x + 320, y + 404, 208, 48);

  ctx.restore();
}

function drawFinalMatchCard(ctx, hud, state) {
  const m = state.match;
  const playerWon = m.winner === 'player';

  const w = 680;
  const h = 506;
  const x = (VIEW_WIDTH - w) * 0.5;
  const y = 104;

  ctx.save();
  ctx.fillStyle = 'rgba(4, 10, 20, 0.56)';
  ctx.fillRect(0, 74, VIEW_WIDTH, VIEW_HEIGHT - 74);

  ctx.fillStyle = 'rgba(7, 15, 29, 0.96)';
  ctx.strokeStyle = playerWon ? TEAMS.player.bright : TEAMS.ai.bright;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 18);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 14px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#fbbf24';
  ctx.fillText('AURORA SHEET · CHAMPIONSHIP FINAL', VIEW_WIDTH * 0.5, y + 34);

  ctx.font = '900 38px "Trebuchet MS", sans-serif';
  ctx.fillStyle = playerWon ? TEAMS.player.bright : TEAMS.ai.bright;
  ctx.fillText(playerWon ? 'GLACIER WINS THE MATCH!' : 'EMBER AI TAKES THE SHEET', VIEW_WIDTH * 0.5, y + 76);

  ctx.font = '800 20px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(
    `FINAL SCORE: GLACIER ${m.scores.player}  —  ${m.scores.ai} EMBER  (${DIFFICULTIES[m.difficulty].label})`,
    VIEW_WIDTH * 0.5,
    y + 114
  );

  // Full End-by-End Championship Scoreboard Table.
  drawEndByEndTable(ctx, m, x + 30, y + 144, w - 60, 186);

  // Match Stats Strip.
  const stats = [
    { label: 'YOUR DRAWS IN HOUSE', value: String(m.stats.playerDraws) },
    { label: 'YOUR TAKE-OUTS', value: String(m.stats.playerTakeouts) },
    { label: 'YOUR STEALS', value: String(m.stats.playerSteals) },
    { label: 'ENDS PLAYED', value: String(m.endHistory.length) },
  ];
  const statW = (w - 60 - 36) / 4;
  stats.forEach((st, idx) => {
    const sx = x + 30 + idx * (statW + 12);
    const sy = y + 348;
    ctx.fillStyle = 'rgba(15, 29, 52, 0.88)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(sx, sy, statW, 68, 10);
    ctx.fill();
    ctx.stroke();

    ctx.font = '900 26px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.fillText(st.value, sx + statW * 0.5, sy + 27);

    ctx.font = '700 10.5px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(st.label, sx + statW * 0.5, sy + 52);
  });

  drawPrimaryButton(ctx, hud, 'btn_restart_match', 'PLAY AGAIN', x + 132, y + 436, 204, 48, '#0ed4e6');
  drawSecondaryButton(ctx, hud, 'btn_to_title', 'MAIN MENU', x + 354, y + 436, 194, 48);

  ctx.restore();
}

function drawEndByEndTable(ctx, match, x, y, w, h) {
  const numCols = Math.max(match.totalEnds, match.endHistory.length);
  const teamColW = 148;
  const totalColW = 68;
  const endColW = (w - teamColW - totalColW) / numCols;

  ctx.save();
  ctx.fillStyle = 'rgba(12, 23, 42, 0.95)';
  ctx.strokeStyle = 'rgba(148, 197, 232, 0.32)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();

  const headerH = 44;
  const rowH = (h - headerH) / 2;

  // Header row background.
  ctx.fillStyle = 'rgba(30, 52, 86, 0.72)';
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 1, w - 2, headerH, [9, 9, 0, 0]);
  ctx.fill();

  ctx.font = '800 12.5px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#cbd5e1';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('TEAM', x + 16, y + headerH * 0.5);

  ctx.textAlign = 'center';
  for (let i = 0; i < numCols; i++) {
    const colX = x + teamColW + i * endColW;
    const isExtra = i >= match.totalEnds;
    ctx.fillStyle = isExtra ? '#fde047' : '#cbd5e1';
    ctx.fillText(isExtra ? 'EX' : `${i + 1}`, colX + endColW * 0.5, y + headerH * 0.5);
  }
  ctx.fillStyle = '#fde047';
  ctx.fillText('TOTAL', x + w - totalColW * 0.5, y + headerH * 0.5);

  // Horizontal row dividers.
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y + headerH);
  ctx.lineTo(x + w, y + headerH);
  ctx.moveTo(x, y + headerH + rowH);
  ctx.lineTo(x + w, y + headerH + rowH);
  ctx.stroke();

  // Vertical column dividers.
  ctx.beginPath();
  ctx.moveTo(x + teamColW, y);
  ctx.lineTo(x + teamColW, y + h);
  for (let i = 1; i <= numCols; i++) {
    const vx = x + teamColW + i * endColW;
    ctx.moveTo(vx, y);
    ctx.lineTo(vx, y + h);
  }
  ctx.stroke();

  // Team rows.
  const rows = [
    { key: 'player', team: TEAMS.player, total: match.scores.player },
    { key: 'ai', team: TEAMS.ai, total: match.scores.ai },
  ];

  rows.forEach((row, rIdx) => {
    const ry = y + headerH + rIdx * rowH;
    const midY = ry + rowH * 0.5;

    // Color dot + name + hammer badge.
    ctx.fillStyle = row.team.primary;
    ctx.beginPath();
    ctx.arc(x + 22, midY, 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '900 15px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'left';
    ctx.fillText(row.team.name, x + 36, midY);

    if (match.hammer === row.key && !match.matchComplete) {
      drawHammerIcon(ctx, x + teamColW - 18, midY, '#fde047');
    }

    // End scores.
    ctx.textAlign = 'center';
    for (let i = 0; i < numCols; i++) {
      const colCenter = x + teamColW + i * endColW + endColW * 0.5;
      const rec = match.endHistory[i];
      if (!rec) {
        ctx.font = '700 15px "Trebuchet MS", sans-serif';
        ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.fillText('·', colCenter, midY);
      } else {
        const val = rec[row.key];
        if (val > 0) {
          ctx.fillStyle = row.key === 'player' ? 'rgba(14, 212, 230, 0.22)' : 'rgba(249, 99, 28, 0.22)';
          ctx.fillRect(x + teamColW + i * endColW + 2, ry + 2, endColW - 4, rowH - 4);
        }
        ctx.font = val > 0 ? '900 20px "Trebuchet MS", sans-serif' : '700 16px "Trebuchet MS", sans-serif';
        ctx.fillStyle = val > 0 ? row.team.bright : '#64748b';
        ctx.fillText(String(val), colCenter, midY);
      }
    }

    // Total score cell.
    ctx.fillStyle = 'rgba(251, 191, 36, 0.08)';
    ctx.fillRect(x + w - totalColW + 1, ry + 1, totalColW - 2, rowH - 2);
    ctx.font = '900 24px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(row.total), x + w - totalColW * 0.5, midY);
  });

  ctx.restore();
}

function drawTitleOverlay(ctx, hud, state, timeSec) {
  ctx.save();
  // Soft dark veil over the live animated aurora rink background.
  const veil = ctx.createLinearGradient(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  veil.addColorStop(0, 'rgba(6, 13, 25, 0.88)');
  veil.addColorStop(0.58, 'rgba(8, 18, 34, 0.72)');
  veil.addColorStop(1, 'rgba(6, 13, 25, 0.45)');
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

  const cardX = 58;
  const cardY = 56;
  const cardW = 610;
  const cardH = 608;

  ctx.fillStyle = 'rgba(7, 16, 31, 0.92)';
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 18);
  ctx.fill();
  ctx.stroke();

  // Aurora title badge.
  ctx.font = '800 13px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#22d3aa';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('NORTHERN CHAMPIONSHIP CURLING', cardX + 34, cardY + 38);

  const titleGrad = ctx.createLinearGradient(cardX + 34, cardY + 56, cardX + 460, cardY + 122);
  titleGrad.addColorStop(0, '#ffffff');
  titleGrad.addColorStop(0.55, '#67f3ff');
  titleGrad.addColorStop(1, '#fb923c');
  ctx.font = '900 48px "Trebuchet MS", sans-serif';
  ctx.fillStyle = titleGrad;
  ctx.fillText('AURORA SHEET', cardX + 34, cardY + 84);

  ctx.font = '800 21px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#fde68a';
  ctx.fillText('HAMMER & FROST', cardX + 36, cardY + 126);

  // Match Length selector (2 / 4 / 6 Ends).
  ctx.font = '800 12.5px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('MATCH LENGTH', cardX + 34, cardY + 174);

  MATCH_END_OPTIONS.forEach((ends, idx) => {
    const bx = cardX + 34 + idx * 182;
    const by = cardY + 190;
    const selected = state.selectedEnds === ends;
    const hov = hud.hoveredId === `opt_ends_${ends}`;
    ctx.fillStyle = selected ? 'rgba(14, 212, 230, 0.24)' : hov ? 'rgba(30, 58, 95, 0.85)' : 'rgba(15, 29, 52, 0.85)';
    ctx.strokeStyle = selected ? '#22d3ee' : 'rgba(148, 163, 184, 0.3)';
    ctx.lineWidth = selected ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.roundRect(bx, by, 168, 44, 10);
    ctx.fill();
    ctx.stroke();

    ctx.font = '900 16px "Trebuchet MS", sans-serif';
    ctx.fillStyle = selected ? '#ffffff' : '#cbd5e1';
    ctx.textAlign = 'center';
    ctx.fillText(`${ends} ENDS`, bx + 84, by + 22.5);
    registerButton(hud, `opt_ends_${ends}`, bx, by, 168, 44, ends);
  });

  // AI Difficulty selector (CLUB / PRO / OLYMPIC).
  ctx.textAlign = 'left';
  ctx.font = '800 12.5px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('AI SKIP DIFFICULTY', cardX + 34, cardY + 262);

  const diffs = ['club', 'pro', 'olympic'];
  diffs.forEach((diffKey, idx) => {
    const d = DIFFICULTIES[diffKey];
    const bx = cardX + 34 + idx * 182;
    const by = cardY + 278;
    const selected = state.selectedDifficulty === diffKey;
    const hov = hud.hoveredId === `opt_diff_${diffKey}`;
    ctx.fillStyle = selected ? 'rgba(249, 99, 28, 0.24)' : hov ? 'rgba(30, 58, 95, 0.85)' : 'rgba(15, 29, 52, 0.85)';
    ctx.strokeStyle = selected ? '#fb923c' : 'rgba(148, 163, 184, 0.3)';
    ctx.lineWidth = selected ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.roundRect(bx, by, 168, 56, 10);
    ctx.fill();
    ctx.stroke();

    ctx.font = '900 15px "Trebuchet MS", sans-serif';
    ctx.fillStyle = selected ? '#ffffff' : '#cbd5e1';
    ctx.textAlign = 'center';
    ctx.fillText(d.label, bx + 84, by + 20);
    ctx.font = '600 10.5px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(d.desc.split(',')[0], bx + 84, by + 40);
    registerButton(hud, `opt_diff_${diffKey}`, bx, by, 168, 56, diffKey);
  });

  // Compact How-to-Play box.
  ctx.fillStyle = 'rgba(12, 24, 44, 0.88)';
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(cardX + 34, cardY + 354, cardW - 68, 152, 12);
  ctx.fill();
  ctx.stroke();

  const tips = [
    ['AIM & LINE', 'Move mouse (or W/S) to aim — watch the live curled trajectory'],
    ['HANDLE CURL', 'Press Q/E or A/D to bend In-Turn (↻) or Out-Turn (↺)'],
    ['WEIGHT & SHOT', 'Hold Left Click or Space to charge weight, release to deliver'],
    ['SWEEP ICE', 'Hold Space or Left Click while sliding to melt frost & hold line'],
    ['RULES', '8 stones/team, Hammer passes to non-scorer, 5-rock Free Guard Zone'],
  ];
  ctx.textAlign = 'left';
  tips.forEach(([k, v], i) => {
    const ty = cardY + 376 + i * 26;
    ctx.font = '900 11.5px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#67f3ff';
    ctx.fillText(k, cardX + 50, ty);
    ctx.font = '600 12.5px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(v, cardX + 162, ty);
  });

  // Pulsing Start Match CTA button.
  const glow = 0.85 + Math.sin(timeSec * 4) * 0.15;
  drawPrimaryButton(ctx, hud, 'btn_start_match', 'STEP ONTO THE ICE · PLAY MATCH', cardX + 34, cardY + 528, cardW - 68, 54, `rgba(14, 212, 230, ${glow})`);

  ctx.restore();
}

function drawHelpModal(ctx, hud) {
  drawModalFrame(ctx, hud, 'HOW TO PLAY · AURORA SHEET', 'btn_close_help', (x, y, w) => {
    const lines = [
      ['Aiming', 'Move your mouse across the sheet (or press Up/Down / W/S) to steer the delivery line.'],
      ['Curl Handle', 'Use Q/E, A/D, mouse wheel, or Tab/C to set In-Turn (clockwise) or Out-Turn (counter-clockwise).'],
      ['Set Weight', 'Hold Left Mouse or Space to build weight (Guard / Draw / Tee / Hit / Peel), then release to deliver.'],
      ['Sweeping', 'While your stone slides down the ice, hold Space or Left Mouse to sweep — melts frost, carries further, and straightens curl!'],
      ['Free Guard Zone', 'On the first 5 stones of each end, opponent stones resting in the Free Guard Zone (between far hog line and house) cannot be removed from play.'],
      ['Hog Line & Bounds', 'Stones touching side boards or crossing the backline are removed. Stones failing to clear the far hog line (without hitting another stone) are removed.'],
      ['Hammer & Scoring', 'Only the team with the stone closest to the button scores (1 point per stone closer than the opponent’s closest). Scoring team gives up Hammer; blank ends keep Hammer.'],
      ['Shortcuts', 'Z: Camera view · F: Fast-forward AI · M: Mute · P/Esc: Pause · H: Toggle this guide.'],
    ];
    let cy = y + 72;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    for (const [k, v] of lines) {
      ctx.font = '900 13.5px "Trebuchet MS", sans-serif';
      ctx.fillStyle = '#67f3ff';
      ctx.fillText(k, x + 28, cy);
      ctx.font = '600 13px "Trebuchet MS", sans-serif';
      ctx.fillStyle = '#e2e8f0';
      drawWrappedText(ctx, v, x + 168, cy, w - 196, 18);
      cy += v.length > 86 ? 44 : 28;
    }
  });
}

function drawPauseModal(ctx, hud) {
  const w = 400;
  const h = 330;
  const x = (VIEW_WIDTH - w) * 0.5;
  const y = (VIEW_HEIGHT - h) * 0.5;

  ctx.save();
  ctx.fillStyle = 'rgba(4, 10, 20, 0.68)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

  ctx.fillStyle = 'rgba(8, 18, 34, 0.96)';
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 16);
  ctx.fill();
  ctx.stroke();

  ctx.font = '900 26px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('MATCH PAUSED', VIEW_WIDTH * 0.5, y + 46);

  drawPrimaryButton(ctx, hud, 'btn_resume', 'RESUME MATCH', x + 44, y + 86, w - 88, 46, '#0ed4e6');
  drawSecondaryButton(ctx, hud, 'btn_restart_end', 'RESTART CURRENT END', x + 44, y + 146, w - 88, 44);
  drawSecondaryButton(ctx, hud, 'btn_restart_match', 'RESTART FULL MATCH', x + 44, y + 202, w - 88, 44);
  drawSecondaryButton(ctx, hud, 'btn_to_title', 'RETURN TO TITLE', x + 44, y + 258, w - 88, 44);

  ctx.restore();
}

function drawModalFrame(ctx, hud, title, closeId, bodyFn) {
  const w = 740;
  const h = 470;
  const x = (VIEW_WIDTH - w) * 0.5;
  const y = (VIEW_HEIGHT - h) * 0.5;

  ctx.save();
  ctx.fillStyle = 'rgba(4, 10, 20, 0.72)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

  ctx.fillStyle = 'rgba(8, 18, 34, 0.97)';
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 16);
  ctx.fill();
  ctx.stroke();

  ctx.font = '900 22px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, x + 28, y + 36);

  drawSecondaryButton(ctx, hud, closeId, 'CLOSE [H]', x + w - 122, y + 18, 98, 34);
  bodyFn(x, y, w, h);
  ctx.restore();
}

function drawPrimaryButton(ctx, hud, id, label, x, y, w, h, color) {
  const hov = hud.hoveredId === id;
  ctx.save();
  ctx.fillStyle = hov ? '#24ecfc' : color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.font = '900 16px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#04131c';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w * 0.5, y + h * 0.5 + 1);
  ctx.restore();
  registerButton(hud, id, x, y, w, h);
}

function drawSecondaryButton(ctx, hud, id, label, x, y, w, h) {
  const hov = hud.hoveredId === id;
  ctx.save();
  ctx.fillStyle = hov ? 'rgba(56, 189, 248, 0.25)' : 'rgba(20, 38, 66, 0.9)';
  ctx.strokeStyle = hov ? '#67f3ff' : 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();
  ctx.font = '800 14px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#f1f5f9';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w * 0.5, y + h * 0.5 + 0.5);
  ctx.restore();
  registerButton(hud, id, x, y, w, h);
}

function drawWrappedText(ctx, text, x, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, cy);
      line = word;
      cy += lineH;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, cy);
}
