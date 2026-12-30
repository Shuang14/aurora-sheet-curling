// AI skip shot planner across three difficulties: house evaluation, draw/guard/take-out simulation, FGZ respect, error scaling, and active sweeping decisions.

import { SHEET, PHYSICS, DIFFICULTIES } from './constants.js';
import {
  distToTee,
  isInHouse,
  isInFreeGuardZone,
  simulateFullShot,
  predictShotTrajectory,
} from './stones-physics.js';
import { evaluateHouse, isFgzActive } from './match-rules.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function gaussianNoise() {
  const u = 1 - Math.random();
  const v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function scoreBoardForAi(stones, match, fgzProtectedIds) {
  // Penalize heavily if a protected FGZ stone was knocked out of play.
  for (const pid of fgzProtectedIds) {
    const st = stones.find((s) => s.id === pid);
    if (!st || !st.active) return -9999;
  }

  const evalRes = evaluateHouse(stones);
  let score = 0;

  if (evalRes.scoringTeam === 'ai') {
    score += 120 * evalRes.points;
    if (evalRes.closestDist !== null) {
      score += Math.max(0, 65 - evalRes.closestDist * 0.4);
    }
  } else if (evalRes.scoringTeam === 'player') {
    score -= 130 * evalRes.points;
    if (evalRes.closestDist !== null) {
      score -= Math.max(0, 50 - evalRes.closestDist * 0.35);
    }
  }

  // Reward AI stones biting well in the house and strategic guards when early in end.
  const earlyEnd = match.stonesDeliveredInEnd < 6;
  const aiHasHammer = match.hammer === 'ai';

  for (const s of stones) {
    if (!s.active) continue;
    const d = distToTee(s);
    if (s.team === 'ai') {
      if (isInHouse(s)) {
        score += Math.max(8, 52 - d * 0.25);
        // Prefer front-of-button (top 4-ft) over back-of-house stones!
        if (s.x < SHEET.teeX + 18 && d < SHEET.ring4 + 14) score += 16;
      } else if (isInFreeGuardZone(s) && earlyEnd) {
        // Without hammer: center guard is golden; with hammer: corner guard opens multi-point ends.
        const absY = Math.abs(s.y);
        if (!aiHasHammer && absY < 48) score += 34;
        else if (aiHasHammer && absY > 58 && absY < 145) score += 26;
        else score += 10;
      }
    } else {
      if (isInHouse(s)) {
        score -= Math.max(6, 44 - d * 0.24);
      }
    }
  }

  return score;
}

function buildCandidateShots(stones, match, diff) {
  const candidates = [];
  const fgzActive = isFgzActive(match);
  const evalRes = evaluateHouse(stones);
  const earlyEnd = match.stonesDeliveredInEnd < 5;
  const aiHasHammer = match.hammer === 'ai';

  // 1. Draws to button and front-4-foot (both in-turn and out-turn lines around guards).
  const drawTargets = [
    { x: SHEET.teeX - 8, y: 0, label: 'DRAW TO BUTTON' },
    { x: SHEET.teeX - 24, y: -26, label: 'DRAW TOP-4' },
    { x: SHEET.teeX - 24, y: 26, label: 'DRAW TOP-4' },
    { x: SHEET.teeX + 18, y: 0, label: 'BACK BUTTON DRAW' },
  ];

  for (const target of drawTargets) {
    for (const curlSign of [1, -1]) {
      const curl = curlSign * 0.72;
      const aimYOffset = -curlSign * 56;
      const aimAngle = clamp(Math.atan2(target.y + aimYOffset, target.x - SHEET.hackX), -PHYSICS.maxAimAngle, PHYSICS.maxAimAngle);
      const basePower = clamp(0.41 + ((target.x - (SHEET.teeX - 40)) / 240) * 0.08, 0.36, 0.52);
      candidates.push({ aimAngle, power: basePower, curl, targetX: target.x, targetY: target.y, call: target.label });
    }
  }

  // 2. Strategic Guards (early in the end or protecting shot rock).
  if (earlyEnd || (evalRes.scoringTeam === 'ai' && match.stonesDeliveredInEnd < 12)) {
    const guardTargets = !aiHasHammer
      ? [{ x: 1045, y: 0, label: 'CENTER GUARD' }, { x: 1065, y: 22, label: 'TIGHT GUARD' }]
      : [{ x: 1055, y: -92, label: 'CORNER GUARD' }, { x: 1055, y: 92, label: 'CORNER GUARD' }];

    for (const g of guardTargets) {
      const curlSign = g.y >= 0 ? 1 : -1;
      const curl = curlSign * 0.55;
      const aimAngle = clamp(Math.atan2(g.y - curlSign * 38, g.x - SHEET.hackX), -PHYSICS.maxAimAngle, PHYSICS.maxAimAngle);
      candidates.push({ aimAngle, power: 0.255, curl, targetX: g.x, targetY: g.y, call: g.label });
    }
  }

  // 3. Take-outs & Hit-and-Roll against player's key stones (skipping FGZ-protected stones!).
  const playerStones = stones
    .filter((s) => s.active && s.team === 'player')
    .sort((a, b) => distToTee(a) - distToTee(b));

  for (const target of playerStones.slice(0, 3)) {
    if (fgzActive && isInFreeGuardZone(target)) continue;
    const isHouseThreat = isInHouse(target);
    const powers = isHouseThreat ? [0.74, 0.86] : [0.88];
    for (const power of powers) {
      for (const curlSign of [1, -1]) {
        const curl = curlSign * 0.36;
        // High-weight takeouts curl less, so smaller lead offset is needed.
        const leadY = -curlSign * (power > 0.82 ? 12 : 20);
        const aimAngle = clamp(Math.atan2(target.y + leadY, target.x - SHEET.hackX), -PHYSICS.maxAimAngle, PHYSICS.maxAimAngle);
        candidates.push({
          aimAngle,
          power,
          curl,
          targetX: target.x,
          targetY: target.y,
          call: isHouseThreat ? 'TAKE-OUT' : 'PEEL GUARD',
        });
      }
    }
  }

  // 4. Freeze right in front of player's shot rock if player sits near button!
  if (evalRes.scoringTeam === 'player' && evalRes.countingStones.length > 0) {
    const shotRock = evalRes.countingStones[0].stone;
    const freezeX = Math.max(SHEET.farHogX + 60, shotRock.x - SHEET.stoneRadius * 2.1);
    const freezeY = shotRock.y;
    for (const curlSign of [1, -1]) {
      const curl = curlSign * 0.7;
      const aimAngle = clamp(Math.atan2(freezeY - curlSign * 54, freezeX - SHEET.hackX), -PHYSICS.maxAimAngle, PHYSICS.maxAimAngle);
      const power = clamp(0.39 + ((freezeX - (SHEET.teeX - 60)) / 240) * 0.08, 0.34, 0.5);
      candidates.push({ aimAngle, power, curl, targetX: freezeX, targetY: freezeY, call: 'FREEZE' });
    }
  }

  return candidates.slice(0, Math.max(8, diff.candidateCount));
}

