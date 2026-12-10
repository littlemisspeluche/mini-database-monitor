import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { formatClockTime } from '../lib/format';
import { Notice } from './Notice';

interface Props {
  /** When the ranking on screen was last fetched successfully (0 = never). */
  dataUpdatedAt: number;
  /** When Refresh was clicked while offline (no request was sent), or null. */
  refreshAttemptAt: number | null;
}

/** The single message while the browser reports no connection. The data on screen stays as it was. */
export function OfflineNotice({ dataUpdatedAt, refreshAttemptAt }: Props) {
  if (useOnlineStatus()) {
    return null;
  }
  return (
    <Notice role="status">
      You appear to be offline.
      {dataUpdatedAt > 0 && ` The data shown is from the last successful fetch at ${formatClockTime(dataUpdatedAt)}.`}
      {refreshAttemptAt !== null &&
        ` Refresh was not sent (${formatClockTime(refreshAttemptAt)}); try again when the connection is back.`}
    </Notice>
  );
}
