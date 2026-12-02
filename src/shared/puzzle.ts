import type { Difficulty, MedalTier } from './api.js';

export const EPOCH_DATE_KEY = '2026-11-27';

export interface PuzzleNode {
  cell: number;
  order: number;
}

export type WallEdge = readonly [number, number];

export interface PuzzleData {
  id: string;
  size: number;
  nodes: PuzzleNode[];
  walls: WallEdge[];
  solutionPath: number[];
  parTimeSec: number;
  difficulty: Difficulty;
}

export type ValidationResult =
  | { valid: true }
  | { valid: false; reason: string };

export type StepCheckResult =
  | { allowed: true }
  | { allowed: false; reason: string };

export type HintResult =
  | { type: 'extend'; nextCell: number }
  | { type: 'rewind'; validPrefixLength: number; nextCell: number }
  | { type: 'complete' };

interface DifficultyConfig {
  size: number;
  nodeCount: number;
  wallCount: number;
  parTimeSec: number;
}

const DIFFICULTY_CONFIGS: Record<Difficulty, DifficultyConfig> = {
  easy: { size: 5, nodeCount: 6, wallCount: 3, parTimeSec: 35 },
  daily: { size: 6, nodeCount: 8, wallCount: 5, parTimeSec: 55 },
  hard: { size: 7, nodeCount: 10, wallCount: 7, parTimeSec: 85 },
};

const MS_PER_DAY = 86_400_000;

export function getUtcDateKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function isValidDateKey(dateKey: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    return false;
  }
  const parts = dateKey.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() + 1 === month &&
    utc.getUTCDate() === day
  );
}

function parseDateKeyToUtcMs(dateKey: string): number {
  const parts = dateKey.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  return Date.UTC(year, month - 1, day);
}

export function getPreviousDateKey(dateKey: string): string {
  if (!isValidDateKey(dateKey)) {
    return getUtcDateKey();
  }
  const prevMs = parseDateKeyToUtcMs(dateKey) - MS_PER_DAY;
  return new Date(prevMs).toISOString().slice(0, 10);
}

export function getPuzzleNumber(dateKey: string): number {
  if (!isValidDateKey(dateKey)) {
    return 1;
  }
  const diffDays = Math.floor(
    (parseDateKeyToUtcMs(dateKey) - parseDateKeyToUtcMs(EPOCH_DATE_KEY)) / MS_PER_DAY
  );
  return Math.max(1, diffDays + 1);
}

