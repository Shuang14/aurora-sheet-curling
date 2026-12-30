// Fixed-timestep curling physics: friction deceleration, speed-dependent curl, sweeping, elastic stone collisions, and trajectory prediction.

import { SHEET, PHYSICS, powerToSpeed } from './constants.js';

let nextStoneId = 1;

export function resetStoneIdCounter(start = 1) {
  nextStoneId = start;
}

export function createStone({ team, x, y, vx = 0, vy = 0, curl = 0.65, angle = 0, id = null }) {
  const stoneId = id ?? nextStoneId++;
  return {
    id: stoneId,
    team,
    x,
    y,
    vx,
    vy,
    curl, // signed curl factor in [-1, 1]; + = clockwise (curls +y), - = counter-clockwise (curls -y)
    angle,
    spin: curl * PHYSICS.spinVisualRate,
    active: true,
    removedReason: null,
    hitAnotherStone: false,
    crossedFarHog: x - SHEET.stoneRadius > SHEET.farHogX,
    sweeping: 0,
    isDelivered: false,
    travelDist: 0,
    flash: 0,
  };
}

export function cloneStones(stones) {
  return stones.map((s) => ({ ...s }));
}

export function distToTee(stone) {
  return Math.hypot(stone.x - SHEET.teeX, stone.y - SHEET.teeY);
}

export function isInHouse(stone) {
  return stone.active && distToTee(stone) <= SHEET.ring12 + SHEET.stoneRadius;
}

export function isInFreeGuardZone(stone) {
  if (!stone.active) return false;
  const pastHog = stone.x - SHEET.stoneRadius > SHEET.farHogX;
  const beforeTee = stone.x <= SHEET.teeX;
  const outsideHouse = distToTee(stone) > SHEET.ring12 + SHEET.stoneRadius;
  return pastHog && beforeTee && outsideHouse;
}

export function isAnyStoneMoving(stones) {
  for (const s of stones) {
    if (!s.active) continue;
    if (s.vx * s.vx + s.vy * s.vy > 0.25) return true;
  }
  return false;
}

export function getStoneSpeed(stone) {
  return Math.hypot(stone.vx, stone.vy);
}

export function stepStoneKinematics(stone, dt, sweepAmount = 0) {
  const speed = Math.hypot(stone.vx, stone.vy);
  if (speed <= PHYSICS.stopSpeed) {
    stone.vx = 0;
    stone.vy = 0;
    stone.spin *= Math.max(0, 1 - dt * 10);
    stone.sweeping = 0;
    return;
  }

  const sweep = Math.max(0, Math.min(1, sweepAmount));
  stone.sweeping = sweep;

  const ux = stone.vx / speed;
  const uy = stone.vy / speed;

  // Coulomb + low-speed bite friction, reduced smoothly when sweeping melts the pebble layer.
  const baseDecel =
    PHYSICS.baseFriction +
    PHYSICS.slowGrabFriction * Math.exp(-speed / PHYSICS.slowGrabSpeed);
  const decel = baseDecel * (1 - PHYSICS.sweepFrictionCut * sweep);

  const newSpeed = Math.max(0, speed - decel * dt);

  // Lateral curl increases as speed drops (late break) and is straightened by hard sweeping.
  let latAccel = 0;
  if (Math.abs(stone.curl) > 0.001 && newSpeed > PHYSICS.stopSpeed) {
    const slowFactor = Math.pow(
      PHYSICS.curlRefSpeed / (speed + PHYSICS.curlMinSpeed),
      PHYSICS.curlExponent
    );
    latAccel =
      PHYSICS.curlBase *
      stone.curl *
      slowFactor *
      (1 - PHYSICS.sweepCurlCut * sweep);
  }

  // Right-hand perpendicular vector (-uy, ux): positive curl curves toward +y.
  const nx = -uy;
  const ny = ux;

  let nextVx = ux * newSpeed + nx * latAccel * dt;
  let nextVy = uy * newSpeed + ny * latAccel * dt;

  // Keep energy from increasing due to lateral curl rotation.
  const afterSpeed = Math.hypot(nextVx, nextVy);
  if (afterSpeed > newSpeed && afterSpeed > 0.001) {
    const corr = newSpeed / afterSpeed;
    nextVx *= corr;
    nextVy *= corr;
  }

  if (newSpeed <= PHYSICS.stopSpeed) {
    stone.vx = 0;
    stone.vy = 0;
    stone.spin = 0;
    stone.sweeping = 0;
  } else {
    stone.vx = nextVx;
    stone.vy = nextVy;
    stone.x += stone.vx * dt;
    stone.y += stone.vy * dt;
    stone.travelDist += newSpeed * dt;
    const spinRate = stone.curl * PHYSICS.spinVisualRate * (0.45 + 0.55 * Math.min(1, newSpeed / 360));
    stone.spin = spinRate;
    stone.angle += spinRate * dt;
  }

  if (stone.x - SHEET.stoneRadius > SHEET.farHogX) {
    stone.crossedFarHog = true;
  }
}

