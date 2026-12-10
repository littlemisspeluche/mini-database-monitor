import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type ExpandedState,
  type OnChangeFn,
  type SortingState,
} from '@tanstack/react-table';
import { Fragment, useMemo, type ReactNode } from 'react';
import { formatCount } from '../lib/format';
import { METRIC_LABEL, type Metric } from '../lib/metrics';
import type { TopStatement } from '../types/monitoring';
import { DurationValue } from './DurationValue';
import { SqlText } from './SqlText';
import { StatusMessage } from './StatusMessage';

export type TableContent =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'empty' }
  | { kind: 'rows'; rows: TopStatement[] };

interface Props {
  metric: Metric;
  /** The window length, for the empty message. */
  minutes: number;
  onMetricChange: (metric: Metric) => void;
  content: TableContent;
  /** The one expanded row (statement id), or null. */
  expandedId: number | null;
  onExpandedChange: (id: number | null) => void;
  /** The detail shown inline, right under the expanded row. */
  renderDetail: (row: TopStatement) => ReactNode;
}

const COLUMN_WIDTH: Record<Metric, string> = { total: 'w-[150px]', mean: 'w-[120px]', calls: 'w-[100px]' };
const cellClass = 'border-b border-r border-border px-[10px] py-[5px] align-top last:border-r-0 group-last:border-b-0';
const skelClass = 'block h-[10px] rounded-[1px] bg-[#e3e8ee] animate-[pulse_1.4s_ease-in-out_infinite] motion-reduce:animate-none';
const SKELETON_ROWS = 8;
const NO_ROWS: TopStatement[] = [];
const rowButtonId = (statementId: number) => `row-button-${statementId}`;
const detailId = (statementId: number) => `row-detail-${statementId}`;

/**
 * The table, built with TanStack Table. Sorting is done by the database (see api/monitoring.ts), so the table is in
 * `manualSorting` mode: it never reorders the rows it is given, and a click on a header only reports the metric.
 * The header with its sorting controls is always shown, whatever the body is (rows, skeleton, message).
 */
