import type { TopStatement } from '../types/monitoring';

/** The three rankings the assignment asks for. Always highest first. */
export type Metric = 'total' | 'mean' | 'calls';

export const DEFAULT_METRIC: Metric = 'total';

export const METRIC_LABEL: Record<Metric, string> = {
  total: 'Total time',
  mean: 'Mean time',
  calls: 'Calls',
};

/** The `monitoring.top_statements` result column that each metric ranks by. */
export const METRIC_COLUMN: Record<Metric, keyof TopStatement> = {
  total: 'total_exec_time_ms',
  mean: 'mean_exec_time_ms',
  calls: 'total_calls',
};
