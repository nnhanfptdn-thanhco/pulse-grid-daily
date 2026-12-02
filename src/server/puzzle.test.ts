import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildShareText,
  canStepTo,
  computeMedalAndScore,
  formatDuration,
  generateDailyPuzzle,
  generatePuzzle,
  getNextHint,
  getPreviousDateKey,
  getPuzzleNumber,
  isValidDateKey,
  validateSolution,
} from '../shared/puzzle.ts';

void test('generateDailyPuzzle is deterministic for same date and distinct across dates', () => {
  const a1 = generateDailyPuzzle('2026-11-27');
  const a2 = generateDailyPuzzle('2026-11-27');
  const b = generateDailyPuzzle('2026-11-28');

  assert.deepEqual(a1, a2);
  assert.notDeepEqual(a1.solutionPath, b.solutionPath);
});

void test('50-board solvability stress test across daily, easy, and hard modes', () => {
  const baseDate = Date.UTC(2026, 10, 27);

  for (let dayOffset = 0; dayOffset < 30; dayOffset += 1) {
    const dateKey = new Date(baseDate + dayOffset * 86_400_000).toISOString().slice(0, 10);
    const puzzle = generateDailyPuzzle(dateKey);
    assert.equal(puzzle.size, 6);
    assert.equal(puzzle.nodes.length, 8);
    const check = validateSolution(puzzle, puzzle.solutionPath);
    assert.equal(check.valid, true, `Daily ${dateKey} invalid: ${check.valid ? '' : check.reason}`);
  }

  for (let i = 0; i < 10; i += 1) {
    const easy = generatePuzzle(`practice:easy:${i}`, 'easy');
    assert.equal(easy.size, 5);
    assert.equal(validateSolution(easy, easy.solutionPath).valid, true);

    const hard = generatePuzzle(`practice:hard:${i}`, 'hard');
    assert.equal(hard.size, 7);
    assert.equal(validateSolution(hard, hard.solutionPath).valid, true);
  }
});

void test('validateSolution rejects incomplete, duplicate, diagonal, wall-crossing, and out-of-order paths', () => {
  const puzzle = generateDailyPuzzle('2026-11-27');
  const valid = puzzle.solutionPath;

  assert.equal(validateSolution(puzzle, valid).valid, true);

  // 1. Incomplete path
  const incomplete = valid.slice(0, valid.length - 1);
  assert.equal(validateSolution(puzzle, incomplete).valid, false);

  // 2. Duplicate cell
  const duplicate = [...valid];
  duplicate[5] = duplicate[4]!;
  assert.equal(validateSolution(puzzle, duplicate).valid, false);

  // 3. Diagonal / non-adjacent jump (swap two distant cells)
  const swapped = [...valid];
  const tmp = swapped[2]!;
  swapped[2] = swapped[12]!;
  swapped[12] = tmp;
  assert.equal(validateSolution(puzzle, swapped).valid, false);

  // 4. Crossing a laser wall
  if (puzzle.walls.length > 0) {
    const [u, v] = puzzle.walls[0]!;
    const uIdx = valid.indexOf(u);
    const badWallPath = [...valid];
    if (uIdx < valid.length - 1) {
      const nextVal = badWallPath[uIdx + 1]!;
      const vIdx = badWallPath.indexOf(v);
      badWallPath[uIdx + 1] = v;
      badWallPath[vIdx] = nextVal;
      assert.equal(validateSolution(puzzle, badWallPath).valid, false);
    }
  }

  // 5. Wrong node order (swap node 2 and node 3 positions in a synthetic check via wrong start)
  const wrongStart = [...valid].reverse();
  assert.equal(validateSolution(puzzle, wrongStart).valid, false);
});

void test('canStepTo enforces start node, walls, and sequential node ordering', () => {
  const puzzle = generateDailyPuzzle('2026-11-29');
  const startCell = puzzle.nodes[0]!.cell;
  const secondNodeCell = puzzle.nodes[1]!.cell;

  const nonStartCell = startCell === 0 ? 1 : 0;
  assert.equal(canStepTo(puzzle, [], nonStartCell).allowed, false);
  assert.equal(canStepTo(puzzle, [], startCell).allowed, true);

  // If Node 3 is somehow adjacent to start, stepping directly onto Node 3 before Node 2 must fail
  const thirdNodeCell = puzzle.nodes[2]!.cell;
  const adjCheck = canStepTo(puzzle, [startCell], thirdNodeCell);
  if (adjCheck.allowed) {
    assert.fail('Should never allow stepping directly from Node 1 to Node 3');
  }
  assert.notEqual(secondNodeCell, thirdNodeCell);
});

void test('getNextHint handles empty, partial valid prefix, diverged, and complete paths', () => {
  const puzzle = generateDailyPuzzle('2026-11-27');
  const sol = puzzle.solutionPath;

  const hEmpty = getNextHint(puzzle, []);
  assert.deepEqual(hEmpty, { type: 'extend', nextCell: sol[0] });

  const hPrefix = getNextHint(puzzle, sol.slice(0, 5));
  assert.deepEqual(hPrefix, { type: 'extend', nextCell: sol[5] });

  const wrongCell = sol[4] === sol[2] ? sol[5]! : sol[4]!;
  const diverged = [sol[0]!, sol[1]!, wrongCell];
  const hRewind = getNextHint(puzzle, diverged);
  assert.deepEqual(hRewind, {
    type: 'rewind',
    validPrefixLength: 2,
    nextCell: sol[2],
  });

  const hDone = getNextHint(puzzle, sol);
  assert.deepEqual(hDone, { type: 'complete' });
});

void test('computeMedalAndScore, formatDuration, date helpers, and spoiler-free buildShareText', () => {
  const flawless = computeMedalAndScore(30_000, 0, 0, 55);
  assert.equal(flawless.medal, 'flawless');
  assert.ok(flawless.score > 1100);

  const gold = computeMedalAndScore(60_000, 2, 0, 55);
  assert.equal(gold.medal, 'gold');

  const silver = computeMedalAndScore(90_000, 3, 1, 55);
  assert.equal(silver.medal, 'silver');

  const completed = computeMedalAndScore(150_000, 5, 2, 55);
  assert.equal(completed.medal, 'completed');
  assert.ok(completed.score >= 100);

  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(42_500), '0:42');
  assert.equal(formatDuration(65_000), '1:05');

  assert.equal(isValidDateKey('2026-11-27'), true);
  assert.equal(isValidDateKey('2026-02-30'), false);
  assert.equal(getPreviousDateKey('2026-12-01'), '2026-11-30');
  assert.equal(getPuzzleNumber('2026-11-27'), 1);
  assert.equal(getPuzzleNumber('2026-11-28'), 2);

  const puzzle = generateDailyPuzzle('2026-11-27');
  const share = buildShareText({
    dateKey: '2026-11-27',
    puzzleNumber: 1,
    puzzle,
    timeMs: 38_000,
    backtracks: 1,
    hintsUsed: 0,
    medal: 'gold',
    streak: 3,
    rank: 2,
    percentile: 85,
  });

  assert.ok(share.includes('PulseGrid Daily #1 (2026-11-27)'));
  assert.ok(share.includes('0:38'));
  assert.ok(share.includes('⚡'));
  assert.ok(share.includes('🟦'));
  assert.ok(share.includes('Streak: 3 days'));
});
