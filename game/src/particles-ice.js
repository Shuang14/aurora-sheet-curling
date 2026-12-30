// Procedural ice spray particles, impact frost chips, persistent brushed sweep trails, and animated broom heads.

import { SHEET, TEAMS } from './constants.js';

export function createIceEffects() {
  return {
    particles: [],
    trails: [], // [{ team, sweeping, points: [{ x, y, w, swept, nx, ny }], age }]
    activeTrail: null,
    broomPhase: 0,
    broomActive: false,
    broomPos: { x: 0, y: 0, ux: 1, uy: 0, team: 'player', intensity: 0 },
    impactRings: [], // [{ x, y, r, maxR, alpha, color }]
  };
}

export function clearIceEffectsForNewEnd(fx) {
  fx.particles.length = 0;
  fx.trails.length = 0;
  fx.activeTrail = null;
  fx.broomActive = false;
  fx.impactRings.length = 0;
}

export function beginStoneTrail(fx, stone) {
  const trail = {
    team: stone.team,
    points: [{ x: stone.x, y: stone.y, swept: false, nx: 0, ny: 1 }],
    age: 0,
  };
  fx.trails.push(trail);
  if (fx.trails.length > 10) {
    fx.trails.shift();
  }
  fx.activeTrail = trail;
}

export function endStoneTrail(fx) {
  fx.activeTrail = null;
  fx.broomActive = false;
  fx.broomPos.intensity = 0;
}

export function spawnSweepSpray(fx, x, y, ux, uy, team, count = 4) {
  const nx = -uy;
  const ny = ux;
  const palette = team === 'player'
    ? ['#06b6d4', '#0ea5e9', '#38bdf8', '#ffffff', '#0284c7']
    : ['#f97316', '#fb923c', '#f59e0b', '#ffffff', '#ea580c'];

  for (let i = 0; i < count; i++) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const lateralSpeed = side * (32 + Math.random() * 68);
    const backSpeed = -(14 + Math.random() * 38);
    const spread = 8 + Math.random() * 22;
    fx.particles.push({
      kind: i % 3 === 0 ? 'spark' : 'spray',
      x: x + ux * (Math.random() - 0.35) * 16 + nx * side * spread,
      y: y + uy * (Math.random() - 0.35) * 16 + ny * side * spread,
      vx: ux * backSpeed + nx * lateralSpeed,
      vy: uy * backSpeed + ny * lateralSpeed,
      size: 2.4 + Math.random() * 3.4,
      life: 0.38 + Math.random() * 0.3,
      maxLife: 0.68,
      color: palette[Math.floor(Math.random() * palette.length)],
    });
  }
}

export function spawnCollisionChips(fx, x, y, impactSpeed) {
  const intensity = Math.min(1.4, Math.max(0.25, impactSpeed / 260));
  const count = Math.floor(8 + intensity * 16);

  fx.impactRings.push({
    x,
    y,
    r: 6,
    maxR: 28 + intensity * 38,
    alpha: 0.85,
    color: '#e8fbff',
  });

  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = (40 + Math.random() * 145) * intensity;
    const isSpark = i < 4 && intensity > 0.55;
    fx.particles.push({
      kind: isSpark ? 'spark' : 'chip',
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      size: isSpark ? 2.4 + Math.random() * 1.8 : 2 + Math.random() * 3.2,
      life: 0.28 + Math.random() * 0.36,
      maxLife: 0.64,
      color: isSpark ? '#fff5cc' : (Math.random() < 0.5 ? '#ffffff' : '#bae6fd'),
    });
  }
}

export function spawnCelebrationFrost(fx, x, y, team) {
  const colorA = TEAMS[team]?.bright ?? '#67f3ff';
  const colorB = '#ffffff';
  for (let i = 0; i < 26; i++) {
    const a = (Math.PI * 2 * i) / 26 + (Math.random() - 0.5) * 0.2;
    const spd = 45 + Math.random() * 110;
    fx.particles.push({
      kind: 'spark',
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      size: 2.5 + Math.random() * 3.2,
      life: 0.6 + Math.random() * 0.5,
      maxLife: 1.1,
      color: i % 2 === 0 ? colorA : colorB,
    });
  }
}

