// The visible 90-second clock for a puzzle prompt. Pure: the page passes the start and the current time (QA 2026-12-07).
export const PUZZLE_SECONDS = 90;

/** Remaining whole seconds, an m:ss label and whether the time is up. Never negative; a bad input reads as a fresh clock. */
export function puzzleCountdown(startMs, nowMs, limitSec = PUZZLE_SECONDS) {
  const elapsed = Number.isFinite(startMs) && Number.isFinite(nowMs) ? Math.max(0, (nowMs - startMs) / 1000) : 0;
  const remaining = Math.max(0, Math.ceil(limitSec - elapsed));
  const over = elapsed >= limitSec;
  const text = over ? 'Time' : `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`;
  return { remaining, over, text };
}
