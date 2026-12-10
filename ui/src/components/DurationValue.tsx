import { formatDuration } from '../lib/format';

/** Readable value and unit; the raw milliseconds stay in the `value` attribute and the tooltip. */
export function DurationValue({ ms }: { ms: number | null }) {
  if (ms === null) {
    return <span className="text-text-muted" aria-label="not available">–</span>;
  }
  const { value, unit } = formatDuration(ms);
  return (
    <data value={ms} title={`${ms} ms`} className="inline-flex items-baseline justify-end gap-[3px] tabular-nums">
      <span className="text-right">{value}</span>
      <span className="inline-block min-w-[2.2ch] text-left text-[11px] text-text-muted">{unit}</span>
    </data>
  );
}