export function resolveStoneCollisions(stones, eventsOut = null) {
  const minDist = SHEET.stoneRadius * 2;
  const minDistSq = minDist * minDist;

  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (!a.active) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (!b.active) continue;

      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distSq = dx * dx + dy * dy;
      if (distSq >= minDistSq || distSq < 1e-9) continue;

      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const ny = dy / dist;

      // Separate overlapping stones symmetrically.
      const overlap = minDist - dist;
      const sep = overlap * 0.505;
      a.x -= nx * sep;
      a.y -= ny * sep;
      b.x += nx * sep;
      b.y += ny * sep;

      // Relative velocity along contact normal.
      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const velAlongNormal = rvx * nx + rvy * ny;

      a.hitAnotherStone = true;
      b.hitAnotherStone = true;

      if (velAlongNormal > 0) continue;

      const impulse = -0.5 * (1 + PHYSICS.restitution) * velAlongNormal;
      a.vx -= impulse * nx;
      a.vy -= impulse * ny;
      b.vx += impulse * nx;
      b.vy += impulse * ny;

      // Subtle tangential gear effect transfers a touch of curl and lateral throw.
      const tx = -ny;
      const ty = nx;
      const velTangential = rvx * tx + rvy * ty;
      const tangentTransfer = velTangential * 0.04;
      a.vx += tangentTransfer * tx;
      a.vy += tangentTransfer * ty;
      b.vx -= tangentTransfer * tx;
      b.vy -= tangentTransfer * ty;

      const avgCurl = (a.curl - b.curl) * PHYSICS.spinTransfer;
      a.curl = Math.max(-1, Math.min(1, a.curl - avgCurl * 0.5));
      b.curl = Math.max(-1, Math.min(1, b.curl + avgCurl * 0.5));

      const impactSpeed = Math.abs(velAlongNormal);
      a.flash = Math.max(a.flash, Math.min(1, impactSpeed / 360));
      b.flash = Math.max(b.flash, Math.min(1, impactSpeed / 360));

      if (eventsOut && impactSpeed > 12) {
        eventsOut.push({
          type: 'collision',
          x: (a.x + b.x) * 0.5,
          y: (a.y + b.y) * 0.5,
          impactSpeed,
          stoneA: a.id,
          stoneB: b.id,
        });
      }
    }
  }
}

export function checkSheetBounds(stones, eventsOut = null) {
  const maxY = SHEET.halfWidth - SHEET.stoneRadius;
  for (const s of stones) {
    if (!s.active) continue;
    if (Math.abs(s.y) >= maxY) {
      s.active = false;
      s.removedReason = 'board';
      const hitY = s.y > 0 ? SHEET.halfWidth : -SHEET.halfWidth;
      if (eventsOut) {
        eventsOut.push({
          type: 'out',
          reason: 'board',
          x: s.x,
          y: hitY,
          speed: getStoneSpeed(s),
          stoneId: s.id,
          team: s.team,
        });
      }
      s.vx = 0;
      s.vy = 0;
      continue;
    }
    if (s.x - SHEET.stoneRadius > SHEET.backlineX) {
      s.active = false;
      s.removedReason = 'backline';
      if (eventsOut) {
        eventsOut.push({
          type: 'out',
          reason: 'backline',
          x: SHEET.backlineX,
          y: s.y,
          speed: getStoneSpeed(s),
          stoneId: s.id,
          team: s.team,
        });
      }
      s.vx = 0;
      s.vy = 0;
    }
  }
}

