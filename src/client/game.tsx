import './index.css';

import React, { StrictMode, useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  DailyStateResponse,
  Difficulty,
  UserDailyRecord,
} from '../shared/api.js';
import type { PuzzleData } from '../shared/puzzle.js';
import {
  canStepTo,
  computeMedalAndScore,
  formatDuration,
  generateDailyPuzzle,
  generatePuzzle,
  getNextHint,
  getNodeOrderMap,
  getPuzzleNumber,
  getUtcDateKey,
  validateSolution,
} from '../shared/puzzle.js';
import { LeaderboardView } from './components/LeaderboardView.js';
import { PulseBoard } from './components/PulseBoard.js';
import { VictoryModal } from './components/VictoryModal.js';
import {
  fetchDailyState,
  shareResultComment,
  submitDailyCompletion,
} from './lib/apiClient.js';
import {
  isMuted,
  playBacktrack,
  playError,
  playHint,
  playNodeHit,
  playStep,
  playVictory,
  setMuted,
} from './lib/sound.js';

type ActiveTab = 'daily' | 'practice' | 'leaderboard';

export const GameApp: React.FC = () => {
  const initialDate = useMemo(() => getUtcDateKey(), []);
  const [dailyState, setDailyState] = useState<DailyStateResponse | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('daily');
  const [practiceDifficulty, setPracticeDifficulty] = useState<Difficulty>('easy');
  const [practiceRound, setPracticeRound] = useState<number>(1);

  const dateKey = dailyState?.dateKey ?? initialDate;
  const puzzleNumber = dailyState?.puzzleNumber ?? getPuzzleNumber(dateKey);

  const dailyPuzzle = useMemo(() => generateDailyPuzzle(dateKey), [dateKey]);
  const practicePuzzle = useMemo(
    () => generatePuzzle(`pulsegrid:practice:${practiceDifficulty}:${practiceRound}`, practiceDifficulty),
    [practiceDifficulty, practiceRound]
  );

  const activePuzzle: PuzzleData =
    activeTab === 'practice' ? practicePuzzle : dailyPuzzle;

  const [path, setPath] = useState<number[]>([]);
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [startedAtMs, setStartedAtMs] = useState<number | null>(null);
  const [backtracks, setBacktracks] = useState<number>(0);
  const [hintsUsed, setHintsUsed] = useState<number>(0);
  const [hintCell, setHintCell] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string>('Tap or drag from Node 1 to energize every cell.');
  const [isCompletedLocally, setIsCompletedLocally] = useState<boolean>(false);
  const [practiceRecord, setPracticeRecord] = useState<UserDailyRecord | null>(null);
  const [showVictory, setShowVictory] = useState<boolean>(false);
  const [showRules, setShowRules] = useState<boolean>(false);
  const [muted, setMutedState] = useState<boolean>(() => isMuted());
  const [isRefreshingBoard, setIsRefreshingBoard] = useState<boolean>(false);

  const refreshDaily = useCallback(async () => {
    setIsRefreshingBoard(true);
    try {
      const state = await fetchDailyState(initialDate);
      setDailyState(state);
    } finally {
      setIsRefreshingBoard(false);
    }
  }, [initialDate]);

  useEffect(() => {
    let active = true;
    void fetchDailyState(initialDate)
      .then((state) => {
        if (!active) return;
        setDailyState(state);
        if (state.userRecord) {
          const solved = generateDailyPuzzle(state.dateKey);
          setPath(solved.solutionPath);
          setElapsedMs(state.userRecord.timeMs);
          setBacktracks(state.userRecord.backtracks);
          setHintsUsed(state.userRecord.hintsUsed);
          setIsCompletedLocally(true);
          setStartedAtMs(null);
          setHintCell(null);
          setFeedback(
            `Already completed Daily #${state.puzzleNumber}! View your score or try Practice.`
          );
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [initialDate]);

  // Live timer while puzzle is active
  useEffect(() => {
    if (startedAtMs === null || isCompletedLocally || activeTab === 'leaderboard') {
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - startedAtMs);
    }, 200);
    return () => window.clearInterval(timer);
  }, [startedAtMs, isCompletedLocally, activeTab]);

  const resetBoardState = useCallback((customMsg?: string) => {
    setPath([]);
    setElapsedMs(0);
    setStartedAtMs(null);
    setBacktracks(0);
    setHintsUsed(0);
    setHintCell(null);
    setIsCompletedLocally(false);
    setPracticeRecord(null);
    setShowVictory(false);
    setFeedback(customMsg ?? 'Tap or drag from Node 1 to energize every cell.');
  }, []);

  const handleSwitchTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    if (tab === 'practice') {
      resetBoardState('Practice mode — unlimited boards, zero leaderboard pressure.');
    } else if (tab === 'daily') {
      if (dailyState?.userRecord) {
        setPath(dailyPuzzle.solutionPath);
        setElapsedMs(dailyState.userRecord.timeMs);
        setBacktracks(dailyState.userRecord.backtracks);
        setHintsUsed(dailyState.userRecord.hintsUsed);
        setIsCompletedLocally(true);
        setStartedAtMs(null);
        setHintCell(null);
        setFeedback(`Already completed Daily #${puzzleNumber}! View your score or try Practice.`);
      } else {
        resetBoardState();
      }
    }
  };

  const handleSelectDifficulty = (diff: Difficulty) => {
    setPracticeDifficulty(diff);
    setPracticeRound((r) => r + 1);
    resetBoardState(`New ${diff.toUpperCase()} board ready!`);
  };

  const handleNewPracticeBoard = () => {
    setPracticeRound((r) => r + 1);
    resetBoardState('Fresh circuit generated!');
  };

  const nodeMap = useMemo(() => getNodeOrderMap(activePuzzle), [activePuzzle]);

  const nextTargetOrder = useMemo(() => {
    let visitedNodes = 0;
    for (const cell of path) {
      if (nodeMap.has(cell)) visitedNodes += 1;
    }
    return Math.min(activePuzzle.nodes.length, visitedNodes + 1);
  }, [path, nodeMap, activePuzzle.nodes.length]);

  const handleCompletePuzzle = useCallback(
    async (finalPath: number[], finalTimeMs: number, finalBacktracks: number, finalHints: number) => {
      const validation = validateSolution(activePuzzle, finalPath);
      if (!validation.valid) {
        playError();
        setFeedback(validation.reason);
        return;
      }

      setIsCompletedLocally(true);
      setStartedAtMs(null);
      setElapsedMs(finalTimeMs);
      setHintCell(null);
      playVictory();
      setFeedback('Circuit energized! Saving result...');

      if (activeTab === 'daily') {
        try {
          const res = await submitDailyCompletion({
            dateKey,
            path: finalPath,
            timeMs: finalTimeMs,
            backtracks: finalBacktracks,
            hintsUsed: finalHints,
          });
          setDailyState((prev) =>
            prev
              ? {
                  ...prev,
                  streak: res.streak,
                  bestStreak: res.bestStreak,
                  totalSolvers: res.totalSolvers,
                  avgTimeMs: res.avgTimeMs,
                  userRecord: res.record,
                  leaderboard: res.leaderboard,
                }
              : null
          );
          setFeedback(`Daily #${puzzleNumber} cleared!`);
          setShowVictory(true);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Failed to submit solution.';
          setFeedback(msg);
        }
      } else {
        const { medal, score } = computeMedalAndScore(
          finalTimeMs,
          finalBacktracks,
          finalHints,
          activePuzzle.parTimeSec
        );
        setPracticeRecord({
          timeMs: finalTimeMs,
          backtracks: finalBacktracks,
          hintsUsed: finalHints,
          medal,
          score,
          rank: 1,
          percentile: 100,
          sharedToComments: false,
          completedAt: Date.now(),
        });
        setFeedback('Practice circuit cleared!');
        setShowVictory(true);
      }
    },
    [activePuzzle, activeTab, dateKey, puzzleNumber]
  );

  const handleStepTo = useCallback(
    (cell: number) => {
      if (isCompletedLocally) return;

      const check = canStepTo(activePuzzle, path, cell);
      if (!check.allowed) {
        playError();
        setFeedback(check.reason);
        return;
      }

      const now = Date.now();
      const effectiveStart = startedAtMs ?? now;
      if (startedAtMs === null) {
        setStartedAtMs(now);
      }

      const nextPath = [...path, cell];
      setPath(nextPath);
      setHintCell(null);

      const nodeOrder = nodeMap.get(cell);
      const totalCells = activePuzzle.size * activePuzzle.size;

      if (nextPath.length === totalCells) {
        const finalTimeMs = Math.max(500, now - effectiveStart);
        void handleCompletePuzzle(nextPath, finalTimeMs, backtracks, hintsUsed);
        return;
      }

      if (nodeOrder !== undefined) {
        playNodeHit(nodeOrder);
        setFeedback(`Node ${nodeOrder} connected! Next: Node ${nodeOrder + 1}`);
      } else {
        playStep(nextPath.length, totalCells);
        setFeedback(`Energizing ${nextPath.length}/${totalCells} cells...`);
      }
    },
    [
      isCompletedLocally,
      activePuzzle,
      path,
      startedAtMs,
      nodeMap,
      backtracks,
      hintsUsed,
      handleCompletePuzzle,
    ]
  );

  const handleRewindToIndex = useCallback(
    (targetIdx: number) => {
      if (isCompletedLocally) return;
      if (targetIdx < 0 || targetIdx >= path.length - 1) return;
      setPath((prev) => prev.slice(0, targetIdx + 1));
      setBacktracks((b) => b + 1);
      setHintCell(null);
      playBacktrack();
      setFeedback('Rewound circuit path.');
    },
    [isCompletedLocally, path.length]
  );

  const handleUndoOne = useCallback(() => {
    if (isCompletedLocally || path.length === 0) return;
    setPath((prev) => prev.slice(0, prev.length - 1));
    setBacktracks((b) => b + 1);
    setHintCell(null);
    playBacktrack();
    setFeedback('Stepped back 1 cell.');
  }, [isCompletedLocally, path.length]);

  const handleHint = useCallback(() => {
    if (isCompletedLocally) return;
    const hint = getNextHint(activePuzzle, path);
    if (hint.type === 'complete') return;

    playHint();
    setHintsUsed((h) => h + 1);
    if (startedAtMs === null) {
      setStartedAtMs(Date.now());
    }

    if (hint.type === 'rewind') {
      setPath((prev) => prev.slice(0, hint.validPrefixLength));
      setHintCell(hint.nextCell);
      setFeedback('Rewound off-track branch — follow the pulsing gold cell!');
    } else {
      setHintCell(hint.nextCell);
      setFeedback('Follow the pulsing gold cell to stay on the circuit!');
    }
  }, [isCompletedLocally, activePuzzle, path, startedAtMs]);

  const handleRejected = useCallback((reason: string) => {
    playError();
    setFeedback(reason);
  }, []);

  // Keyboard navigation support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeTab === 'leaderboard' || showVictory || showRules) return;
      const key = e.key.toLowerCase();

      if (key === 'z' || key === 'backspace') {
        e.preventDefault();
        handleUndoOne();
        return;
      }
      if (key === 'h') {
        e.preventDefault();
        handleHint();
        return;
      }
      if (key === 'r' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        if (!isCompletedLocally) resetBoardState();
        return;
      }

      const dirOffsets: Record<string, [number, number]> = {
        arrowup: [-1, 0],
        w: [-1, 0],
        arrowdown: [1, 0],
        s: [1, 0],
        arrowleft: [0, -1],
        a: [0, -1],
        arrowright: [0, 1],
        d: [0, 1],
      };

      const delta = dirOffsets[key];
      if (!delta) return;
      e.preventDefault();

      if (path.length === 0) {
        const startCell = activePuzzle.nodes[0]?.cell;
        if (startCell !== undefined) handleStepTo(startCell);
        return;
      }

      const head = path[path.length - 1]!;
      const r = Math.floor(head / activePuzzle.size) + delta[0];
      const c = (head % activePuzzle.size) + delta[1];
      if (r < 0 || r >= activePuzzle.size || c < 0 || c >= activePuzzle.size) {
        return;
      }
      const nextCell = r * activePuzzle.size + c;
      if (path.length >= 2 && nextCell === path[path.length - 2]) {
        handleUndoOne();
      } else {
        handleStepTo(nextCell);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    showVictory,
    showRules,
    isCompletedLocally,
    path,
    activePuzzle,
    handleStepTo,
    handleUndoOne,
    handleHint,
    resetBoardState,
  ]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
  };

  const activeRecord = activeTab === 'daily' ? dailyState?.userRecord ?? null : practiceRecord;
  const totalCells = activePuzzle.size * activePuzzle.size;

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 px-3 py-3 text-slate-100">
      <div className="mx-auto flex w-full max-w-lg flex-col gap-3">
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/90 px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-emerald-400 text-base">
              ⚡
            </span>
            <div>
              <h1 className="text-sm font-extrabold text-white leading-tight">
                PulseGrid
              </h1>
              <p className="text-[11px] text-slate-400">
                u/{dailyState?.username ?? 'redditor'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-300">
              🔥 {dailyState?.streak ?? 0}
            </span>
            <button
              type="button"
              onClick={toggleMute}
              title={muted ? 'Unmute audio' : 'Mute audio'}
              className="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-semibold hover:border-cyan-400"
            >
              {muted ? '🔇' : '🔊'}
            </button>
            <button
              type="button"
              onClick={() => setShowRules(true)}
              title="How to play"
              className="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-bold hover:border-cyan-400"
            >
              ?
            </button>
          </div>
        </header>

        {/* Mode Switcher */}
        <nav
          className="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 p-1"
          aria-label="Game modes"
        >
          <button
            type="button"
            onClick={() => handleSwitchTab('daily')}
            className={`cursor-pointer rounded-lg py-1.5 text-xs font-bold transition ${
              activeTab === 'daily'
                ? 'bg-indigo-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            ⚡ Daily #{puzzleNumber}
          </button>
          <button
            type="button"
            onClick={() => handleSwitchTab('practice')}
            className={`cursor-pointer rounded-lg py-1.5 text-xs font-bold transition ${
              activeTab === 'practice'
                ? 'bg-indigo-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            ♾️ Practice
          </button>
          <button
            type="button"
            onClick={() => handleSwitchTab('leaderboard')}
            className={`cursor-pointer rounded-lg py-1.5 text-xs font-bold transition ${
              activeTab === 'leaderboard'
                ? 'bg-indigo-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            🏆 Ranks
          </button>
        </nav>

        {activeTab === 'leaderboard' ? (
          <LeaderboardView
            puzzleNumber={puzzleNumber}
            dateKey={dateKey}
            currentUsername={dailyState?.username ?? 'redditor'}
            totalSolvers={dailyState?.totalSolvers ?? 0}
            avgTimeMs={dailyState?.avgTimeMs ?? 0}
            entries={dailyState?.leaderboard ?? []}
            onRefresh={() => {
              void refreshDaily();
            }}
            isLoading={isRefreshingBoard}
          />
        ) : (
          <>
            {activeTab === 'practice' && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2">
                <div className="flex gap-1.5">
                  {(['easy', 'daily', 'hard'] as Difficulty[]).map((diff) => (
                    <button
                      key={diff}
                      type="button"
                      onClick={() => handleSelectDifficulty(diff)}
                      className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-bold capitalize transition ${
                        practiceDifficulty === diff
                          ? 'bg-cyan-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {diff === 'easy' ? '5×5 Easy' : diff === 'daily' ? '6×6 Standard' : '7×7 Hard'}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleNewPracticeBoard}
                  className="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:border-emerald-400"
                >
                  New Board
                </button>
              </div>
            )}

            {/* HUD Metrics */}
            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="rounded-xl border border-slate-800 bg-slate-900/90 py-1.5">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Time</div>
                <div className="text-sm font-bold text-cyan-300">{formatDuration(elapsedMs)}</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/90 py-1.5">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Cells</div>
                <div className="text-sm font-bold text-white">
                  {path.length}/{totalCells}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/90 py-1.5">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Next Node</div>
                <div className="text-sm font-bold text-emerald-300">
                  {isCompletedLocally ? 'Done' : `#${nextTargetOrder}`}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/90 py-1.5">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Undos / Hints</div>
                <div className="text-sm font-bold text-slate-200">
                  {backtracks} / {hintsUsed}
                </div>
              </div>
            </div>

            {/* Interactive Circuit Grid */}
            <PulseBoard
              puzzle={activePuzzle}
              path={path}
              hintCell={hintCell}
              disabled={isCompletedLocally}
              onStepTo={handleStepTo}
              onRewindToIndex={handleRewindToIndex}
              onRejected={handleRejected}
            />

            {/* Status Feedback Pill */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2 text-center text-xs font-medium text-cyan-200">
              {feedback}
            </div>

            {/* Bottom Action Controls */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={isCompletedLocally || path.length === 0}
                onClick={handleUndoOne}
                className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-xs font-bold text-slate-100 hover:border-cyan-400 disabled:cursor-not-allowed disabled:opacity-45"
              >
                ↩ Undo (Z)
              </button>
              <button
                type="button"
                disabled={isCompletedLocally}
                onClick={handleHint}
                className="cursor-pointer rounded-xl border border-amber-500/40 bg-amber-500/15 py-2.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-45"
              >
                💡 Hint (H)
              </button>
              {activeTab === 'daily' && dailyState?.userRecord ? (
                <button
                  type="button"
                  onClick={() => setShowVictory(true)}
                  className="cursor-pointer rounded-xl bg-emerald-500 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                >
                  🏆 Score Card
                </button>
              ) : (
                <button
                  type="button"
                  disabled={path.length === 0}
                  onClick={() => resetBoardState()}
                  className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-xs font-bold text-slate-100 hover:border-rose-400 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  ↻ Reset (R)
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {/* Victory Modal */}
      {activeRecord && (
        <VictoryModal
          isOpen={showVictory}
          isDaily={activeTab === 'daily'}
          dateKey={dateKey}
          puzzleNumber={puzzleNumber}
          puzzle={activePuzzle}
          record={activeRecord}
          streak={dailyState?.streak ?? 1}
          onShareComment={async (commentText) => {
            const res = await shareResultComment({ dateKey, commentText });
            if (res.ok) {
              setDailyState((prev) =>
                prev && prev.userRecord
                  ? {
                      ...prev,
                      userRecord: { ...prev.userRecord, sharedToComments: true },
                    }
                  : prev
              );
            }
            return { ok: res.ok, message: res.message };
          }}
          onClose={() => setShowVictory(false)}
          onPlayPractice={() => {
            setShowVictory(false);
            handleSwitchTab('practice');
          }}
        />
      )}

      {/* Rules Modal */}
      {showRules && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="How to play PulseGrid"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl animate-pop-in">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">How to Play PulseGrid</h2>
              <button
                type="button"
                onClick={() => setShowRules(false)}
                className="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-semibold"
              >
                ✕
              </button>
            </div>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-300">
              <li>
                <strong className="text-cyan-300">1. Start at Node 1:</strong> Tap or drag from Node 1 through adjacent cells (up, down, left, right).
              </li>
              <li>
                <strong className="text-cyan-300">2. Hit Nodes in Order:</strong> Visit nodes <strong>1 → 2 → 3 → ...</strong> sequentially.
              </li>
              <li>
                <strong className="text-emerald-300">3. Fill Every Cell:</strong> Every cell on the board must be energized before reaching the final node!
              </li>
              <li>
                <strong className="text-rose-300">4. Dodge Laser Walls:</strong> Glowing red barriers block passage between two cells.
              </li>
              <li>
                <strong className="text-amber-300">5. Controls:</strong> Drag on touch/mouse, tap any previous cell to rewind, or use Arrow keys / WASD + Z / H / R.
              </li>
            </ul>
            <button
              type="button"
              onClick={() => setShowRules(false)}
              className="mt-4 w-full cursor-pointer rounded-xl bg-indigo-600 py-2 text-xs font-bold text-white hover:bg-indigo-500"
            >
              Got it — Let&apos;s Play!
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GameApp />
  </StrictMode>
);
