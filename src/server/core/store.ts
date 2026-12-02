import { redis } from '@devvit/web/server';
import type {
  CompleteResponse,
  DailyStateResponse,
  LeaderboardEntry,
  MedalTier,
  UserDailyRecord,
} from '../../shared/api.js';
import { getPreviousDateKey, getPuzzleNumber } from '../../shared/puzzle.js';

function boardKey(dateKey: string): string {
  return `pg:daily:${dateKey}:board`;
}

function userMetaKey(dateKey: string, username: string): string {
  return `pg:daily:${dateKey}:meta:${username}`;
}

function statsKey(dateKey: string): string {
  return `pg:daily:${dateKey}:stats`;
}

function streakKey(username: string): string {
  return `pg:user:${username}:streak`;
}

function shareKey(dateKey: string, postId: string, username: string): string {
  return `pg:share:${dateKey}:${postId}:${username}`;
}

function computePercentile(rank: number, totalSolvers: number): number {
  if (totalSolvers <= 1) return 100;
  const clampedRank = Math.max(1, Math.min(rank, totalSolvers));
  return Math.max(
    0,
    Math.min(100, Math.round(((totalSolvers - clampedRank) / (totalSolvers - 1)) * 100))
  );
}

async function readStats(dateKey: string): Promise<{ totalSolvers: number; avgTimeMs: number }> {
  const raw = await redis.hGetAll(statsKey(dateKey));
  const solvers = Number.parseInt(raw.solvers ?? '0', 10) || 0;
  const totalTimeMs = Number.parseInt(raw.totalTimeMs ?? '0', 10) || 0;
  return {
    totalSolvers: solvers,
    avgTimeMs: solvers > 0 ? Math.round(totalTimeMs / solvers) : 0,
  };
}

async function readStreak(
  username: string
): Promise<{ current: number; best: number; lastDate: string | null }> {
  const raw = await redis.hGetAll(streakKey(username));
  return {
    current: Number.parseInt(raw.current ?? '0', 10) || 0,
    best: Number.parseInt(raw.best ?? '0', 10) || 0,
    lastDate: raw.lastDate || null,
  };
}

async function readUserRecord(
  dateKey: string,
  username: string
): Promise<UserDailyRecord | null> {
  const raw = await redis.get(userMetaKey(dateKey, username));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as UserDailyRecord;
  } catch {
    return null;
  }
}

async function getUserRank(dateKey: string, username: string): Promise<number> {
  const [ascRank, totalInSet] = await Promise.all([
    redis.zRank(boardKey(dateKey), username),
    redis.zCard(boardKey(dateKey)),
  ]);
  if (ascRank === undefined || totalInSet <= 0) {
    return Math.max(1, totalInSet);
  }
  return Math.max(1, totalInSet - ascRank);
}

async function getTopLeaderboard(
  dateKey: string,
  limit = 10
): Promise<LeaderboardEntry[]> {
  const topMembers = await redis.zRange(boardKey(dateKey), 0, limit - 1, {
    by: 'rank',
    reverse: true,
  });

  if (topMembers.length === 0) {
    return [];
  }

  const records = await Promise.all(
    topMembers.map((item) => readUserRecord(dateKey, item.member))
  );

  return topMembers.map((item, idx) => {
    const meta = records[idx];
    return {
      username: item.member,
      timeMs: meta?.timeMs ?? 0,
      backtracks: meta?.backtracks ?? 0,
      hintsUsed: meta?.hintsUsed ?? 0,
      medal: meta?.medal ?? 'completed',
      score: Math.round(item.score),
      rank: idx + 1,
    };
  });
}

export async function getDailyState(
  dateKey: string,
  username: string,
  postId: string
): Promise<DailyStateResponse> {
  const [stats, streakInfo, existingRecord, leaderboard, shared] = await Promise.all([
    readStats(dateKey),
    readStreak(username),
    readUserRecord(dateKey, username),
    getTopLeaderboard(dateKey, 10),
    hasSharedComment(dateKey, postId, username),
  ]);

  let userRecord = existingRecord;
  if (userRecord) {
    const rank = await getUserRank(dateKey, username);
    const total = Math.max(1, stats.totalSolvers);
    userRecord = {
      ...userRecord,
      rank,
      percentile: computePercentile(rank, total),
      sharedToComments: userRecord.sharedToComments || shared,
    };
  }

  return {
    dateKey,
    puzzleNumber: getPuzzleNumber(dateKey),
    username,
    postId,
    totalSolvers: stats.totalSolvers,
    avgTimeMs: stats.avgTimeMs,
    streak: streakInfo.current,
    bestStreak: streakInfo.best,
    userRecord,
    leaderboard,
  };
}

