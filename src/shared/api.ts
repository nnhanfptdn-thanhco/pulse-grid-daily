export type Difficulty = 'easy' | 'daily' | 'hard';

export type MedalTier = 'flawless' | 'gold' | 'silver' | 'completed';

export interface LeaderboardEntry {
  username: string;
  timeMs: number;
  backtracks: number;
  hintsUsed: number;
  medal: MedalTier;
  score: number;
  rank: number;
}

export interface UserDailyRecord {
  timeMs: number;
  backtracks: number;
  hintsUsed: number;
  medal: MedalTier;
  score: number;
  rank: number;
  percentile: number;
  sharedToComments: boolean;
  completedAt: number;
}

export interface DailyStateResponse {
  dateKey: string;
  puzzleNumber: number;
  username: string;
  postId: string;
  totalSolvers: number;
  avgTimeMs: number;
  streak: number;
  bestStreak: number;
  userRecord: UserDailyRecord | null;
  leaderboard: LeaderboardEntry[];
}

export interface CompleteRequest {
  dateKey: string;
  path: number[];
  timeMs: number;
  backtracks: number;
  hintsUsed: number;
}

export interface CompleteResponse {
  ok: true;
  record: UserDailyRecord;
  streak: number;
  bestStreak: number;
  totalSolvers: number;
  avgTimeMs: number;
  leaderboard: LeaderboardEntry[];
}

export interface ShareCommentRequest {
  dateKey: string;
  commentText: string;
}

export interface ShareCommentResponse {
  ok: boolean;
  alreadyShared: boolean;
  commentId?: string;
  message: string;
}

export interface ApiErrorResponse {
  status: 'error';
  message: string;
}