export function hashSeed(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getOrthogonalNeighbors(cell: number, size: number): number[] {
  const row = Math.floor(cell / size);
  const col = cell % size;
  const neighbors: number[] = [];
  if (row > 0) neighbors.push((row - 1) * size + col);
  if (row < size - 1) neighbors.push((row + 1) * size + col);
  if (col > 0) neighbors.push(row * size + (col - 1));
  if (col < size - 1) neighbors.push(row * size + (col + 1));
  return neighbors;
}

export function areOrthogonallyAdjacent(a: number, b: number, size: number): boolean {
  if (a < 0 || b < 0 || a >= size * size || b >= size * size) {
    return false;
  }
  const ra = Math.floor(a / size);
  const ca = a % size;
  const rb = Math.floor(b / size);
  const cb = b % size;
  return Math.abs(ra - rb) + Math.abs(ca - cb) === 1;
}

export function normalizeWallEdge(a: number, b: number): WallEdge {
  return a < b ? [a, b] : [b, a];
}

export function hasWallBetween(
  a: number,
  b: number,
  walls: readonly WallEdge[]
): boolean {
  const minCell = a < b ? a : b;
  const maxCell = a < b ? b : a;
  for (const wall of walls) {
    if (wall[0] === minCell && wall[1] === maxCell) {
      return true;
    }
  }
  return false;
}

function reverseRange(arr: number[], start: number, end: number): void {
  let left = start;
  let right = end;
  while (left < right) {
    const tmp = arr[left]!;
    arr[left] = arr[right]!;
    arr[right] = tmp;
    left += 1;
    right -= 1;
  }
}

function createSnakePath(size: number): number[] {
  const path: number[] = [];
  for (let row = 0; row < size; row += 1) {
    if (row % 2 === 0) {
      for (let col = 0; col < size; col += 1) {
        path.push(row * size + col);
      }
    } else {
      for (let col = size - 1; col >= 0; col -= 1) {
        path.push(row * size + col);
      }
    }
  }
  return path;
}

function isCornerIndex(path: readonly number[], idx: number, size: number): boolean {
  if (idx <= 0 || idx >= path.length - 1) {
    return false;
  }
  const prev = path[idx - 1]!;
  const curr = path[idx]!;
  const next = path[idx + 1]!;
  const dr1 = Math.floor(curr / size) - Math.floor(prev / size);
  const dc1 = (curr % size) - (prev % size);
  const dr2 = Math.floor(next / size) - Math.floor(curr / size);
  const dc2 = (next % size) - (curr % size);
  return dr1 !== dr2 || dc1 !== dc2;
}

function selectWaypointIndices(
  path: readonly number[],
  size: number,
  nodeCount: number,
  rng: () => number
): number[] {
  const total = path.length;
  const intermediateTarget = Math.max(0, nodeCount - 2);
  const indices: number[] = [0];

  if (intermediateTarget > 0 && total > 2) {
    const span = total - 2;
    for (let m = 0; m < intermediateTarget; m += 1) {
      const start = 1 + Math.floor((m * span) / intermediateTarget);
      const rawEnd = Math.floor(((m + 1) * span) / intermediateTarget);
      const end = Math.min(total - 2, Math.max(start, rawEnd));

      const cornerCandidates: number[] = [];
      const fallbackCandidates: number[] = [];
      for (let i = start; i <= end; i += 1) {
        if (i <= (indices[indices.length - 1] ?? 0)) continue;
        fallbackCandidates.push(i);
        if (isCornerIndex(path, i, size)) {
          cornerCandidates.push(i);
        }
      }

      const pool = cornerCandidates.length > 0 ? cornerCandidates : fallbackCandidates;
      if (pool.length > 0) {
        const picked = pool[Math.floor(rng() * pool.length)]!;
        indices.push(picked);
      }
    }
  }

  indices.push(total - 1);
  return indices;
}

function buildWalls(
  solutionPath: readonly number[],
  size: number,
  wallCount: number,
  rng: () => number
): WallEdge[] {
  const pathEdges = new Set<string>();
  for (let i = 1; i < solutionPath.length; i += 1) {
    const a = solutionPath[i - 1]!;
    const b = solutionPath[i]!;
    const [u, v] = normalizeWallEdge(a, b);
    pathEdges.add(`${u}:${v}`);
  }

  const candidates: WallEdge[] = [];
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      const cell = row * size + col;
      if (col + 1 < size) {
        const right = row * size + (col + 1);
        if (!pathEdges.has(`${cell}:${right}`)) {
          candidates.push([cell, right]);
        }
      }
      if (row + 1 < size) {
        const down = (row + 1) * size + col;
        if (!pathEdges.has(`${cell}:${down}`)) {
          candidates.push([cell, down]);
        }
      }
    }
  }

  for (let i = candidates.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = candidates[i]!;
    candidates[i] = candidates[j]!;
    candidates[j] = tmp;
  }

  return candidates.slice(0, Math.min(wallCount, candidates.length));
}

export function generatePuzzle(seedKey: string, difficulty: Difficulty): PuzzleData {
  const cfg = DIFFICULTY_CONFIGS[difficulty];
  const rng = mulberry32(hashSeed(`${seedKey}:${difficulty}`));
  const totalCells = cfg.size * cfg.size;
  const path = createSnakePath(cfg.size);

  const iterations = totalCells * 18;
  for (let step = 0; step < iterations; step += 1) {
    const fromHead = rng() < 0.5;
    if (fromHead) {
      const head = path[0]!;
      const nextNeighbor = path[1]!;
      const options = getOrthogonalNeighbors(head, cfg.size).filter(
        (n) => n !== nextNeighbor
      );
      if (options.length === 0) continue;
      const target = options[Math.floor(rng() * options.length)]!;
      const targetIdx = path.indexOf(target);
      if (targetIdx >= 2) {
        reverseRange(path, 0, targetIdx - 1);
      }
    } else {
      const tail = path[totalCells - 1]!;
      const prevNeighbor = path[totalCells - 2]!;
      const options = getOrthogonalNeighbors(tail, cfg.size).filter(
        (n) => n !== prevNeighbor
      );
      if (options.length === 0) continue;
      const target = options[Math.floor(rng() * options.length)]!;
      const targetIdx = path.indexOf(target);
      if (targetIdx >= 0 && targetIdx <= totalCells - 3) {
        reverseRange(path, targetIdx + 1, totalCells - 1);
      }
    }
  }

  if (rng() < 0.5) {
    path.reverse();
  }

  const waypointIndices = selectWaypointIndices(path, cfg.size, cfg.nodeCount, rng);
  const nodes: PuzzleNode[] = waypointIndices.map((pathIdx, idx) => ({
    cell: path[pathIdx]!,
    order: idx + 1,
  }));

  const walls = buildWalls(path, cfg.size, cfg.wallCount, rng);

  return {
    id: seedKey,
    size: cfg.size,
    nodes,
    walls,
    solutionPath: path,
    parTimeSec: cfg.parTimeSec,
    difficulty,
  };
}

