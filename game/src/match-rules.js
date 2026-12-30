// Curling match rules engine: ends, 16-stone rotation, hammer passing, house scoring, blank/extra ends, hog-line removal, and 5-rock Free Guard Zone enforcement.

import { SHEET, STONES_PER_TEAM, FGZ_PROTECTED_STONES } from './constants.js';
import { cloneStones, distToTee, isInHouse, isInFreeGuardZone } from './stones-physics.js';

export function otherTeam(team) {
  return team === 'player' ? 'ai' : 'player';
}

export function createMatchState({ totalEnds = 4, difficulty = 'pro', initialHammer = 'ai' } = {}) {
  return {
    totalEnds,
    difficulty,
    currentEnd: 1,
    isExtraEnd: false,
    hammer: initialHammer,
    currentTurn: otherTeam(initialHammer), // Team without hammer throws first stone of the end.
    stonesRemaining: {
      player: STONES_PER_TEAM,
      ai: STONES_PER_TEAM,
    },
    stonesDeliveredInEnd: 0,
    scores: {
      player: 0,
      ai: 0,
    },
    endHistory: [], // [{ end, isExtra, player, ai, hammerBefore, steal }]
    stats: {
      playerDraws: 0,
      playerTakeouts: 0,
      playerSteals: 0,
      aiSteals: 0,
      fgzViolations: 0,
      hogViolations: 0,
    },
    matchComplete: false,
    winner: null,
  };
}

export function isFgzActive(match) {
  return match.stonesDeliveredInEnd < FGZ_PROTECTED_STONES;
}

export function isLastStoneOfEnd(match) {
  return match.stonesRemaining.player + match.stonesRemaining.ai === 1;
}

export function evaluateHouse(stones) {
  const inHouse = stones
    .filter((s) => isInHouse(s))
    .map((s) => ({ stone: s, dist: distToTee(s) }))
    .sort((a, b) => a.dist - b.dist);

  if (inHouse.length === 0) {
    return {
      scoringTeam: null,
      points: 0,
      countingStones: [],
      closestDist: null,
      allInHouse: [],
    };
  }

  const leaderTeam = inHouse[0].stone.team;
  const countingStones = [];
  for (const entry of inHouse) {
    if (entry.stone.team === leaderTeam) {
      countingStones.push(entry);
    } else {
      break;
    }
  }

  return {
    scoringTeam: leaderTeam,
    points: countingStones.length,
    countingStones,
    closestDist: inHouse[0].dist,
    allInHouse: inHouse,
  };
}

export function capturePreShotSnapshot(stones, throwingTeam, match) {
  const fgzActive = isFgzActive(match);
  const protectedIds = new Set();
  if (fgzActive) {
    for (const s of stones) {
      if (s.team !== throwingTeam && isInFreeGuardZone(s)) {
        protectedIds.add(s.id);
      }
    }
  }
  return {
    stonesBefore: cloneStones(stones),
    fgzActive,
    protectedIds,
    opponentActiveBefore: stones.filter((s) => s.active && s.team !== throwingTeam).length,
  };
}

