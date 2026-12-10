import { AUTO_REFRESH_MS } from '../hooks/useTopStatements';
import { formatClockTime } from '../lib/format';

const AUTO_REFRESH_SECONDS = AUTO_REFRESH_MS / 1000;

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
        className={`cursor-pointer rounded-[2px] border px-[10px] py-1 text-[12px] focus-visible:outline-offset-2 ${
          autoRefresh
            ? 'border-accent bg-selected font-semibold text-accent'
            : 'border-border-strong bg-surface text-text hover:bg-hover'
        }`}
        title={`Refresh the ranking every ${AUTO_REFRESH_SECONDS} seconds while this tab is visible and online.`}
        onClick={() => onAutoRefreshChange(!autoRefresh)}
      >
        Auto-refresh: {autoRefresh ? `on (${AUTO_REFRESH_SECONDS} s)` : 'off'}
      </button>
      <button
        type="button"
        className="cursor-pointer rounded-[2px] border border-accent bg-surface px-[14px] py-[5px] font-semibold text-accent hover:bg-hover focus-visible:outline-offset-2"
        onClick={onRefresh}
      >
        Refresh
      </button>
    </div>
  );
}
