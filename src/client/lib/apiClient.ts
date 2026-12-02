import type {
  CompleteRequest,
  CompleteResponse,
  DailyStateResponse,
  LeaderboardEntry,
  ShareCommentRequest,
  ShareCommentResponse,
  UserDailyRecord,
} from '../../shared/api.js';
import {
  computeMedalAndScore,
  generateDailyPuzzle,
  getPreviousDateKey,
  getPuzzleNumber,
  getUtcDateKey,
  validateSolution,
} from '../../shared/puzzle.js';

const LOCAL_STORE_KEY = 'pulsegrid_local_fallback_v1';

interface LocalFallbackStore {
  streak: number;
  bestStreak: number;
  lastDateKey: string | null;
  records: Record<string, UserDailyRecord>;
}

const SAMPLE_COMMUNITY_PLAYERS: Omit<LeaderboardEntry, 'rank'>[] = [
  { username: 'circuit_fox', timeMs: 36_400, backtracks: 0, hintsUsed: 0, medal: 'flawless', score: 1262 },
  { username: 'grid_wizard', timeMs: 44_200, backtracks: 1, hintsUsed: 0, medal: 'flawless', score: 1188 },
  { username: 'snoo_runner', timeMs: 53_800, backtracks: 2, hintsUsed: 0, medal: 'gold', score: 1052 },
  { username: 'pixel_otter', timeMs: 68_500, backtracks: 3, hintsUsed: 1, medal: 'silver', score: 876 },
];

function loadLocalStore(): LocalFallbackStore {
  try {
    const raw = localStorage.getItem(LOCAL_STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalFallbackStore>;
      return {
        streak: typeof parsed.streak === 'number' ? parsed.streak : 0,
        bestStreak: typeof parsed.bestStreak === 'number' ? parsed.bestStreak : 0,
        lastDateKey: typeof parsed.lastDateKey === 'string' ? parsed.lastDateKey : null,
        records: parsed.records && typeof parsed.records === 'object' ? parsed.records : {},
      };
    }
  } catch {
    // Ignore localStorage failures
  }
  return { streak: 0, bestStreak: 0, lastDateKey: null, records: {} };
}

function saveLocalStore(store: LocalFallbackStore): void {
  try {
    localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(store));
  } catch {
    // Ignore localStorage failures
  }
}

function buildLocalLeaderboard(
  store: LocalFallbackStore,
  dateKey: string
): LeaderboardEntry[] {
  const list: Omit<LeaderboardEntry, 'rank'>[] = [...SAMPLE_COMMUNITY_PLAYERS];
  const mine = store.records[dateKey];
  if (mine) {
    list.push({
      username: 'you (local)',
      timeMs: mine.timeMs,
      backtracks: mine.backtracks,
      hintsUsed: mine.hintsUsed,
      medal: mine.medal,
      score: mine.score,
    });
  }
  list.sort((a, b) => b.score - a.score || a.timeMs - b.timeMs);
  return list.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
}

function getLocalDailyState(dateKey: string): DailyStateResponse {
  const store = loadLocalStore();
  const userRecord = store.records[dateKey] ?? null;
  const leaderboard = buildLocalLeaderboard(store, dateKey);
  const totalSolvers = leaderboard.length;
  const totalMs = leaderboard.reduce((acc, row) => acc + row.timeMs, 0);

  return {
    dateKey,
    puzzleNumber: getPuzzleNumber(dateKey),
    username: 'redditor',
    postId: 'local-preview',
    totalSolvers,
    avgTimeMs: totalSolvers > 0 ? Math.round(totalMs / totalSolvers) : 0,
    streak: store.streak,
    bestStreak: store.bestStreak,
    userRecord,
    leaderboard,
  };
}

function completeLocally(req: CompleteRequest): CompleteResponse {
  const puzzle = generateDailyPuzzle(req.dateKey);
  const validation = validateSolution(puzzle, req.path);
  if (!validation.valid) {
    throw new Error(validation.reason);
  }

  const store = loadLocalStore();
  const existing = store.records[req.dateKey];
  if (existing) {
    const leaderboard = buildLocalLeaderboard(store, req.dateKey);
    const totalMs = leaderboard.reduce((acc, r) => acc + r.timeMs, 0);
    return {
      ok: true,
      record: existing,
      streak: store.streak,
      bestStreak: store.bestStreak,
      totalSolvers: leaderboard.length,
      avgTimeMs: Math.round(totalMs / Math.max(1, leaderboard.length)),
      leaderboard,
    };
  }

  const { medal, score } = computeMedalAndScore(
    req.timeMs,
    req.backtracks,
    req.hintsUsed,
    puzzle.parTimeSec
  );

  const prevDate = getPreviousDateKey(req.dateKey);
  if (store.lastDateKey === prevDate) {
    store.streak += 1;
  } else if (store.lastDateKey !== req.dateKey) {
    store.streak = 1;
  }
  store.bestStreak = Math.max(store.bestStreak, store.streak);
  store.lastDateKey = req.dateKey;

  const tentative: UserDailyRecord = {
    timeMs: req.timeMs,
    backtracks: req.backtracks,
    hintsUsed: req.hintsUsed,
    medal,
    score,
    rank: 1,
    percentile: 100,
    sharedToComments: false,
    completedAt: Date.now(),
  };
  store.records[req.dateKey] = tentative;

  const leaderboard = buildLocalLeaderboard(store, req.dateKey);
  const myEntry = leaderboard.find((e) => e.username === 'you (local)');
  const rank = myEntry ? myEntry.rank : leaderboard.length;
  const totalSolvers = leaderboard.length;
  const percentile =
    totalSolvers > 1
      ? Math.round(((totalSolvers - rank) / (totalSolvers - 1)) * 100)
      : 100;

  tentative.rank = rank;
  tentative.percentile = percentile;
  store.records[req.dateKey] = tentative;
  saveLocalStore(store);

  const totalMs = leaderboard.reduce((acc, r) => acc + r.timeMs, 0);
  return {
    ok: true,
    record: tentative,
    streak: store.streak,
    bestStreak: store.bestStreak,
    totalSolvers,
    avgTimeMs: Math.round(totalMs / Math.max(1, totalSolvers)),
    leaderboard,
  };
}

export async function fetchDailyState(
  dateKey: string = getUtcDateKey()
): Promise<DailyStateResponse> {
  try {
    const res = await fetch(`/api/daily?dateKey=${encodeURIComponent(dateKey)}`);
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      return getLocalDailyState(dateKey);
    }
    return (await res.json()) as DailyStateResponse;
  } catch {
    return getLocalDailyState(dateKey);
  }
}

export async function submitDailyCompletion(
  payload: CompleteRequest
): Promise<CompleteResponse> {
  try {
    const res = await fetch('/api/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return completeLocally(payload);
    }
    if (!res.ok) {
      const err = (await res.json()) as { message?: string };
      throw new Error(err.message || 'Failed to save completion.');
    }
    return (await res.json()) as CompleteResponse;
  } catch (err) {
    if (err instanceof TypeError) {
      return completeLocally(payload);
    }
    throw err;
  }
}

export async function shareResultComment(
  payload: ShareCommentRequest
): Promise<ShareCommentResponse> {
  try {
    const res = await fetch('/api/share-comment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        alreadyShared: false,
        message: 'Running outside Reddit — use "Copy Result" to paste anywhere!',
      };
    }
    return (await res.json()) as ShareCommentResponse;
  } catch {
    return {
      ok: false,
      alreadyShared: false,
      message: 'Could not reach Reddit comments API — use "Copy Result" instead!',
    };
  }
}
