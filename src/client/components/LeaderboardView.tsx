import React from 'react';
import type { LeaderboardEntry } from '../../shared/api.js';
import { formatDuration, formatMedalLabel } from '../../shared/puzzle.js';

interface LeaderboardViewProps {
  puzzleNumber: number;
  dateKey: string;
  currentUsername: string;
  totalSolvers: number;
  avgTimeMs: number;
  entries: LeaderboardEntry[];
  onRefresh: () => void;
  isLoading?: boolean;
}

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({
  puzzleNumber,
  dateKey,
  currentUsername,
  totalSolvers,
  avgTimeMs,
  entries,
  onRefresh,
  isLoading = false,
}) => {
  return (
    <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 p-4 text-slate-100">
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <h2 className="text-base font-bold text-white">
            Daily #{puzzleNumber} Leaderboard
          </h2>
          <p className="text-xs text-slate-400">
            {dateKey} • {totalSolvers} solver{totalSolvers === 1 ? '' : 's'}
            {avgTimeMs > 0 ? ` • Avg ${formatDuration(avgTimeMs)}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-cyan-400 disabled:opacity-50"
        >
          {isLoading ? '...' : '↻ Refresh'}
        </button>
      </div>

      {entries.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-400">
          No solvers yet today — complete Daily #{puzzleNumber} to claim Rank #1!
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          {entries.map((entry) => {
            const isMe =
              entry.username === currentUsername ||
              entry.username === 'you (local)';
            const rankBadge =
              entry.rank === 1
                ? '🥇'
                : entry.rank === 2
                  ? '🥈'
                  : entry.rank === 3
                    ? '🥉'
                    : `#${entry.rank}`;

            return (
              <div
                key={`${entry.rank}-${entry.username}`}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                  isMe
                    ? 'border-cyan-400/50 bg-cyan-500/15'
                    : 'border-slate-800 bg-slate-950/75'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-7 text-center font-bold text-sm">
                    {rankBadge}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-slate-100">
                      u/{entry.username}
                      {isMe ? ' (you)' : ''}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {formatMedalLabel(entry.medal)}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-bold text-emerald-300">
                    {entry.score} pts
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {formatDuration(entry.timeMs)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