export function planAiShot(stones, match) {
  const diff = DIFFICULTIES[match.difficulty] ?? DIFFICULTIES.pro;
  const fgzActive = isFgzActive(match);
  const fgzProtectedIds = new Set();
  if (fgzActive) {
    for (const s of stones) {
      if (s.active && s.team === 'player' && isInFreeGuardZone(s)) {
        fgzProtectedIds.add(s.id);
      }
    }
  }

  const candidates = buildCandidateShots(stones, match, diff);
  let bestPlan = candidates[0] || {
    aimAngle: -0.04,
    power: 0.45,
    curl: 0.65,
    targetX: SHEET.teeX,
    targetY: 0,
    call: 'DRAW TO BUTTON',
  };
  let bestScore = -Infinity;

  for (const cand of candidates) {
    const sim = simulateFullShot({
      existingStones: stones,
      team: 'ai',
      aimAngle: cand.aimAngle,
      power: cand.power,
      curl: cand.curl,
      sweepAmount: 0,
      maxSteps: 1100,
    });
    const score = scoreBoardForAi(sim.stones, match, fgzProtectedIds);
    // Tiny tie-breaking preference for higher-percentage center shots.
    const tieBreak = (Math.random() - 0.5) * (match.difficulty === 'club' ? 35 : 8);
    if (score + tieBreak > bestScore) {
      bestScore = score + tieBreak;
      bestPlan = cand;
    }
  }

  // Apply difficulty-scaled human execution error on the final planned delivery.
  const executedAim = clamp(
    bestPlan.aimAngle + gaussianNoise() * diff.aimJitter,
    -PHYSICS.maxAimAngle,
    PHYSICS.maxAimAngle
  );
  const executedPower = clamp(
    bestPlan.power + gaussianNoise() * diff.powerJitter,
    0.18,
    0.96
  );
  const executedCurl = clamp(
    bestPlan.curl + gaussianNoise() * diff.curlJitter,
    -1,
    1
  );

  return {
    aimAngle: executedAim,
    power: executedPower,
    curl: executedCurl,
    targetX: bestPlan.targetX,
    targetY: bestPlan.targetY,
    call: bestPlan.call,
    sweepSkill: diff.sweepSkill,
  };
}

export function decideAiSweep(activeStone, stones, aiPlan) {
  if (!activeStone || !activeStone.active || !aiPlan) return false;
  if (activeStone.x < SHEET.nearHogX + 60) return false;
  if (activeStone.hitAnotherStone) return false;

  const speed = Math.hypot(activeStone.vx, activeStone.vy);
  if (speed < 18) return false;

  // Estimate unswept stopping position quickly from current kinematics.
  const remainDist = (speed * speed) / (2 * (PHYSICS.baseFriction + 6));
  const ux = activeStone.vx / speed;
  const estStopX = activeStone.x + ux * remainDist;

  // Sweep if the stone looks light (falling short of its target X) or needs help clearing the far hog line!
  const targetX = aiPlan.targetX ?? SHEET.teeX;
  const needsHogSave = estStopX < SHEET.farHogX + 55;
  const shortOfTarget = estStopX < targetX - (36 - aiPlan.sweepSkill * 22);

  // Also check if holding line straighter avoids over-curling past targetY.
  const overCurling =
    Math.sign(activeStone.curl) !== 0 &&
    Math.sign(activeStone.y - aiPlan.targetY) === Math.sign(activeStone.curl) &&
    Math.abs(activeStone.y - aiPlan.targetY) > 14 &&
    aiPlan.sweepSkill > 0.6;

  if (needsHogSave) return true;
  if (shortOfTarget && activeStone.x < targetX - 24) return true;
  if (overCurling && activeStone.x < targetX - 10) return true;

  // Quick guard-collision avoidance on high skill.
  if (aiPlan.sweepSkill > 0.72 && activeStone.x < SHEET.teeX - 60) {
    const check = predictShotTrajectory({
      existingStones: stones.filter((s) => s.id !== activeStone.id),
      aimAngle: Math.atan2(activeStone.vy, activeStone.vx),
      power: 0.4,
      curl: activeStone.curl,
      sweepAmount: 0,
      sampleStep: 20,
      maxSteps: 60,
    });
    if (check.firstImpact && aiPlan.call && aiPlan.call.includes('DRAW')) {
      return true;
    }
  }

  return false;
}
