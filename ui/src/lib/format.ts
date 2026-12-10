const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export const formatCount = (value: number): string => integer.format(value);

interface Duration {
  value: string;
  unit: string;
}

/** A readable value and unit for a duration in milliseconds. The raw number stays available to the caller. */
export function formatDuration(ms: number): Duration {
  if (ms === 0) return { value: '0', unit: 'ms' };
  if (ms < 0.001) return { value: '<1', unit: 'µs' };
  if (ms < 1) return { value: String(Math.round(ms * 1000)), unit: 'µs' };
  if (ms < 10) return { value: ms.toFixed(2), unit: 'ms' };
  if (ms < 1000) return { value: ms.toFixed(1), unit: 'ms' };
  if (ms < 60_000) return { value: (ms / 1000).toFixed(2), unit: 's' };
  if (ms < 3_600_000) return { value: (ms / 60_000).toFixed(1), unit: 'min' };
  return { value: (ms / 3_600_000).toFixed(2), unit: 'h' };
}

/** One line for the compact table. The full, formatted statement belongs in the investigation panel. */
export const collapseWhitespace = (sql: string): string => sql.replace(/\s+/g, ' ').trim();

const clockTime = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** Local time of day, for "when did this page last get data". */
export const formatClockTime = (epochMs: number): string => clockTime.format(epochMs);

const clockMinutes = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

/** Local time of day without seconds, for chart axis labels. */
export const formatClockMinutes = (epochMs: number): string => clockMinutes.format(epochMs);

/** A duration as one short string with the trailing zeros removed ("250 ms", "1.5 s"), for chart axes. */
export function formatDurationShort(ms: number): string {
  const { value, unit } = formatDuration(ms);
  const number = Number(value);
  return `${Number.isNaN(number) ? value : number} ${unit}`;
}

/** A duration with its unit, for text: "1.23 s". */
export function formatDurationText(ms: number): string {
  const { value, unit } = formatDuration(ms);
  return `${value} ${unit}`;
}

const preciseMs = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });

/** The exact milliseconds (up to 3 decimals), for tooltips. */
export const formatExactMs = (ms: number): string => `${preciseMs.format(ms)} ms`;
