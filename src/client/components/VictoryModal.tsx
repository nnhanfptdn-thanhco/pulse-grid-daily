import React, { useState } from 'react';
import type { UserDailyRecord } from '../../shared/api.js';
import type { PuzzleData } from '../../shared/puzzle.js';
import {
  buildShareText,
  formatDuration,
  formatMedalLabel,
} from '../../shared/puzzle.js';

interface VictoryModalProps {
  isOpen: boolean;
  isDaily: boolean;
  dateKey: string;
  puzzleNumber: number;
  puzzle: PuzzleData;
  record: UserDailyRecord;
  streak: number;
  onShareComment: (commentText: string) => Promise<{ ok: boolean; message: string }>;
  onClose: () => void;
  onPlayPractice: () => void;
}

export const VictoryModal: React.FC<VictoryModalProps> = ({
  isOpen,
  isDaily,
  dateKey,
  puzzleNumber,
  puzzle,
  record,
  streak,
  onShareComment,
  onClose,
  onPlayPractice,
}) => {
  const [copyStatus, setCopyStatus] = useState<string>('');
  const [shareStatus, setShareStatus] = useState<string>('');
  const [isSharing, setIsSharing] = useState<boolean>(false);

  if (!isOpen) return null;

  const shareText = isDaily
    ? buildShareText({
        dateKey,
        puzzleNumber,
        puzzle,
        timeMs: record.timeMs,
        backtracks: record.backtracks,
        hintsUsed: record.hintsUsed,
        medal: record.medal,
        streak,
        rank: record.rank,
        percentile: record.percentile,
      })
    : buildShareText({
        dateKey,
        puzzleNumber,
        puzzle,
        timeMs: record.timeMs,
        backtracks: record.backtracks,
        hintsUsed: record.hintsUsed,
        medal: record.medal,
        streak,
      });

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopyStatus('Copied spoiler-free card!');
    } catch {
      setCopyStatus('Clipboard blocked — copy manually from preview.');
    }
  };

  const handleShare = async () => {
    if (isSharing || record.sharedToComments) return;
    setIsSharing(true);
    setShareStatus('');
    try {
      const res = await onShareComment(shareText);
      setShareStatus(res.message);
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Circuit Complete"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl animate-pop-in">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300 border border-emerald-400/30">
              {formatMedalLabel(record.medal)}
            </span>
            <h2 className="mt-2 text-xl font-bold text-white">
              {isDaily ? `Daily #${puzzleNumber} Energized!` : 'Practice Circuit Cleared!'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-300 hover:bg-slate-700 cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="mt-4 grid grid-cols-4 gap-2 text-center">
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-2.5">
            <div className="text-[11px] text-slate-400">Time</div>
            <div className="text-base font-bold text-cyan-300">
              {formatDuration(record.timeMs)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-2.5">
            <div className="text-[11px] text-slate-400">Score</div>
            <div className="text-base font-bold text-emerald-300">{record.score}</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-2.5">
            <div className="text-[11px] text-slate-400">
              {isDaily ? 'Rank' : 'Undos'}
            </div>
            <div className="text-base font-bold text-indigo-300">
              {isDaily ? `#${record.rank}` : record.backtracks}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-2.5">
            <div className="text-[11px] text-slate-400">Streak</div>
            <div className="text-base font-bold text-amber-300">🔥 {streak}</div>
          </div>
        </div>

        {isDaily && (
          <p className="mt-2.5 text-center text-xs text-slate-400">
            Faster or cleaner than <strong className="text-slate-200">{record.percentile}%</strong> of today&apos;s solvers
          </p>
        )}

        <pre className="mt-3 max-h-40 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs leading-relaxed text-slate-200 whitespace-pre-wrap">
          {shareText}
        </pre>

        {(copyStatus || shareStatus) && (
          <p className="mt-2 text-center text-xs font-medium text-emerald-300">
            {shareStatus || copyStatus}
          </p>
        )}

        <div className="mt-4 flex flex-col gap-2">
          {isDaily && (
            <button
              type="button"
              disabled={isSharing || record.sharedToComments}
              onClick={() => {
                void handleShare();
              }}
              className="w-full cursor-pointer rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-orange-500 disabled:cursor-not-allowed disabled:opacity-55"
            >
              {record.sharedToComments
                ? '✓ Posted to Comments'
                : isSharing
                  ? 'Posting to Comments...'
                  : '💬 Post to Comments (Spoiler-Free)'}
            </button>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                void handleCopy();
              }}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-100 hover:border-cyan-400"
            >
              📋 Copy Result
            </button>
            <button
              type="button"
              onClick={onPlayPractice}
              className="cursor-pointer rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              Practice Unlimited →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
