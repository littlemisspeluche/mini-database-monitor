package com.example.minidbm;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * These tests cover only delta selection ({@code activeRows}): which statements are stored and what
 * they carry. Executing the SQL and the transaction behavior (commit, rollback, atomicity) need
 * database integration tests, which are not included.
 */
class IntervalWriterTest {
    private static final StatementKey ACTIVE = new StatementKey(10, 5, 9_223_372_036_854_775_807L, true);
    private static final StatementKey IDLE = new StatementKey(10, 5, -42, true);

    @Test
    void activeRows_keepsOnlyStatementsWithCalls_andTheirText() {
        Map<StatementKey, StatementDelta> deltas = Map.of(
                ACTIVE, new StatementDelta(4, 10.0),
                IDLE, new StatementDelta(0, 0.0));
        Map<StatementKey, String> texts = Map.of(ACTIVE, "select 1", IDLE, "select 2");

        List<IntervalWriter.Row> rows = IntervalWriter.activeRows(deltas, texts);

        assertEquals(1, rows.size());
        assertEquals(ACTIVE, rows.get(0).key());
        assertEquals("select 1", rows.get(0).query());
        assertEquals(4, rows.get(0).delta().calls());
    }

    @Test
    void activeRows_withoutActivity_returnsNoRows() {
        Map<StatementKey, StatementDelta> deltas = Map.of(IDLE, new StatementDelta(0, 0.0));

        assertTrue(IntervalWriter.activeRows(deltas, Map.of()).isEmpty());
        assertTrue(IntervalWriter.activeRows(Map.of(), Map.of()).isEmpty());
    }
}
