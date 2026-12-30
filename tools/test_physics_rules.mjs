// Unit verification suite for curling physics, collision momentum, hog line, FGZ 5-rock rule, scoring, hammer, extra ends, and AI skip.

import assert from 'node:assert/strict';
import { SHEET } from '../game/src/constants.js';
import {
  createStone,
  resetStoneIdCounter,
  simulateFullShot,
  isInHouse,
  isInFreeGuardZone,
  distToTee,
} from '../game/src/stones-physics.js';
import {
  createMatchState,
  evaluateHouse,
  capturePreShotSnapshot,
  enforcePostShotRules,
  scoreCurrentEnd,
  startNextEnd,
} from '../game/src/match-rules.js';
import { planAiShot } from '../game/src/ai-skip.js';

function runTests() {
  // 1. Calibration & Weight zones
  const shortShot = simulateFullShot({ existingStones: [], team: 'player', aimAngle: 0, power: 0.08, curl: 0 });
  assert.equal(shortShot.delivered.active, false, 'Short shot should be removed by hog line');
  assert.equal(shortShot.delivered.removedReason, 'hog', 'Short shot reason must be hog');

  const guardShot = simulateFullShot({ existingStones: [], team: 'player', aimAngle: 0, power: 0.25, curl: 0 });
  assert.equal(guardShot.delivered.active, true, 'Guard shot should stay active');
  assert.equal(isInFreeGuardZone(guardShot.delivered), true, `Guard shot at x=${guardShot.delivered.x.toFixed(1)} must land in FGZ`);

  const teeShot = simulateFullShot({ existingStones: [], team: 'player', aimAngle: 0, power: 0.45, curl: 0 });
  assert.equal(teeShot.delivered.active, true, 'Tee draw should stay active');
  assert.ok(Math.abs(teeShot.delivered.x - SHEET.teeX) < 35, `Tee draw x=${teeShot.delivered.x.toFixed(1)} should land near button ${SHEET.teeX}`);

  const peelShot = simulateFullShot({ existingStones: [], team: 'player', aimAngle: 0, power: 0.92, curl: 0 });
  assert.equal(peelShot.delivered.active, false, 'Unobstructed peel should exit backline');
  assert.equal(peelShot.delivered.removedReason, 'backline', 'Peel exit reason must be backline');

  // 2. Curl & Sweeping physics
  const unsweptIn = simulateFullShot({ existingStones: [], team: 'player', aimAngle: 0, power: 0.42, curl: 0.85, sweepAmount: 0 });
  const unsweptOut = simulateFullShot({ existingStones: [], team: 'player', aimAngle: 0, power: 0.42, curl: -0.85, sweepAmount: 0 });
  const sweptIn = simulateFullShot({ existingStones: [], team: 'player', aimAngle: 0, power: 0.42, curl: 0.85, sweepAmount: 1 });

  assert.ok(unsweptIn.delivered.y > 40, `Positive curl must bend +y (got y=${unsweptIn.delivered.y.toFixed(1)})`);
  assert.ok(unsweptOut.delivered.y < -40, `Negative curl must bend -y (got y=${unsweptOut.delivered.y.toFixed(1)})`);
  assert.ok(sweptIn.delivered.x > unsweptIn.delivered.x + 120, `Sweeping must significantly extend slide (unswept=${unsweptIn.delivered.x.toFixed(1)}, swept=${sweptIn.delivered.x.toFixed(1)})`);
  assert.ok(sweptIn.delivered.y < unsweptIn.delivered.y - 12, `Sweeping must straighten curl (unsweptY=${unsweptIn.delivered.y.toFixed(1)}, sweptY=${sweptIn.delivered.y.toFixed(1)})`);

  // 3. Elastic collision momentum transfer (take-out)
  resetStoneIdCounter(10);
  const target = createStone({ team: 'ai', x: SHEET.teeX, y: 0 });
  const hitRes = simulateFullShot({ existingStones: [target], team: 'player', aimAngle: 0, power: 0.82, curl: 0 });
  const targetAfter = hitRes.stones.find((s) => s.id === target.id);
  assert.equal(targetAfter.active, false, 'Hard center take-out should knock target out over backline');
  assert.equal(hitRes.delivered.active, true, 'Shooter should stick in play after clean nose hit');
  assert.ok(isInHouse(hitRes.delivered), 'Shooter should stick inside the house on nose hit');

  // 4. Side board out of bounds
  const wideShot = simulateFullShot({ existingStones: [], team: 'player', aimAngle: 0.26, power: 0.85, curl: 0.5 });
  assert.equal(wideShot.delivered.active, false, 'Wide shot must exit side board');
  assert.equal(wideShot.delivered.removedReason, 'board', 'Wide shot reason must be board');

  // 5. Free Guard Zone (5-rock rule) enforcement
  resetStoneIdCounter(50);
  const matchFgz = createMatchState({ totalEnds: 4, initialHammer: 'ai' });
  matchFgz.stonesDeliveredInEnd = 2; // Rock 3: FGZ active!
  const fgzGuard = createStone({ team: 'ai', x: 1040, y: 0 });
  assert.equal(isInFreeGuardZone(fgzGuard), true, 'Opponent stone at x=1040 must be in FGZ');
  const snap = capturePreShotSnapshot([fgzGuard], 'player', matchFgz);
  const fgzHit = simulateFullShot({ existingStones: [fgzGuard], team: 'player', aimAngle: 0, power: 0.92, curl: 0 });
  const fgzOutcome = enforcePostShotRules({
    stones: fgzHit.stones,
    deliveredStone: fgzHit.delivered,
    preShotSnapshot: snap,
    match: matchFgz,
  });
  assert.equal(fgzOutcome.fgzRestored, true, 'Removing opponent FGZ stone on rock 3 must trigger FGZ restoration');
  assert.equal(fgzOutcome.stones.length, 1, 'Restored sheet must contain only the original pre-shot stones');
  assert.equal(fgzOutcome.stones[0].x, 1040, 'Restored guard must return to exact pre-shot position');

  // On rock 6 (stonesDeliveredInEnd = 5), FGZ is NO LONGER active -> removal is legal!
  matchFgz.stonesDeliveredInEnd = 5;
  const snapLate = capturePreShotSnapshot([fgzGuard], 'player', matchFgz);
  const fgzOutcomeLate = enforcePostShotRules({
    stones: fgzHit.stones,
    deliveredStone: fgzHit.delivered,
    preShotSnapshot: snapLate,
    match: matchFgz,
  });
  assert.equal(fgzOutcomeLate.fgzRestored, false, 'Removing FGZ stone after 5 rocks must be legal');

  // 6. Scoring, Hammer Passing, Blank End, Steal, Extra End
  resetStoneIdCounter(100);
  const match = createMatchState({ totalEnds: 2, initialHammer: 'ai' });
  const houseStones = [
    createStone({ team: 'player', x: SHEET.teeX - 10, y: 0 }), // closest (10)
    createStone({ team: 'player', x: SHEET.teeX + 32, y: 0 }), // 2nd closest (32)
    createStone({ team: 'ai', x: SHEET.teeX, y: 55 }), // 3rd closest (55)
    createStone({ team: 'player', x: SHEET.teeX, y: 90 }), // outside ai's closest -> doesn't count
    createStone({ team: 'player', x: SHEET.teeX - 240, y: 0 }), // outside house -> doesn't count
  ];
  const ev = evaluateHouse(houseStones);
  assert.equal(ev.scoringTeam, 'player');
  assert.equal(ev.points, 2, 'Only the 2 player stones closer than AI closest should count');

  // End 1: Player steals 2 against AI hammer -> AI keeps/receives hammer!
  const end1 = scoreCurrentEnd(match, houseStones);
  assert.equal(end1.endRecord.isSteal, true, 'Scoring without hammer must be flagged as a steal');
  assert.equal(match.scores.player, 2);
  assert.equal(match.hammer, 'ai', 'Non-scoring team (AI) gets hammer next end');

  // End 2: Blank end (empty house) -> Hammer stays with AI, and match ends since score is 2-0!
  startNextEnd(match);
  assert.equal(match.currentEnd, 2);
  const end2Blank = scoreCurrentEnd(match, []);
  assert.equal(end2Blank.endRecord.isBlank, true);
  assert.equal(match.hammer, 'ai', 'Blank end must retain hammer');
  assert.equal(end2Blank.matchComplete, true, 'Non-tied score after final end must finish match');
  assert.equal(match.winner, 'player');

  // Extra End check: tied 2-2 after 2 ends -> must require extra end!
  const tieMatch = createMatchState({ totalEnds: 2, initialHammer: 'ai' });
  scoreCurrentEnd(tieMatch, [createStone({ team: 'player', x: SHEET.teeX, y: 0 })]); // 1-0, hammer -> ai
  startNextEnd(tieMatch);
  const end2Tie = scoreCurrentEnd(tieMatch, [createStone({ team: 'ai', x: SHEET.teeX, y: 0 })]); // 1-1, hammer -> player
  assert.equal(end2Tie.needsExtraEnd, true, 'Tied match after regulation must require Extra End');
  assert.equal(end2Tie.matchComplete, false);
  assert.equal(tieMatch.hammer, 'player', 'Player receives hammer for extra end after AI scored');
  startNextEnd(tieMatch);
  assert.equal(tieMatch.isExtraEnd, true, 'End 3 of 2-end match must be flagged as Extra End');

  // 7. AI Skip sanity across all 3 difficulties
  for (const diff of ['club', 'pro', 'olympic']) {
    const aiMatch = createMatchState({ totalEnds: 4, difficulty: diff, initialHammer: 'ai' });
    const plan = planAiShot(houseStones, aiMatch);
    assert.ok(Number.isFinite(plan.aimAngle) && Number.isFinite(plan.power) && Number.isFinite(plan.curl));
    assert.ok(plan.power >= 0.15 && plan.power <= 0.98);
  }

  console.log('ALL PHYSICS & CURLING RULE UNIT TESTS PASSED!');
  console.log(`Calibration: guardX=${guardShot.delivered.x.toFixed(1)}, teeX=${teeShot.delivered.x.toFixed(1)} (target ${SHEET.teeX}), unsweptY=${unsweptIn.delivered.y.toFixed(1)}, sweptX=${sweptIn.delivered.x.toFixed(1)}, sweptY=${sweptIn.delivered.y.toFixed(1)}`);
}

runTests();
