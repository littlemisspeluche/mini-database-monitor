package com.example.minidbm;

import java.util.HashMap;
import java.util.Map;

public final class DeltaCalculator {
    private DeltaCalculator() {}

    /**
     * Current minus previous, per statement. If a statement is new, or its counters were reset
     * (stats_since changed, or calls or total time decreased), its previous counters count as zero,
     * so its delta is its whole current counters.
     * Both snapshots must be real: the first poll has no previous snapshot and is handled by the caller.
     * Zero deltas are kept.
     */
    public static Map<StatementKey, StatementDelta> compute(
            Map<StatementKey, StatementStats> previous,
            Map<StatementKey, StatementStats> current) {
        Map<StatementKey, StatementDelta> deltas = new HashMap<>();
        for (Map.Entry<StatementKey, StatementStats> entry : current.entrySet()) {
            StatementStats before = previous.get(entry.getKey());
            StatementStats after = entry.getValue();
            long baseCalls = 0;
            double baseTime = 0.0;
            if (before != null && !wasReset(before, after)) {
                baseCalls = before.calls();
                baseTime = before.totalExecTimeMs();
            }
            deltas.put(entry.getKey(), new StatementDelta(
                    after.calls() - baseCalls,
                    after.totalExecTimeMs() - baseTime));
        }
        return deltas;
    }

    private static boolean wasReset(StatementStats before, StatementStats after) {
        return !after.statsSince().equals(before.statsSince())
                || after.calls() < before.calls()
                || after.totalExecTimeMs() < before.totalExecTimeMs();
    }
}
