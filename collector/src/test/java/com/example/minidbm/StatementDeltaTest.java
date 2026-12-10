package com.example.minidbm;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

class StatementDeltaTest {

    @Test
    void meanExecTime_isTotalOverCalls_andZeroWhenNoCalls() {
        assertEquals(25.0, new StatementDelta(4, 100.0).meanExecTimeMs(), 1e-9);
        assertEquals(0.0, new StatementDelta(0, 0.0).meanExecTimeMs(), 1e-9);
    }
}
