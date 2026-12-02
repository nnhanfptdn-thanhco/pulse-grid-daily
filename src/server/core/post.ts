import { reddit } from '@devvit/web/server';

export const createPost = async () => {
  return await reddit.submitCustomPost({
    title: '⚡ PulseGrid — Daily One-Stroke Circuit Puzzle',
  });
};
