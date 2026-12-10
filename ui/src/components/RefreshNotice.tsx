import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { formatClockTime } from '../lib/format';
import { Notice } from './Notice';

interface Props {
  /** What is being updated, for the message: "ranking", "interval history". */
  subject: string;
  hasData: boolean;
  isFetching: boolean;
  error: Error | null;
  /** When the displayed data was last fetched successfully. It does not change when an update fails. */
  dataUpdatedAt: number;
}

/**
 * The one message about a failed or running update of data that is already on screen.
 * - After a failed update: the error, and that the data is still from the last successful fetch.
 * - While a new attempt runs: "Updating…", replacing the old error (the error stays in the query until a
 *   fetch succeeds, but it is not presented while a new attempt is running).
 * Nothing is shown while the browser is offline (the page-level offline message covers that) or when there is
 * no earlier error (a plain background update only shows the small "Updating…" in the toolbar).
 */
export function RefreshNotice({ subject, hasData, isFetching, error, dataUpdatedAt }: Props) {
  const online = useOnlineStatus();
  if (!online || !hasData || !error) {
    return null;
  }
  const since = `The data shown is still from the last successful fetch at ${formatClockTime(dataUpdatedAt)}.`;
  return isFetching ? (
    <Notice role="status">Updating the {subject}… {since}</Notice>
  ) : (
    <Notice role="alert">
      Updating the {subject} failed: {error.message} {since}
    </Notice>
  );
}
