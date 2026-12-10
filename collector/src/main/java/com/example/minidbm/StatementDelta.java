package com.example.minidbm;

/** Change of one statement's counters during one polling interval. Time is in milliseconds. */
public record StatementDelta(long calls, double totalExecTimeMs) {

    /** Mean execution time in this interval, in ms. 0 if there were no calls. */
    public double meanExecTimeMs() {
        return calls == 0 ? 0.0 : totalExecTimeMs / calls;
    }
}
