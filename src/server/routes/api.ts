import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import type {
  ApiErrorResponse,
  CompleteRequest,
  ShareCommentRequest,
  ShareCommentResponse,
} from '../../shared/api.js';
import {
  computeMedalAndScore,
  generateDailyPuzzle,
  getUtcDateKey,
  isValidDateKey,
  validateSolution,
} from '../../shared/puzzle.js';
import {
  getDailyState,
  hasSharedComment,
  hasUserCompletedDaily,
  markSharedComment,
  recordDailyCompletion,
} from '../core/store.js';

export const api = new Hono();

api.get('/daily', async (c) => {
  const requestedDate = c.req.query('dateKey');
  const dateKey =
    requestedDate && isValidDateKey(requestedDate)
      ? requestedDate
      : getUtcDateKey();

  const postId = context.postId ?? 'default';

  try {
    const username = (await reddit.getCurrentUsername()) ?? 'redditor';
    const state = await getDailyState(dateKey, username, postId);
    return c.json(state);
  } catch (error) {
    console.error('GET /api/daily error:', error);
    const message =
      error instanceof Error ? error.message : 'Failed to load daily state';
    return c.json<ApiErrorResponse>({ status: 'error', message }, 500);
  }
});

api.post('/complete', async (c) => {
  try {
    const body = (await c.req.json()) as Partial<CompleteRequest>;
    const dateKey =
      typeof body.dateKey === 'string' && isValidDateKey(body.dateKey)
        ? body.dateKey
        : getUtcDateKey();

    if (!Array.isArray(body.path)) {
      return c.json<ApiErrorResponse>(
        { status: 'error', message: 'Missing path array.' },
        400
      );
    }

    const puzzle = generateDailyPuzzle(dateKey);
    const validation = validateSolution(puzzle, body.path);
    if (!validation.valid) {
      return c.json<ApiErrorResponse>(
        { status: 'error', message: validation.reason },
        400
      );
    }

    const timeMs =
      typeof body.timeMs === 'number' && Number.isFinite(body.timeMs)
        ? Math.max(500, Math.min(3_600_000, body.timeMs))
        : 60_000;
    const backtracks =
      typeof body.backtracks === 'number' && Number.isFinite(body.backtracks)
        ? Math.max(0, Math.min(999, Math.round(body.backtracks)))
        : 0;
    const hintsUsed =
      typeof body.hintsUsed === 'number' && Number.isFinite(body.hintsUsed)
        ? Math.max(0, Math.min(99, Math.round(body.hintsUsed)))
        : 0;

    const { medal, score } = computeMedalAndScore(
      timeMs,
      backtracks,
      hintsUsed,
      puzzle.parTimeSec
    );

    const username = (await reddit.getCurrentUsername()) ?? 'redditor';
    const postId = context.postId ?? 'default';

    const result = await recordDailyCompletion({
      dateKey,
      username,
      postId,
      timeMs,
      backtracks,
      hintsUsed,
      medal,
      score,
    });

    return c.json(result);
  } catch (error) {
    console.error('POST /api/complete error:', error);
    const message =
      error instanceof Error ? error.message : 'Failed to save completion';
    return c.json<ApiErrorResponse>({ status: 'error', message }, 500);
  }
});

api.post('/share-comment', async (c) => {
  try {
    const body = (await c.req.json()) as Partial<ShareCommentRequest>;
    const dateKey =
      typeof body.dateKey === 'string' && isValidDateKey(body.dateKey)
        ? body.dateKey
        : getUtcDateKey();

    const postId = context.postId;
    if (!postId) {
      return c.json<ShareCommentResponse>(
        {
          ok: false,
          alreadyShared: false,
          message: 'Post context unavailable — copy and paste your card below!',
        },
        400
      );
    }

    const username = (await reddit.getCurrentUsername()) ?? 'redditor';
    const completed = await hasUserCompletedDaily(dateKey, username);
    if (!completed) {
      return c.json<ShareCommentResponse>(
        {
          ok: false,
          alreadyShared: false,
          message: 'Complete today’s puzzle before sharing to comments.',
        },
        400
      );
    }

    const alreadyShared = await hasSharedComment(dateKey, postId, username);
    if (alreadyShared) {
      return c.json<ShareCommentResponse>({
        ok: true,
        alreadyShared: true,
        message: 'You already posted your result for today!',
      });
    }

    const rawText = typeof body.commentText === 'string' ? body.commentText.trim() : '';
    if (!rawText) {
      return c.json<ShareCommentResponse>(
        {
          ok: false,
          alreadyShared: false,
          message: 'Empty share text.',
        },
        400
      );
    }

    const formattedText = `**u/${username}** energized today's grid!\n\n${rawText
      .split('\n')
      .map((line) => (line ? `> ${line}` : '>'))
      .join('\n')}`;

    const targetId = (
      postId.startsWith('t3_') ? postId : `t3_${postId}`
    ) as `t3_${string}`;

    const comment = await reddit.submitComment({
      id: targetId,
      text: formattedText,
      runAs: 'APP',
    });

    await markSharedComment(dateKey, postId, username);

    return c.json<ShareCommentResponse>({
      ok: true,
      alreadyShared: false,
      commentId: comment.id,
      message: 'Posted your spoiler-free score card to the comments!',
    });
  } catch (error) {
    console.error('POST /api/share-comment error:', error);
    return c.json<ShareCommentResponse>(
      {
        ok: false,
        alreadyShared: false,
        message: 'Reddit comments API unavailable right now — use Copy Result instead!',
      },
      200
    );
  }
});