export function updateIceEffects(fx, dt, activeStone, isSweeping) {
  // Age existing trails very slowly so brush marks stay visible throughout the end.
  for (const t of fx.trails) {
    if (t !== fx.activeTrail) {
      t.age += dt;
    }
  }

  if (activeStone && activeStone.active) {
    const speed = Math.hypot(activeStone.vx, activeStone.vy);
    if (speed > 8) {
      const ux = activeStone.vx / speed;
      const uy = activeStone.vy / speed;
      const nx = -uy;
      const ny = ux;

      const sweepingNow = isSweeping && activeStone.x > SHEET.nearTeeX;

      if (fx.activeTrail) {
        const pts = fx.activeTrail.points;
        const last = pts[pts.length - 1];
        const dist = Math.hypot(activeStone.x - last.x, activeStone.y - last.y);
        if (dist >= 6.5) {
          pts.push({
            x: activeStone.x,
            y: activeStone.y,
            swept: sweepingNow,
            nx,
            ny,
          });
        }
      }

      if (sweepingNow) {
        fx.broomActive = true;
        fx.broomPhase += dt * 24;
        const leadDist = SHEET.stoneRadius + 15;
        const bx = activeStone.x + ux * leadDist;
        const by = activeStone.y + uy * leadDist;
        fx.broomPos = {
          x: bx,
          y: by,
          ux,
          uy,
          team: activeStone.team,
          intensity: Math.min(1, fx.broomPos.intensity + dt * 8),
        };
        if (Math.random() < Math.min(0.92, dt * 48)) {
          spawnSweepSpray(fx, bx, by, ux, uy, activeStone.team, 2);
        }
      } else {
        fx.broomPos.intensity = Math.max(0, fx.broomPos.intensity - dt * 6);
        if (fx.broomPos.intensity <= 0.02) fx.broomActive = false;
      }
    } else {
      fx.broomPos.intensity = Math.max(0, fx.broomPos.intensity - dt * 7);
      if (fx.broomPos.intensity <= 0.02) fx.broomActive = false;
    }
  } else {
    fx.broomPos.intensity = Math.max(0, fx.broomPos.intensity - dt * 7);
    if (fx.broomPos.intensity <= 0.02) fx.broomActive = false;
  }

  // Update ice particles.
  for (let i = fx.particles.length - 1; i >= 0; i--) {
    const p = fx.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      fx.particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.max(0, 1 - dt * 3.8);
    p.vy *= Math.max(0, 1 - dt * 3.8);
  }

  // Update collision rings.
  for (let i = fx.impactRings.length - 1; i >= 0; i--) {
    const r = fx.impactRings[i];
    r.r += (r.maxR - r.r) * Math.min(1, dt * 11);
    r.alpha -= dt * 2.4;
    if (r.alpha <= 0.02) {
      fx.impactRings.splice(i, 1);
    }
  }
}

