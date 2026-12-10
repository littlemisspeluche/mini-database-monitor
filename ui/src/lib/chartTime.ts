const SECOND = 1000;
const MINUTE = 60 * SECOND;
const STEPS_MS = [30 * SECOND, MINUTE, 2 * MINUTE, 3 * MINUTE, 5 * MINUTE, 10 * MINUTE, 15 * MINUTE, 30 * MINUTE, 60 * MINUTE];

/**
 * Axis ticks at round clock times (multiples of a step since the epoch) for a time range, with at most
 * about `target` of them. A 15-minute window gets a tick every 3 minutes.
 */
export function timeTicks(start: number, end: number, target = 6): number[] {
  const step = STEPS_MS.find((candidate) => (end - start) / candidate <= target) ?? STEPS_MS[STEPS_MS.length - 1];
  const ticks: number[] = [];
  for (let tick = Math.ceil(start / step) * step; tick <= end; tick += step) {
    ticks.push(tick);
  }
  return ticks;
}
