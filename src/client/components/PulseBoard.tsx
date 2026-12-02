import React, { useEffect, useMemo, useRef } from 'react';
import type { PuzzleData } from '../../shared/puzzle.js';
import { canStepTo, getNodeOrderMap } from '../../shared/puzzle.js';

interface PulseBoardProps {
  puzzle: PuzzleData;
  path: readonly number[];
  hintCell?: number | null;
  disabled?: boolean;
  compact?: boolean;
  onStepTo?: (cell: number) => void;
  onRewindToIndex?: (index: number) => void;
  onRejected?: (reason: string) => void;
}

export const PulseBoard: React.FC<PulseBoardProps> = ({
  puzzle,
  path,
  hintCell = null,
  disabled = false,
  compact = false,
  onStepTo,
  onRewindToIndex,
  onRejected,
}) => {
  const isDraggingRef = useRef(false);
  const lastRejectedCellRef = useRef<number | null>(null);

  useEffect(() => {
    const stopDrag = () => {
      isDraggingRef.current = false;
      lastRejectedCellRef.current = null;
    };
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);
    return () => {
      window.removeEventListener('pointerup', stopDrag);
      window.removeEventListener('pointercancel', stopDrag);
    };
  }, []);

  const nodeMap = useMemo(() => getNodeOrderMap(puzzle), [puzzle]);
  const visitedSet = useMemo(() => new Set(path), [path]);

  const nextTargetOrder = useMemo(() => {
    let visitedNodes = 0;
    for (const cell of path) {
      if (nodeMap.has(cell)) {
        visitedNodes += 1;
      }
    }
    return Math.min(puzzle.nodes.length, visitedNodes + 1);
  }, [path, nodeMap, puzzle.nodes.length]);

  const headCell = path.length > 0 ? path[path.length - 1]! : null;

  const polylinePoints = useMemo(() => {
    return path
      .map((cell) => {
        const x = (cell % puzzle.size) * 100 + 50;
        const y = Math.floor(cell / puzzle.size) * 100 + 50;
        return `${x},${y}`;
      })
      .join(' ');
  }, [path, puzzle.size]);

  const wallSegments = useMemo(() => {
    return puzzle.walls.map(([a, b]) => {
      const ra = Math.floor(a / puzzle.size);
      const ca = a % puzzle.size;
      const rb = Math.floor(b / puzzle.size);
      const cb = b % puzzle.size;

      if (ra === rb) {
        const x = Math.max(ca, cb) * 100;
        return {
          key: `${a}-${b}`,
          x1: x,
          y1: ra * 100 + 10,
          x2: x,
          y2: (ra + 1) * 100 - 10,
        };
      }

      const y = Math.max(ra, rb) * 100;
      return {
        key: `${a}-${b}`,
        x1: ca * 100 + 10,
        y1: y,
        x2: (ca + 1) * 100 - 10,
        y2: y,
      };
    });
  }, [puzzle.walls, puzzle.size]);

  const handleCellInteract = (cell: number, isDragMove: boolean) => {
    if (disabled || compact) return;

    if (path.length === 0) {
      const check = canStepTo(puzzle, path, cell);
      if (check.allowed) {
        lastRejectedCellRef.current = null;
        onStepTo?.(cell);
      } else if (!isDragMove || lastRejectedCellRef.current !== cell) {
        lastRejectedCellRef.current = cell;
        onRejected?.(check.reason);
      }
      return;
    }

    if (cell === headCell) {
      return;
    }

    // Dragging backward onto the immediately previous cell smoothly undoes 1 step
    if (isDragMove && path.length >= 2 && cell === path[path.length - 2]) {
      lastRejectedCellRef.current = null;
      onRewindToIndex?.(path.length - 2);
      return;
    }

    const existingIdx = path.indexOf(cell);
    if (!isDragMove && existingIdx >= 0 && existingIdx < path.length - 1) {
      lastRejectedCellRef.current = null;
      onRewindToIndex?.(existingIdx);
      return;
    }

    const check = canStepTo(puzzle, path, cell);
    if (check.allowed) {
      lastRejectedCellRef.current = null;
      onStepTo?.(cell);
    } else if (!isDragMove) {
      lastRejectedCellRef.current = cell;
      onRejected?.(check.reason);
    } else if (
      (check.reason.includes('laser barrier') || check.reason.includes('Node')) &&
      lastRejectedCellRef.current !== cell
    ) {
      lastRejectedCellRef.current = cell;
      onRejected?.(check.reason);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || compact) return;
    const target = (e.target as HTMLElement | null)?.closest('[data-cell-index]');
    if (!target) return;
    const cellIdx = Number.parseInt(target.getAttribute('data-cell-index') ?? '', 10);
    if (!Number.isInteger(cellIdx)) return;

    isDraggingRef.current = true;
    handleCellInteract(cellIdx, false);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current || disabled || compact) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const target = el?.closest('[data-cell-index]');
    if (!target) return;
    const cellIdx = Number.parseInt(target.getAttribute('data-cell-index') ?? '', 10);
    if (!Number.isInteger(cellIdx)) return;

    handleCellInteract(cellIdx, true);
  };

  const totalCells = puzzle.size * puzzle.size;
  const viewBoxSize = puzzle.size * 100;

  return (
    <div
      className={`relative aspect-square w-full ${
        compact ? 'max-w-[230px]' : 'max-w-[380px]'
      } mx-auto rounded-2xl border border-slate-700/80 bg-slate-900/90 p-2 shadow-[0_0_40px_-12px_rgba(34,211,238,0.35)] touch-board`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      role="grid"
      aria-label="PulseGrid circuit puzzle board"
    >
      <div
        className="relative grid h-full w-full gap-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-950/90"
        style={{
          gridTemplateColumns: `repeat(${puzzle.size}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${puzzle.size}, minmax(0, 1fr))`,
        }}
      >
        {Array.from({ length: totalCells }, (_, cellIdx) => {
          const order = nodeMap.get(cellIdx);
          const isVisited = visitedSet.has(cellIdx);
          const isHead = headCell === cellIdx;
          const isHint = hintCell === cellIdx;
          const isNextNode =
            order !== undefined && order === nextTargetOrder && !isVisited;

          return (
            <div
              key={cellIdx}
              data-cell-index={cellIdx}
              role="gridcell"
              aria-selected={isVisited}
              className={`relative flex items-center justify-center border border-slate-800/70 transition-colors duration-150 ${
                compact ? '' : 'cursor-pointer'
              } ${
                isHead
                  ? 'bg-emerald-500/20'
                  : isVisited
                    ? 'bg-cyan-500/12'
                    : isHint
                      ? 'bg-amber-400/20'
                      : 'hover:bg-slate-800/45'
              }`}
            >
              {isHint && (
                <span className="pointer-events-none absolute inset-1.5 rounded-lg border-2 border-amber-400 animate-pulse-ring" />
              )}

              {order !== undefined ? (
                <span
                  className={`relative z-10 flex items-center justify-center rounded-full font-bold transition-transform duration-150 ${
                    compact
                      ? 'h-5 w-5 text-[10px]'
                      : puzzle.size >= 7
                        ? 'h-7 w-7 text-xs'
                        : 'h-8 w-8 text-sm'
                  } ${
                    isVisited
                      ? 'bg-emerald-400 text-slate-950 shadow-[0_0_14px_rgba(16,185,129,0.85)] scale-105'
                      : isNextNode
                        ? 'bg-cyan-400 text-slate-950 ring-4 ring-cyan-400/35 shadow-[0_0_14px_rgba(34,211,238,0.75)]'
                        : 'bg-indigo-600/90 text-white border border-indigo-300/40'
                  }`}
                >
                  {order}
                </span>
              ) : (
                <span
                  className={`relative z-10 rounded-full transition-all duration-150 ${
                    isHead
                      ? 'h-3.5 w-3.5 bg-emerald-300 shadow-[0_0_10px_rgba(110,231,183,0.9)]'
                      : isVisited
                        ? 'h-2 w-2 bg-cyan-300/80'
                        : 'h-1.5 w-1.5 bg-slate-700'
                  }`}
                />
              )}
            </div>
          );
        })}

        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="pulsePathGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#818cf8" />
              <stop offset="50%" stopColor="#22d3ee" />
              <stop offset="100%" stopColor="#10b981" />
            </linearGradient>
            <filter id="neonGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {path.length > 1 && (
            <>
              <polyline
                points={polylinePoints}
                fill="none"
                stroke="url(#pulsePathGrad)"
                strokeWidth="22"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.28"
              />
              <polyline
                points={polylinePoints}
                fill="none"
                stroke="url(#pulsePathGrad)"
                strokeWidth="10"
                strokeLinecap="round"
                strokeLinejoin="round"
                filter="url(#neonGlow)"
              />
            </>
          )}

          {headCell !== null && !compact && (
            <circle
              cx={(headCell % puzzle.size) * 100 + 50}
              cy={Math.floor(headCell / puzzle.size) * 100 + 50}
              r="24"
              fill="none"
              stroke="#34d399"
              strokeWidth="4"
              opacity="0.7"
            />
          )}

          {wallSegments.map((wall) => (
            <g key={wall.key}>
              <line
                x1={wall.x1}
                y1={wall.y1}
                x2={wall.x2}
                y2={wall.y2}
                stroke="#f43f5e"
                strokeWidth="14"
                strokeLinecap="round"
                opacity="0.35"
              />
              <line
                x1={wall.x1}
                y1={wall.y1}
                x2={wall.x2}
                y2={wall.y2}
                stroke="#fb7185"
                strokeWidth="6.5"
                strokeLinecap="round"
              />
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
};