export function addStaticSweepTrail(fx, points, team = 'player') {
  if (!points || points.length < 2) return;
  // Subdivide sparse control points into dense 6.5px brushed steps matching live gameplay trails.
  const dense = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.round(segLen / 6.5));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      dense.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        swept: a.swept !== false && b.swept !== false,
      });
    }
  }
  dense.push({ ...points[points.length - 1], swept: points[points.length - 1].swept !== false });

  const formatted = [];
  for (let i = 0; i < dense.length; i++) {
    const curr = dense[i];
    const next = dense[Math.min(dense.length - 1, i + 1)];
    const prev = dense[Math.max(0, i - 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    formatted.push({
      x: curr.x,
      y: curr.y,
      swept: curr.swept,
      nx: -dy / len,
      ny: dx / len,
    });
  }
  fx.trails.push({ team, points: formatted, age: 0 });
}

export function drawBrushTrails(ctx, fx) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const trail of fx.trails) {
    const pts = trail.points;
    if (pts.length < 2) continue;

    const fade = Math.max(0.38, 1 - trail.age * 0.01);
    const tint = trail.team === 'player' ? '14, 212, 230' : '249, 115, 22';

    // Subtle glide track behind every stone.
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.3 * fade})`;
    ctx.lineWidth = 10;
    ctx.stroke();

    // Rich swept brush segments: glossy melted ice ribbon + alternating diagonal scrub strokes!
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      if (!a.swept && !b.swept) continue;

      const tRatio = i / pts.length;
      const segAlpha = fade * (0.42 + 0.58 * tRatio);

      // Wide melted sheen halo.
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.68 * segAlpha})`;
      ctx.lineWidth = 26;
      ctx.stroke();

      // Inner icy-aurora brushed core.
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = `rgba(${tint}, ${0.26 * segAlpha})`;
      ctx.lineWidth = 18;
      ctx.stroke();

      // Dense feathery broom-head oscillation marks (criss-cross scrub strokes).
      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      const diag = i % 2 === 0 ? 1 : -1;
      const brushHalf = 12.5 + ((i % 3) * 1.6);
      const tx = b.ny;
      const ty = -b.nx;

      ctx.beginPath();
      ctx.moveTo(mx - b.nx * brushHalf - tx * 3 * diag, my - b.ny * brushHalf - ty * 3 * diag);
      ctx.lineTo(mx + b.nx * brushHalf + tx * 3 * diag, my + b.ny * brushHalf + ty * 3 * diag);
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.84 * segAlpha})`;
      ctx.lineWidth = 2.1;
      ctx.stroke();

      if (i % 2 === 0) {
        ctx.beginPath();
        ctx.moveTo(mx - b.nx * (brushHalf * 0.85), my - b.ny * (brushHalf * 0.85));
        ctx.lineTo(mx + b.nx * (brushHalf * 0.85), my + b.ny * (brushHalf * 0.85));
        ctx.strokeStyle = `rgba(${tint}, ${0.42 * segAlpha})`;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

export function drawBroomAnimation(ctx, fx) {
  if (!fx.broomActive || fx.broomPos.intensity <= 0.02) return;
  const { x, y, ux, uy, team, intensity } = fx.broomPos;
  const nx = -uy;
  const ny = ux;
  const osc = Math.sin(fx.broomPhase) * 14;
  const angle = Math.atan2(uy, ux);
  const teamInfo = TEAMS[team] ?? TEAMS.player;

  ctx.save();
  ctx.globalAlpha = Math.min(1, intensity);

  // Subtle heated ice shimmer oval directly under the sweeping broom head.
  const bx = x + nx * osc;
  const by = y + ny * osc;
  const glow = ctx.createRadialGradient(bx, by, 2, bx, by, 26);
  glow.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
  glow.addColorStop(0.55, teamInfo.glow);
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(bx, by, 26, 0, Math.PI * 2);
  ctx.fill();

  // Draw two synchronized sweepers' brooms (lead broom scrubbing right in front, secondary broom offset slightly ahead).
  drawSingleBroom(ctx, bx, by, angle, teamInfo, 1);
  const bx2 = x + ux * 16 - nx * osc * 0.85;
  const by2 = y + uy * 16 - ny * osc * 0.85;
  drawSingleBroom(ctx, bx2, by2, angle, teamInfo, -1);

  ctx.restore();
}

function drawSingleBroom(ctx, bx, by, travelAngle, teamInfo, sideSign) {
  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(travelAngle);

  // Drop shadow of broom head and shaft on ice.
  ctx.fillStyle = 'rgba(10, 22, 38, 0.25)';
  ctx.beginPath();
  ctx.roundRect(-5, -13, 13, 28, 4);
  ctx.fill();

  // Carbon-fiber broom shaft angled outward toward the sweeper standing alongside the stone.
  const shaftEndX = 16;
  const shaftEndY = sideSign * 64;
  ctx.strokeStyle = 'rgba(12, 24, 40, 0.28)';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(2, 3);
  ctx.lineTo(shaftEndX + 3, shaftEndY + 3);
  ctx.stroke();

  const shaftGrad = ctx.createLinearGradient(0, 0, shaftEndX, shaftEndY);
  shaftGrad.addColorStop(0, '#1e293b');
  shaftGrad.addColorStop(0.6, teamInfo.primary);
  shaftGrad.addColorStop(1, '#0f172a');
  ctx.strokeStyle = shaftGrad;
  ctx.lineWidth = 4.6;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(shaftEndX, shaftEndY);
  ctx.stroke();

  // Sweeper gloved hand gripping top of broom shaft.
  ctx.fillStyle = teamInfo.deep;
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(shaftEndX * 0.72, shaftEndY * 0.72, 5.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Synthetic foam/fabric curling broom pad head.
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.roundRect(-6, -15, 12, 30, 4);
  ctx.fill();

  ctx.fillStyle = teamInfo.bright;
  ctx.beginPath();
  ctx.roundRect(-4.2, -13, 8.4, 26, 3);
  ctx.fill();

  // Center swivel bracket.
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export function drawIceParticles(ctx, fx) {
  ctx.save();
  for (const r of fx.impactRings) {
    ctx.strokeStyle = r.color;
    ctx.globalAlpha = Math.max(0, r.alpha);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (const p of fx.particles) {
    const a = Math.max(0, Math.min(1, p.life / p.maxLife));
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    if (p.kind === 'spark') {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * a), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
    }
  }
  ctx.restore();
}
