import { formatClockTime } from '../lib/format';

interface Props {
  /** When the shown ranking was last fetched successfully (ms since epoch, 0 = never). */
  dataUpdatedAt: number;
  onRefresh: () => void;
  autoRefresh: boolean;
  onAutoRefreshChange: (on: boolean) => void;
}

/** Manual refresh and the auto-refresh switch. The button is always available; the caller avoids duplicate requests. */
export function RefreshControl({ dataUpdatedAt, onRefresh, autoRefresh, onAutoRefreshChange }: Props) {
  return (
    <div className="flex items-center gap-3">
      {dataUpdatedAt > 0 && (
        <span
          className="text-[12px] tabular-nums text-text-muted"
          title="When this page last received this ranking from the API. It is not the time of the last collection."
        >
          Last successful fetch: <time className="text-text" dateTime={new Date(dataUpdatedAt).toISOString()}>{formatClockTime(dataUpdatedAt)}</time>
        </span>
      )}
      <button
        type="button"
        role="switch"
        aria-checked={autoRefresh}
        className={`cursor-pointer rounded-[2px] border px-[10px] py-1 text-[12px] focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 ${
          autoRefresh
            ? 'border-accent bg-[#e6eef7] font-semibold text-accent hover:bg-[#e6eef7]'
            : 'border-border-strong bg-surface text-text hover:bg-hover'
        }`}
        title="Refresh the ranking every 15 seconds while this tab is visible and online."
        onClick={() => onAutoRefreshChange(!autoRefresh)}
      >
        Auto-refresh: {autoRefresh ? 'on (15 s)' : 'off'}
      </button>
      <button
        type="button"
        className="cursor-pointer rounded-[2px] border border-accent bg-surface px-[14px] py-[5px] font-semibold text-accent hover:bg-hover focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
        onClick={onRefresh}
      >
        Refresh
      </button>
    </div>
  );
}
