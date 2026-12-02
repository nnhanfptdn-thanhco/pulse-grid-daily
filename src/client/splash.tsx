import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import React, { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { DailyStateResponse } from '../shared/api.js';
import {
  formatDuration,
  formatMedalLabel,
  generateDailyPuzzle,
  getPuzzleNumber,
  getUtcDateKey,
} from '../shared/puzzle.js';
import { PulseBoard } from './components/PulseBoard.js';
import { fetchDailyState } from './lib/apiClient.js';

export const Splash: React.FC = () => {
  const initialDate = useMemo(() => getUtcDateKey(), []);
  const [dailyState, setDailyState] = useState<DailyStateResponse | null>(null);

  const dateKey = dailyState?.dateKey ?? initialDate;
  const puzzleNumber = dailyState?.puzzleNumber ?? getPuzzleNumber(dateKey);
  const todayPuzzle = useMemo(() => generateDailyPuzzle(dateKey), [dateKey]);

  useEffect(() => {
    let active = true;
    void fetchDailyState(initialDate)
      .then((state) => {
        if (active) setDailyState(state);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [initialDate]);

  const handleLaunchGame = (event: React.MouseEvent<HTMLButtonElement>) => {
    try {
      requestExpandedMode(event.nativeEvent, 'game');
    } catch {
      window.location.href = './game.html';
    }
  };

  const username = dailyState?.username ?? context.username ?? 'redditor';
  const totalSolvers = dailyState?.totalSolvers ?? 0;
  const avgTimeMs = dailyState?.avgTimeMs ?? 0;
  const streak = dailyState?.streak ?? 0;
  const userRecord = dailyState?.userRecord ?? null;

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-between overflow-hidden bg-gradient-to-b from-slate-950 via-slate-900 to-indigo-950 px-4 py-4 text-slate-100">
      <div className="pointer-events-none absolute -top-24 left-1/2 h-56 w-72 -translate-x-1/2 rounded-full bg-cyan-500/15 blur-3xl" />

      <header className="relative z-10 flex w-full max-w-md items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-emerald-400 text-base shadow-lg">
            ⚡
          </span>
          <div>
            <h1 className="text-sm font-extrabold tracking-tight text-white">
              PulseGrid Daily #{puzzleNumber}
            </h1>
            <p className="text-[11px] text-slate-400">
              {dateKey} • 1-Stroke Circuit Puzzle
            </p>
          </div>
        </div>
        <div className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-300">
          🔥 {streak}d streak
        </div>
      </header>

      <main className="relative z-10 my-2 flex w-full max-w-md flex-col items-center gap-2.5">
        <div className="animate-float-glow">
          <PulseBoard puzzle={todayPuzzle} path={[]} compact />
        </div>

        <p className="text-center text-xs text-slate-300 max-w-xs">
          Connect nodes <strong className="text-cyan-300">1 → {todayPuzzle.nodes.length}</strong> in one continuous path filling every cell. Dodge crimson laser walls!
        </p>

        <div className="flex flex-wrap items-center justify-center gap-2 text-[11px]">
          <span className="rounded-lg border border-slate-700/80 bg-slate-900/80 px-2.5 py-1 text-slate-300">
            👤 u/{username}
          </span>
          <span className="rounded-lg border border-slate-700/80 bg-slate-900/80 px-2.5 py-1 text-slate-300">
            👥 {totalSolvers} solved today
            {avgTimeMs > 0 ? ` • Avg ${formatDuration(avgTimeMs)}` : ''}
          </span>
        </div>

        {userRecord && (
          <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-1.5 text-center text-xs font-semibold text-emerald-300">
            {formatMedalLabel(userRecord.medal)} • {formatDuration(userRecord.timeMs)} • Rank #{userRecord.rank}
          </div>
        )}
      </main>

      <footer className="relative z-10 w-full max-w-md">
        <button
          type="button"
          onClick={handleLaunchGame}
          className="w-full cursor-pointer rounded-xl bg-gradient-to-r from-indigo-500 via-cyan-500 to-emerald-500 px-5 py-3 text-sm font-extrabold text-slate-950 shadow-[0_10px_28px_-6px_rgba(34,211,238,0.55)] transition hover:brightness-110 active:scale-[0.99]"
        >
          {userRecord ? 'View Daily Score & Practice →' : "⚡ Play Today's Puzzle"}
        </button>
      </footer>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