export function TopStatementsTable({ metric, minutes, onMetricChange, content, expandedId, onExpandedChange, renderDetail }: Props) {
  const rows = content.kind === 'rows' ? content.rows : NO_ROWS;
  // Bars are relative to the largest total time in the list.
  const maxTotal = Math.max(...rows.map((row) => row.total_exec_time_ms), 0);

  const columns = useMemo<ColumnDef<TopStatement>[]>(
    () => [
      {
        id: 'query',
        header: 'SQL statement',
        enableSorting: false,
        cell: ({ row }) => {
          const expanded = row.getIsExpanded();
          const sql = row.original.query;
          return (
            <button
              type="button"
              id={rowButtonId(row.original.statement_id)}
              className="flex w-full cursor-pointer appearance-none items-start gap-[6px] border-0 bg-transparent p-0 text-left text-inherit focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
              aria-expanded={expanded}
              aria-controls={expanded ? detailId(row.original.statement_id) : undefined}
              onClick={(event) => {
                event.stopPropagation(); // the row's own click handler would toggle a second time
                row.toggleExpanded();
              }}
            >
              <span className="w-[10px] flex-none pt-[1px] text-[11px] text-text-muted" aria-hidden="true">{expanded ? '▾' : '▸'}</span>
              <span className="min-w-0 flex-1">
                {sql === null ? <span className="muted">(SQL text not available)</span> : <SqlText sql={sql} clamp />}
              </span>
            </button>
          );
        },
      },
      {
        id: 'total',
        header: METRIC_LABEL.total,
        accessorKey: 'total_exec_time_ms',
        cell: ({ row }) => (
          <div className="flex flex-col items-end gap-[3px]">
            <DurationValue ms={row.original.total_exec_time_ms} />
            <div className="h-[3px] w-full bg-transparent" aria-hidden="true">
              <div className="h-full bg-bar-solid" style={{ width: `${maxTotal > 0 ? (row.original.total_exec_time_ms / maxTotal) * 100 : 0}%` }} />
            </div>
          </div>
        ),
      },
      {
        id: 'mean',
        header: METRIC_LABEL.mean,
        accessorKey: 'mean_exec_time_ms',
        cell: ({ row }) => <DurationValue ms={row.original.mean_exec_time_ms} />,
      },
      {
        id: 'calls',
        header: METRIC_LABEL.calls,
        accessorKey: 'total_calls',
        cell: ({ row }) => formatCount(row.original.total_calls),
      },
    ],
    [maxTotal],
  );

  // The ranking is always "highest first" by one metric, so that is the whole sorting state.
  const sorting: SortingState = [{ id: metric, desc: true }];
  const onSortingChange: OnChangeFn<SortingState> = (updater) => {
    const next = typeof updater === 'function' ? updater(sorting) : updater;
    const id = next[0]?.id;
    if (id === 'total' || id === 'mean' || id === 'calls') onMetricChange(id);
  };

  // At most one row is expanded: opening another one replaces it.
  const expanded: ExpandedState = expandedId === null ? {} : { [expandedId]: true };
  const onExpandedStateChange: OnChangeFn<ExpandedState> = (updater) => {
    const next = typeof updater === 'function' ? updater(expanded) : updater;
    if (next === true) return;
    const opened = Object.keys(next).find((id) => next[id] && id !== String(expandedId));
    onExpandedChange(opened === undefined ? null : Number(opened));
  };

  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => String(row.statement_id),
    getRowCanExpand: () => true,
    manualSorting: true,
    sortDescFirst: true,
    enableSortingRemoval: false,
    enableMultiSort: false,
    state: { sorting, expanded },
    onSortingChange,
    onExpandedChange: onExpandedStateChange,
  });

  return (
    <div className="overflow-x-auto rounded-[2px] border border-border bg-surface">
      {content.kind === 'loading' && (
        <p className="sr-only" role="status">
          Loading top queries…
        </p>
      )}
      <table className="w-full min-w-[640px] table-fixed border-collapse text-[13px]" aria-busy={content.kind === 'loading'}>
        <caption className="sr-only">
          Top queries ranked by {METRIC_LABEL[metric].toLowerCase()}, highest first
        </caption>
        <thead>
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map((header) => {
                const id = header.column.id;
                if (!header.column.getCanSort()) {
                  return (
                    <th
                      key={id}
                      scope="col"
                      className="w-auto whitespace-nowrap border-b border-r border-b-border-strong border-r-border bg-header px-[10px] py-[6px] text-left align-middle font-semibold"
                    >
                      {flexRender(header.column.columnDef.header, header.getContext())}
                    </th>
                  );
                }
                const m = id as Metric;
                const active = header.column.getIsSorted() !== false;
                return (
                  <th
                    key={id}
                    scope="col"
                    className={`${COLUMN_WIDTH[m]} whitespace-nowrap border-b border-r border-b-border-strong border-r-border bg-header p-0 text-left align-top font-semibold last:border-r-0`}
                    aria-sort={active ? 'descending' : 'none'}
                  >
                    <button
                      type="button"
                      className="flex w-full cursor-pointer appearance-none items-center justify-end gap-[6px] border-0 bg-transparent px-[10px] py-[6px] font-semibold text-text hover:bg-[#e8edf3] focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2"
                      title={`Rank by ${METRIC_LABEL[m].toLowerCase()}, highest first`}
                      onClick={() => header.column.toggleSorting(true)}
                    >
                      <span>{flexRender(header.column.columnDef.header, header.getContext())}</span>
                      <span className={`text-[9px] ${active ? 'text-accent' : 'text-border-strong'}`} aria-hidden="true">{active ? '▼' : '▽'}</span>
                    </button>
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {content.kind === 'rows' ? (
            table.getRowModel().rows.map((row) => {
              const open = row.getIsExpanded();
              return (
                <Fragment key={row.id}>
                  <tr
                    className={`group cursor-pointer ${open ? 'bg-[#e6eef7] hover:bg-[#e6eef7]' : 'hover:bg-hover'}`}
                    aria-current={open ? 'true' : undefined}
                    onClick={() => row.toggleExpanded()}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td
                        key={cell.id}
                        className={`${cellClass} ${cell.column.id === 'query' ? '' : 'text-right tabular-nums'} ${
                          open && cell.column.id === 'query' ? 'shadow-[inset_3px_0_0_var(--accent)]' : ''
                        }`}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                  {open && (
                    <tr className="group bg-surface hover:bg-surface">
                      <td
                        colSpan={columns.length}
                        id={detailId(row.original.statement_id)}
                        className="cursor-auto border-b border-r-0 border-border-strong px-3 pt-2 pb-[10px] align-top shadow-[inset_3px_0_0_var(--accent)] group-last:border-b-0"
                      >
                        {renderDetail(row.original)}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })
          ) : (
            <MessageBody content={content} minutes={minutes} />
          )}
        </tbody>
      </table>
    </div>
  );
}

/** Closing the detail removes the focused element, so focus goes back to the row's button. */
export const focusRowButton = (statementId: number) => document.getElementById(rowButtonId(statementId))?.focus();

function MessageBody({ content, minutes }: { content: Exclude<TableContent, { kind: 'rows' }>; minutes: number }) {
  if (content.kind === 'loading') {
    return Array.from({ length: SKELETON_ROWS }, (_, index) => (
      <tr key={index} className="group hover:bg-hover" aria-hidden="true">
        <td className={cellClass}>
          <span className={skelClass} style={{ width: `${88 - (index % 3) * 14}%` }} />
        </td>
        {[56, 44, 36].map((width) => (
          <td key={width} className={cellClass}>
            <span className={`${skelClass} ml-auto`} style={{ width: `${width}%` }} />
          </td>
        ))}
      </tr>
    ));
  }
  if (content.kind === 'error') {
    return (
      <tr className="group hover:bg-hover">
        <td colSpan={4} className={cellClass}>
          <StatusMessage variant="error" title="Could not load the top queries" bare>
            {content.message}
          </StatusMessage>
        </td>
      </tr>
    );
  }
  return (
    <tr className="group hover:bg-hover">
      <td colSpan={4} className={cellClass}>
        <StatusMessage variant="empty" title={`No queries in the last ${minutes} minutes`} bare>
          Nothing was stored in this window. Check that the collector is running and that the workload is active.
        </StatusMessage>
      </td>
    </tr>
  );
}
