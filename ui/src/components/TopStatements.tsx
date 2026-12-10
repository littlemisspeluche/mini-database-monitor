import type { UseQueryResult } from '@tanstack/react-query';
import { TOP_STATEMENTS_LIMIT, type WindowMinutes } from '../api/monitoring';
import { METRIC_LABEL, type Metric } from '../lib/metrics';
import type { TopStatement } from '../types/monitoring';
import { RefreshNotice } from './RefreshNotice';
import { WindowSelector } from './WindowSelector';
import { TopStatementsTable, type TableContent } from './TopStatementsTable';
import type { ReactNode } from 'react';

interface Props {
  metric: Metric;
  minutes: WindowMinutes;
  onMinutesChange: (minutes: WindowMinutes) => void;
  onMetricChange: (metric: Metric) => void;
  query: UseQueryResult<TopStatement[]>;
  expandedId: number | null;
  onExpandedChange: (id: number | null) => void;
  renderDetail: (row: TopStatement) => ReactNode;
}

/**
 * Picks what to show for the current ranking. Existing rows stay visible while the same ranking is
 * refetched, and also when a refetch fails (with a warning). Only a ranking with no data at all shows
 * the skeleton or the error.
 */
export function TopStatements({ metric, minutes, onMinutesChange, onMetricChange, query, expandedId, onExpandedChange, renderDetail }: Props) {
  const { data, error, isFetching, isPending, dataUpdatedAt } = query;

  let content: TableContent;
  if (data) {
    content = data.length === 0 ? { kind: 'empty' } : { kind: 'rows', rows: data };
  } else if (error) {
    content = { kind: 'error', message: error.message };
  } else {
    content = { kind: 'loading' };
  }

  return (
    <>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="m-0 text-[14px] font-semibold">
          Top {TOP_STATEMENTS_LIMIT} queries · Last {minutes} minutes
        </h2>
        <div className="flex items-baseline gap-6">
          <WindowSelector minutes={minutes} onChange={onMinutesChange} />
          <span className="text-[12px] text-text-muted" aria-live="polite">
            {isFetching && !isPending && !error ? 'Updating…' : `Ranked by ${METRIC_LABEL[metric].toLowerCase()}`}
          </span>
        </div>
      </div>
      <RefreshNotice
        subject="ranking"
        hasData={Boolean(data)}
        isFetching={isFetching}
        error={error}
        dataUpdatedAt={dataUpdatedAt}
      />
      <TopStatementsTable
        metric={metric}
        minutes={minutes}
        onMetricChange={onMetricChange}
        content={content}
        expandedId={expandedId}
        onExpandedChange={onExpandedChange}
        renderDetail={renderDetail}
      />
    </>
  );
}
