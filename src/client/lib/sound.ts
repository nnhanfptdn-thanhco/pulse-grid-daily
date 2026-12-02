const MUTE_KEY = 'pulsegrid_muted_v1';

let audioCtx: AudioContext | null = null;
let mutedState = false;

try {
  mutedState = localStorage.getItem(MUTE_KEY) === '1';
} catch {
  mutedState = false;
}

function getAudioContext(): AudioContext | null {
  if (mutedState || typeof window === 'undefined') {
    return null;
  }
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freq: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  gainValue = 0.06,
  delaySec = 0
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(gainValue, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export function isMuted(): boolean {
  return mutedState;
}

export function setMuted(nextMuted: boolean): void {
  mutedState = nextMuted;
  try {
    localStorage.setItem(MUTE_KEY, nextMuted ? '1' : '0');
  } catch {
    // Ignore storage restriction
  }
}

export function playStep(stepIndex: number, totalCells: number): void {
  const ratio = Math.min(1, Math.max(0, stepIndex / Math.max(1, totalCells - 1)));
  const freq = 260 + ratio * 340;
  playTone(freq, 0.075, 'triangle', 0.05);
}

export function playNodeHit(order: number): void {
  const base = 440 + order * 42;
  playTone(base, 0.11, 'sine', 0.08);
  playTone(base * 1.5, 0.14, 'sine', 0.05, 0.045);
}

export function playBacktrack(): void {
  playTone(230, 0.07, 'sine', 0.04);
}

export function playError(): void {
  playTone(155, 0.12, 'sawtooth', 0.045);
}

export function playHint(): void {
  playTone(587.33, 0.1, 'sine', 0.06);
  playTone(880, 0.14, 'sine', 0.05, 0.07);
}

export function playVictory(): void {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((n, idx) => {
    playTone(n, 0.22, 'triangle', 0.075, idx * 0.085);
  });
}