export function generateDailyPuzzle(dateKey: string): PuzzleData {
  return generatePuzzle(`pulsegrid:daily:${dateKey}`, 'daily');
}

export function getNodeOrderMap(puzzle: PuzzleData): Map<number, number> {
  const map = new Map<number, number>();
  for (const node of puzzle.nodes) {
    map.set(node.cell, node.order);
  }
  return map;
}

export function canStepTo(
  puzzle: PuzzleData,
  currentPath: readonly number[],
  nextCell: number
): StepCheckResult {
  const totalCells = puzzle.size * puzzle.size;
  if (!Number.isInteger(nextCell) || nextCell < 0 || nextCell >= totalCells) {
    return { allowed: false, reason: 'Cell is outside the grid.' };
  }

  const nodeMap = getNodeOrderMap(puzzle);
  const startNode = puzzle.nodes[0];
  const finalNode = puzzle.nodes[puzzle.nodes.length - 1];

  if (currentPath.length === 0) {
    if (startNode && nextCell !== startNode.cell) {
      return { allowed: false, reason: 'Start at Node 1!' };
    }
    return { allowed: true };
  }

  if (currentPath.includes(nextCell)) {
    return { allowed: false, reason: 'Cell already energized.' };
  }

  const lastCell = currentPath[currentPath.length - 1]!;
  if (!areOrthogonallyAdjacent(lastCell, nextCell, puzzle.size)) {
    return { allowed: false, reason: 'Move to an adjacent orthogonal cell.' };
  }

  if (hasWallBetween(lastCell, nextCell, puzzle.walls)) {
    return { allowed: false, reason: 'Blocked by a laser barrier!' };
  }

  let visitedNodes = 0;
  for (const cell of currentPath) {
    if (nodeMap.has(cell)) {
      visitedNodes += 1;
    }
  }

  const targetOrder = nodeMap.get(nextCell);
  if (targetOrder !== undefined) {
    const expectedOrder = visitedNodes + 1;
    if (targetOrder !== expectedOrder) {
      return {
        allowed: false,
        reason: `Visit Node ${expectedOrder} before Node ${targetOrder}!`,
      };
    }
    if (finalNode && targetOrder === finalNode.order && currentPath.length !== totalCells - 1) {
      return {
        allowed: false,
        reason: `Energize all remaining cells before finishing at Node ${finalNode.order}!`,
      };
    }
  }

  return { allowed: true };
}

export function validateSolution(
  puzzle: PuzzleData,
  path: readonly number[]
): ValidationResult {
  const totalCells = puzzle.size * puzzle.size;
  if (!Array.isArray(path) || path.length !== totalCells) {
    return {
      valid: false,
      reason: `Path must visit all ${totalCells} cells (got ${Array.isArray(path) ? path.length : 0}).`,
    };
  }

  const visited = new Set<number>();
  for (const cell of path) {
    if (!Number.isInteger(cell) || cell < 0 || cell >= totalCells) {
      return { valid: false, reason: 'Path contains an out-of-bounds cell.' };
    }
    if (visited.has(cell)) {
      return { valid: false, reason: 'Path visits a cell more than once.' };
    }
    visited.add(cell);
  }

  const firstNode = puzzle.nodes[0];
  const lastNode = puzzle.nodes[puzzle.nodes.length - 1];
  if (!firstNode || !lastNode) {
    return { valid: false, reason: 'Puzzle nodes are missing.' };
  }

  if (path[0] !== firstNode.cell) {
    return { valid: false, reason: 'Path must start at Node 1.' };
  }

  if (path[totalCells - 1] !== lastNode.cell) {
    return {
      valid: false,
      reason: `Path must finish at Node ${lastNode.order}.`,
    };
  }

  for (let i = 1; i < path.length; i += 1) {
    const prev = path[i - 1]!;
    const curr = path[i]!;
    if (!areOrthogonallyAdjacent(prev, curr, puzzle.size)) {
      return { valid: false, reason: `Non-adjacent step between ${prev} and ${curr}.` };
    }
    if (hasWallBetween(prev, curr, puzzle.walls)) {
      return { valid: false, reason: `Path crosses a laser barrier between ${prev} and ${curr}.` };
    }
  }

  const indexOfCell = new Map<number, number>();
  path.forEach((cell, idx) => indexOfCell.set(cell, idx));

  let prevPathIdx = -1;
  for (const node of puzzle.nodes) {
    const idx = indexOfCell.get(node.cell);
    if (idx === undefined || idx <= prevPathIdx) {
      return {
        valid: false,
        reason: `Nodes must be energized in ascending order (failed at Node ${node.order}).`,
      };
    }
    prevPathIdx = idx;
  }

  return { valid: true };
}