export async function recordDailyCompletion(params: {
  dateKey: string;
  username: string;
  postId: string;
  timeMs: number;
  backtracks: number;
  hintsUsed: number;
  medal: MedalTier;
  score: number;
}): Promise<CompleteResponse> {
  const { dateKey, username, postId, timeMs, backtracks, hintsUsed, medal, score } = params;

  const existing = await readUserRecord(dateKey, username);
  if (existing) {
    const [stats, streakInfo, leaderboard, rank, shared] = await Promise.all([
      readStats(dateKey),
      readStreak(username),
      getTopLeaderboard(dateKey, 10),
      getUserRank(dateKey, username),
      hasSharedComment(dateKey, postId, username),
    ]);

    const totalSolvers = Math.max(1, stats.totalSolvers);
    return {
      ok: true,
      record: {
        ...existing,
        rank,
        percentile: computePercentile(rank, totalSolvers),
        sharedToComments: existing.sharedToComments || shared,
      },
      streak: streakInfo.current,
      bestStreak: streakInfo.best,
      totalSolvers: stats.totalSolvers,
      avgTimeMs: stats.avgTimeMs,
      leaderboard,
    };
  }

  const streakInfo = await readStreak(username);
  const prevDate = getPreviousDateKey(dateKey);
  let nextStreak = streakInfo.current;
  if (streakInfo.lastDate === prevDate) {
    nextStreak += 1;
  } else if (streakInfo.lastDate !== dateKey) {
    nextStreak = 1;
  }
  const nextBest = Math.max(streakInfo.best, nextStreak);

  await Promise.all([
    redis.hSet(streakKey(username), {
      current: String(nextStreak),
      best: String(nextBest),
      lastDate: dateKey,
    }),
    redis.zAdd(boardKey(dateKey), { member: username, score }),
    redis.hIncrBy(statsKey(dateKey), 'solvers', 1),
    redis.hIncrBy(statsKey(dateKey), 'totalTimeMs', Math.max(500, Math.round(timeMs))),
  ]);

  const [stats, rank, shared] = await Promise.all([
    readStats(dateKey),
    getUserRank(dateKey, username),
    hasSharedComment(dateKey, postId, username),
  ]);

  const totalSolvers = Math.max(1, stats.totalSolvers);
  const record: UserDailyRecord = {
    timeMs: Math.max(500, Math.round(timeMs)),
    backtracks: Math.max(0, Math.round(backtracks)),
    hintsUsed: Math.max(0, Math.round(hintsUsed)),
    medal,
    score,
    rank,
    percentile: computePercentile(rank, totalSolvers),
    sharedToComments: shared,
    completedAt: Date.now(),
  };

  await redis.set(userMetaKey(dateKey, username), JSON.stringify(record));
  const leaderboard = await getTopLeaderboard(dateKey, 10);

  return {
    ok: true,
    record,
    streak: nextStreak,
    bestStreak: nextBest,
    totalSolvers: stats.totalSolvers,
    avgTimeMs: stats.avgTimeMs,
    leaderboard,
  };
}

export async function hasUserCompletedDaily(
  dateKey: string,
  username: string
): Promise<boolean> {
  const existing = await readUserRecord(dateKey, username);
  return existing !== null;
}

export async function hasSharedComment(
  dateKey: string,
  postId: string,
  username: string
): Promise<boolean> {
  const flag = await redis.get(shareKey(dateKey, postId, username));
  return flag === '1';
}

export async function markSharedComment(
  dateKey: string,
  postId: string,
  username: string
): Promise<void> {
  await redis.set(shareKey(dateKey, postId, username), '1');
  const existing = await readUserRecord(dateKey, username);
  if (existing && !existing.sharedToComments) {
    existing.sharedToComments = true;
    await redis.set(userMetaKey(dateKey, username), JSON.stringify(existing));
  }
}