export function enforcePostShotRules({ stones, deliveredStone, preShotSnapshot, match }) {
  const notices = [];
  let fgzRestored = false;
  let hogRemoved = false;

  // 1. Check Free Guard Zone (5-rock rule): an opponent's FGZ stone cannot be knocked out of play.
  if (preShotSnapshot && preShotSnapshot.fgzActive && preShotSnapshot.protectedIds.size > 0) {
    let violated = false;
    for (const pid of preShotSnapshot.protectedIds) {
      const after = stones.find((s) => s.id === pid);
      if (!after || !after.active) {
        violated = true;
        break;
      }
    }
    if (violated) {
      fgzRestored = true;
      match.stats.fgzViolations += 1;
      notices.push({
        kind: 'warning',
        title: 'FREE GUARD ZONE VIOLATION',
        subtitle: 'Opponent guard protected on rocks 1-5. Stones restored.',
      });
      return {
        stones: cloneStones(preShotSnapshot.stonesBefore),
        fgzRestored,
        hogRemoved,
        notices,
        takeoutCount: 0,
      };
    }
  }

  // 2. Check Far Hog Line violation: delivered stone must completely cross far hog line unless it hit another stone.
  if (deliveredStone && deliveredStone.active) {
    const pastHog = deliveredStone.x - SHEET.stoneRadius > SHEET.farHogX;
    if (!pastHog && !deliveredStone.hitAnotherStone) {
      deliveredStone.active = false;
      deliveredStone.removedReason = 'hog';
      hogRemoved = true;
      match.stats.hogViolations += 1;
      notices.push({
        kind: 'warning',
        title: 'HOG LINE VIOLATION',
        subtitle: 'Stone stopped short of the far hog line and is removed.',
      });
    }
  }

  // Track player draw / take-out stats cleanly.
  const opponentActiveAfter = stones.filter((s) => s.active && s.team !== deliveredStone?.team).length;
  const takeoutCount = Math.max(0, (preShotSnapshot?.opponentActiveBefore ?? opponentActiveAfter) - opponentActiveAfter);
  if (deliveredStone && deliveredStone.team === 'player') {
    if (takeoutCount > 0) {
      match.stats.playerTakeouts += takeoutCount;
    } else if (deliveredStone.active && isInHouse(deliveredStone)) {
      match.stats.playerDraws += 1;
    }
  }

  return {
    stones,
    fgzRestored,
    hogRemoved,
    notices,
    takeoutCount,
  };
}

export function consumeStoneAndAdvanceTurn(match) {
  const shooter = match.currentTurn;
  if (match.stonesRemaining[shooter] > 0) {
    match.stonesRemaining[shooter] -= 1;
  }
  match.stonesDeliveredInEnd += 1;

  const totalLeft = match.stonesRemaining.player + match.stonesRemaining.ai;
  if (totalLeft <= 0) {
    return { endFinished: true };
  }

  const next = otherTeam(shooter);
  if (match.stonesRemaining[next] > 0) {
    match.currentTurn = next;
  }
  return { endFinished: false };
}

export function scoreCurrentEnd(match, stones) {
  const evaluation = evaluateHouse(stones);
  const hammerBefore = match.hammer;
  const playerPts = evaluation.scoringTeam === 'player' ? evaluation.points : 0;
  const aiPts = evaluation.scoringTeam === 'ai' ? evaluation.points : 0;
  const isBlank = evaluation.scoringTeam === null;
  const isSteal = !isBlank && evaluation.scoringTeam !== hammerBefore;

  match.scores.player += playerPts;
  match.scores.ai += aiPts;

  if (isSteal) {
    if (evaluation.scoringTeam === 'player') match.stats.playerSteals += 1;
    else match.stats.aiSteals += 1;
  }

  // Official curling hammer rule: scoring team surrenders hammer; blank end keeps hammer.
  const nextHammer = isBlank ? hammerBefore : otherTeam(evaluation.scoringTeam);
  match.hammer = nextHammer;

  const endRecord = {
    end: match.currentEnd,
    isExtra: match.isExtraEnd,
    player: playerPts,
    ai: aiPts,
    hammerBefore,
    nextHammer,
    isBlank,
    isSteal,
    scoringTeam: evaluation.scoringTeam,
    points: evaluation.points,
    countingStoneIds: evaluation.countingStones.map((c) => c.stone.id),
  };
  match.endHistory.push(endRecord);

  // Determine whether match finishes or goes to next/extra end.
  const regulationDone = match.currentEnd >= match.totalEnds;
  if (regulationDone && match.scores.player !== match.scores.ai) {
    match.matchComplete = true;
    match.winner = match.scores.player > match.scores.ai ? 'player' : 'ai';
  }

  return {
    endRecord,
    evaluation,
    needsExtraEnd: regulationDone && match.scores.player === match.scores.ai,
    matchComplete: match.matchComplete,
  };
}

export function startNextEnd(match) {
  match.currentEnd += 1;
  match.isExtraEnd = match.currentEnd > match.totalEnds;
  match.stonesRemaining.player = STONES_PER_TEAM;
  match.stonesRemaining.ai = STONES_PER_TEAM;
  match.stonesDeliveredInEnd = 0;
  match.currentTurn = otherTeam(match.hammer);
  return match;
}

export function distPixelsToFeet(px) {
  // 12-ft ring radius is 162 px -> 6 ft = 162 px -> 27 px per foot.
  return px / (SHEET.ring12 / 6);
}