export function getNextHint(
  puzzle: PuzzleData,
  currentPath: readonly number[]
): HintResult {
  const sol = puzzle.solutionPath;
  let validPrefixLength = 0;
  const limit = Math.min(currentPath.length, sol.length);

  while (validPrefixLength < limit && currentPath[validPrefixLength] === sol[validPrefixLength]) {
    validPrefixLength += 1;
  }

  if (validPrefixLength === sol.length && currentPath.length === sol.length) {
    return { type: 'complete' };
  }

  const nextCell = sol[validPrefixLength]!;
  if (validPrefixLength === currentPath.length) {
    return { type: 'extend', nextCell };
  }

  return {
    type: 'rewind',
    validPrefixLength,
    nextCell,
  };
}

export function computeMedalAndScore(
  timeMs: number,
  backtracks: number,
  hintsUsed: number,
  parTimeSec: number
): { medal: MedalTier; score: number } {
  const safeTimeMs = Math.max(500, Math.round(timeMs));
  const safeBacktracks = Math.max(0, Math.round(backtracks));
  const safeHints = Math.max(0, Math.round(hintsUsed));
  const parMs = parTimeSec * 1000;

  let medal: MedalTier;
  if (safeHints === 0 && safeBacktracks === 0 && safeTimeMs <= parMs) {
    medal = 'flawless';
  } else if (safeHints === 0 && safeTimeMs <= Math.round(parMs * 1.35)) {
    medal = 'gold';
  } else if (safeHints <= 1 && safeTimeMs <= Math.round(parMs * 2.2)) {
    medal = 'silver';
  } else {
    medal = 'completed';
  }

  const timeDiffSec = (parMs - safeTimeMs) / 1000;
  const timeDelta =
    timeDiffSec >= 0 ? Math.min(300, timeDiffSec * 6) : Math.max(-550, timeDiffSec * 4);

  const medalBonus =
    medal === 'flawless' ? 150 : medal === 'gold' ? 75 : medal === 'silver' ? 25 : 0;

  const rawScore =
    1000 + timeDelta + medalBonus - safeBacktracks * 15 - safeHints * 100;

  return {
    medal,
    score: Math.max(100, Math.round(rawScore)),
  };
}

export function formatDuration(timeMs: number): string {
  const totalSec = Math.max(0, Math.floor(timeMs / 1000));
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

export function formatMedalLabel(medal: MedalTier): string {
  switch (medal) {
    case 'flawless':
      return '⚡ Flawless';
    case 'gold':
      return '🥇 Gold';
    case 'silver':
      return '🥈 Silver';
    case 'completed':
      return '🥉 Completed';
  }
}

export interface BuildShareTextParams {
  dateKey: string;
  puzzleNumber: number;
  puzzle: PuzzleData;
  timeMs: number;
  backtracks: number;
  hintsUsed: number;
  medal: MedalTier;
  streak: number;
  rank?: number;
  percentile?: number;
}

export function buildShareText(params: BuildShareTextParams): string {
  const {
    dateKey,
    puzzleNumber,
    puzzle,
    timeMs,
    backtracks,
    hintsUsed,
    medal,
    streak,
    rank,
    percentile,
  } = params;

  const nodeCells = new Set(puzzle.nodes.map((n) => n.cell));
  const gridLines: string[] = [];
  for (let row = 0; row < puzzle.size; row += 1) {
    let line = '';
    for (let col = 0; col < puzzle.size; col += 1) {
      const cell = row * puzzle.size + col;
      line += nodeCells.has(cell) ? '⚡' : '🟦';
    }
    gridLines.push(line);
  }

  const rankLine =
    rank !== undefined && percentile !== undefined
      ? `🏆 Rank #${rank} (Top ${Math.max(1, 100 - percentile)}%)`
      : '';

  const lines = [
    `⚡ PulseGrid Daily #${puzzleNumber} (${dateKey})`,
    `${formatMedalLabel(medal)} • ⏱️ ${formatDuration(timeMs)} • ↩️ ${backtracks} undo${backtracks === 1 ? '' : 's'} • 💡 ${hintsUsed} hint${hintsUsed === 1 ? '' : 's'}`,
    `🔥 Streak: ${streak} day${streak === 1 ? '' : 's'}${rankLine ? ` | ${rankLine}` : ''}`,
    '',
    ...gridLines,
  ];

  return lines.join('\n');
}