export function stepPhysicsWorld(stones, dt, activeStoneId = null, sweepIntensity = 0) {
  const events = [];
  for (const s of stones) {
    if (!s.active) continue;
    const sweep = s.id === activeStoneId && s.x > SHEET.nearTeeX ? sweepIntensity : 0;
    stepStoneKinematics(s, dt, sweep);
    if (s.flash > 0) s.flash = Math.max(0, s.flash - dt * 3.5);
  }
  resolveStoneCollisions(stones, events);
  checkSheetBounds(stones, events);
  return events;
}

export function launchDeliveredStone({ team, aimAngle, power, curl }) {
  const speed = powerToSpeed(power);
  const stone = createStone({
    team,
    x: SHEET.hackX,
    y: 0,
    vx: Math.cos(aimAngle) * speed,
    vy: Math.sin(aimAngle) * speed,
    curl,
    angle: aimAngle + (curl >= 0 ? -0.45 : 0.45),
  });
  stone.isDelivered = true;
  return stone;
}

export function predictShotTrajectory({
  existingStones,
  aimAngle,
  power,
  curl,
  sweepAmount = 0,
  sampleStep = 8,
  maxSteps = 1200,
}) {
  const simStones = cloneStones(existingStones);
  const delivered = launchDeliveredStone({ team: 'player', aimAngle, power, curl });
  delivered.id = -999;
  simStones.push(delivered);

  const path = [{ x: delivered.x, y: delivered.y }];
  let firstImpact = null;
  let targetDeflection = null;

  for (let step = 1; step <= maxSteps; step++) {
    const events = stepPhysicsWorld(simStones, PHYSICS.fixedDt, delivered.id, sweepAmount);
    if (!firstImpact) {
      const hit = events.find((e) => e.type === 'collision');
      if (hit) {
        const hitStone = simStones.find((s) => s.id !== delivered.id && (s.id === hit.stoneA || s.id === hit.stoneB));
        firstImpact = {
          x: delivered.x,
          y: delivered.y,
          contactX: hit.x,
          contactY: hit.y,
          targetId: hitStone ? hitStone.id : null,
          impactSpeed: hit.impactSpeed,
        };
        if (hitStone) {
          const hs = getStoneSpeed(hitStone);
          if (hs > 8) {
            targetDeflection = {
              x: hitStone.x,
              y: hitStone.y,
              ux: hitStone.vx / hs,
              uy: hitStone.vy / hs,
              speed: hs,
            };
          }
        }
        path.push({ x: delivered.x, y: delivered.y });
        break;
      }
    }
    if (!delivered.active) {
      path.push({ x: delivered.x, y: delivered.y });
      break;
    }
    if (step % sampleStep === 0) {
      path.push({ x: delivered.x, y: delivered.y });
    }
    if (getStoneSpeed(delivered) <= 0.01) {
      path.push({ x: delivered.x, y: delivered.y });
      break;
    }
  }

  return {
    path,
    endX: delivered.x,
    endY: delivered.y,
    outOfBounds: !delivered.active,
    hogShort: delivered.active && !delivered.crossedFarHog && !delivered.hitAnotherStone,
    firstImpact,
    targetDeflection,
  };
}

export function simulateFullShot({ existingStones, team, aimAngle, power, curl, sweepAmount = 0, maxSteps = 1400 }) {
  const simStones = cloneStones(existingStones);
  const delivered = launchDeliveredStone({ team, aimAngle, power, curl });
  delivered.id = -998;
  simStones.push(delivered);

  for (let step = 0; step < maxSteps; step++) {
    stepPhysicsWorld(simStones, PHYSICS.fixedDt, delivered.id, sweepAmount);
    if (!isAnyStoneMoving(simStones)) break;
  }

  // Apply hog line rule to simulated delivered stone.
  if (delivered.active && !delivered.crossedFarHog && !delivered.hitAnotherStone) {
    delivered.active = false;
    delivered.removedReason = 'hog';
  }

  return { stones: simStones, delivered };
}
