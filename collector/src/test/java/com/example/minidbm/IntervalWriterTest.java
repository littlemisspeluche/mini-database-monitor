package com.example.minidbm;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class IntervalWriterTest {
    private static final StatementKey ACTIVE = new StatementKey(10, 5, 9_223_372_036_854_775_807L, true);
    private static final StatementKey IDLE = new StatementKey(10, 5, -42, true);

    @Test
    void onlyStatementsWithCalls_areStored_withTheirText() {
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
    void noActivity_givesNoRows_soOnlyTheCollectionRowIsWritten() {
        Map<StatementKey, StatementDelta> deltas = Map.of(IDLE, new StatementDelta(0, 0.0));

        assertTrue(IntervalWriter.activeRows(deltas, Map.of()).isEmpty());
        assertTrue(IntervalWriter.activeRows(Map.of(), Map.of()).isEmpty());
    }

    @Test
    void missingText_isStoredAsNull_andTheExact64BitIdIsKept() {
        Map<StatementKey, StatementDelta> deltas = Map.of(ACTIVE, new StatementDelta(1, 2.0));

        IntervalWriter.Row row = IntervalWriter.activeRows(deltas, Map.of()).get(0);

        assertNull(row.query());
        assertEquals(9_223_372_036_854_775_807L, row.key().queryId()); // a long: no rounding like a JS number
    }
}
