import { useEffect, useState } from 'react';
import { InvestigationPanel } from './components/InvestigationPanel';
import { OfflineNotice } from './components/OfflineNotice';
import { RefreshControl } from './components/RefreshControl';
import { TopStatements } from './components/TopStatements';
import { focusRowButton } from './components/TopStatementsTable';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { DEFAULT_WINDOW, type WindowMinutes } from './api/monitoring';
import { AUTO_REFRESH_MS, useTopStatements } from './hooks/useTopStatements';
import { DEFAULT_METRIC, type Metric } from './lib/metrics';

export default function App() {
  const [metric, setMetric] = useState<Metric>(DEFAULT_METRIC);
  // The one expanded row (statement id). Its detail is shown inline under its row, so it is only visible while
  // the statement is in the current ranking.
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [minutes, setMinutes] = useState<WindowMinutes>(DEFAULT_WINDOW);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const online = useOnlineStatus();
  // No polling while offline; it resumes by itself when the connection is back.
  const query = useTopStatements(metric, minutes, autoRefresh && online ? AUTO_REFRESH_MS : false);
  // Forget the selected statement once a successful ranking no longer contains it (it dropped out of the top 50,
  // for example after a refresh or another metric), so it does not silently reopen when it returns. Nothing is
  // cleared while the ranking is loading, refetching or failed (the selection and the old rows are kept then).
  useEffect(() => {
    if (expandedId === null || !query.isSuccess || query.isFetching || query.isPlaceholderData) return;
    if (!query.data.some((row) => row.statement_id === expandedId)) setExpandedId(null);
  }, [expandedId, query.data, query.isSuccess, query.isFetching, query.isPlaceholderData]);
  const [refreshAttemptAt, setRefreshAttemptAt] = useState<number | null>(null);
  useEffect(() => {
    if (online) setRefreshAttemptAt(null); // forget the offline click once the connection is back
  }, [online]);

  return (
    <main className="px-5 py-4">
      <header className="mb-3 flex items-center justify-between gap-4">
        <h1 className="m-0 text-[16px] font-semibold">Database monitor</h1>
        <RefreshControl
          autoRefresh={autoRefresh}
          onAutoRefreshChange={setAutoRefresh}
          dataUpdatedAt={query.dataUpdatedAt}
          onRefresh={() => {
            if (!online) {
              setRefreshAttemptAt(Date.now()); // offline: send nothing, the notice says so at once
              return;
            }
            // Only the active ranking is refetched (cancelRefetch: false joins a request that is already running
            // instead of starting another). The open row's history follows it, because its query key contains the
            // window the ranking reports, so it can never describe a different window than the figures next to it.
            void query.refetch({ cancelRefetch: false });
          }}
        />
      </header>
      <OfflineNotice dataUpdatedAt={query.dataUpdatedAt} refreshAttemptAt={refreshAttemptAt} />
      <section aria-label="Top queries">
        <TopStatements
          metric={metric}
          minutes={minutes}
          onMinutesChange={(next) => {
            // A new window is a new ranking: collapse the open row and forget the statement at once, whether the
            // ranking is cached or has to be fetched. (Manual refresh does not go through here: the row stays open.)
            if (next === minutes) return; // re-clicking the active window is not a change
            setExpandedId(null);
            setMinutes(next);
          }}
          onMetricChange={setMetric}
          query={query}
          expandedId={expandedId}
          onExpandedChange={setExpandedId}
          renderDetail={(row) => (
            <InvestigationPanel
              statement={row}
              minutes={minutes}
              onClose={() => {
                setExpandedId(null);
                focusRowButton(row.statement_id);
              }}
            />
          )}
        />
      </section>
    </main>
  );
}
