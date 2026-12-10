package com.example.minidbm;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.Instant;
import java.util.Map;
import org.junit.jupiter.api.Test;

class DeltaCalculatorTest {

    private static final Instant SINCE = Instant.parse("2026-12-06T18:00:00Z");
    private static final Instant AFTER_RESET = Instant.parse("2026-12-07T09:00:00Z");

    @Test
    void normalInterval_returnsCurrentMinusPrevious() {
        // Same queryid, different user: two separate statements.
        StatementKey previousA = new StatementKey(10, 5, 1001, true);
        StatementKey previousB = new StatementKey(11, 5, 1001, true);
        Map<StatementKey, StatementStats> previous = Map.of(
                previousA, new StatementStats(100, 500.5, SINCE),
                previousB, new StatementStats(7, 70.0, SINCE));

        // New key objects with the same field values, as every real database read creates them.
        StatementKey currentA = new StatementKey(10, 5, 1001, true);
        StatementKey currentB = new StatementKey(11, 5, 1001, true);
        Map<StatementKey, StatementStats> current = Map.of(
                currentA, new StatementStats(130, 620.75, SINCE),
                currentB, new StatementStats(12, 95.5, SINCE));

        Map<StatementKey, StatementDelta> deltas = DeltaCalculator.compute(previous, current);

        assertEquals(2, deltas.size());
        assertEquals(30, deltas.get(currentA).calls());
        assertEquals(120.25, deltas.get(currentA).totalExecTimeMs(), 1e-9);
        assertEquals(5, deltas.get(currentB).calls());
        assertEquals(25.5, deltas.get(currentB).totalExecTimeMs(), 1e-9);
    }

    @Test
    void firstSeenStatement_deltaIsItsWholeCounters() {
        StatementKey known = new StatementKey(10, 5, 1001, true);
        Map<StatementKey, StatementStats> previous = Map.of(
                known, new StatementStats(100, 500.0, SINCE));

        StatementKey knownAgain = new StatementKey(10, 5, 1001, true);
        StatementKey fresh = new StatementKey(10, 5, 2002, true); // not in previous
        Map<StatementKey, StatementStats> current = Map.of(
                knownAgain, new StatementStats(130, 620.0, SINCE),
                fresh, new StatementStats(4, 12.5, AFTER_RESET));

        Map<StatementKey, StatementDelta> deltas = DeltaCalculator.compute(previous, current);

        assertEquals(2, deltas.size());
        assertEquals(30, deltas.get(knownAgain).calls());
        assertEquals(120.0, deltas.get(knownAgain).totalExecTimeMs(), 1e-9);
        assertEquals(4, deltas.get(fresh).calls());
        assertEquals(12.5, deltas.get(fresh).totalExecTimeMs(), 1e-9);
    }

    @Test
    void counterReset_deltaIsCountersSinceReset() {
        // stats_since is the same in both snapshots: only the counter decrease reveals the reset.
        StatementKey reset = new StatementKey(10, 5, 1001, true);
        StatementKey normal = new StatementKey(10, 5, 2002, true);
        Map<StatementKey, StatementStats> previous = Map.of(
                reset, new StatementStats(130, 620.0, SINCE),
                normal, new StatementStats(50, 200.0, SINCE));

        StatementKey resetAgain = new StatementKey(10, 5, 1001, true);
        StatementKey normalAgain = new StatementKey(10, 5, 2002, true);
        Map<StatementKey, StatementStats> current = Map.of(
                resetAgain, new StatementStats(12, 40.0, SINCE),   // lower than before: counters were reset
                normalAgain, new StatementStats(55, 230.5, SINCE));

        Map<StatementKey, StatementDelta> deltas = DeltaCalculator.compute(previous, current);

        assertEquals(2, deltas.size());
        assertEquals(12, deltas.get(resetAgain).calls());
        assertEquals(40.0, deltas.get(resetAgain).totalExecTimeMs(), 1e-9);
        assertEquals(5, deltas.get(normalAgain).calls());
        assertEquals(30.5, deltas.get(normalAgain).totalExecTimeMs(), 1e-9);
    }

    @Test
    void resetWithHigherCounters_isDetectedByStatsSince() {
        StatementKey key = new StatementKey(10, 5, 1001, true);
        Map<StatementKey, StatementStats> previous = Map.of(
                key, new StatementStats(130, 620.0, SINCE));

        StatementKey keyAgain = new StatementKey(10, 5, 1001, true);
        // Reset happened, then the counters grew past their old values: 150 > 130, 700 > 620.
        Map<StatementKey, StatementStats> current = Map.of(
                keyAgain, new StatementStats(150, 700.0, AFTER_RESET));

        Map<StatementKey, StatementDelta> deltas = DeltaCalculator.compute(previous, current);

        assertEquals(150, deltas.get(keyAgain).calls());                      // not 20
        assertEquals(700.0, deltas.get(keyAgain).totalExecTimeMs(), 1e-9);    // not 80
    }

    @Test
    void missingStatsSince_fallsBackToCounterDecrease() {
        StatementKey decreased = new StatementKey(10, 5, 1001, true);
        StatementKey increased = new StatementKey(10, 5, 2002, true);
        Map<StatementKey, StatementStats> previous = Map.of(
                decreased, new StatementStats(130, 620.0, null),
                increased, new StatementStats(50, 200.0, SINCE));

        StatementKey decreasedAgain = new StatementKey(10, 5, 1001, true);
        StatementKey increasedAgain = new StatementKey(10, 5, 2002, true);
        Map<StatementKey, StatementStats> current = Map.of(
                decreasedAgain, new StatementStats(12, 40.0, null),      // no stats_since: the decrease decides
                increasedAgain, new StatementStats(55, 230.5, null));    // stats_since missing in one snapshot: not compared

        Map<StatementKey, StatementDelta> deltas = DeltaCalculator.compute(previous, current);

        assertEquals(12, deltas.get(decreasedAgain).calls());                  // reset detected by the decrease
        assertEquals(40.0, deltas.get(decreasedAgain).totalExecTimeMs(), 1e-9);
        assertEquals(5, deltas.get(increasedAgain).calls());                   // normal delta, no crash
        assertEquals(30.5, deltas.get(increasedAgain).totalExecTimeMs(), 1e-9);
    }
}
