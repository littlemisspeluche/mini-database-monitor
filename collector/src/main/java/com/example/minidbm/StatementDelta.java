package com.example.minidbm;

/** Change of one statement's counters during one polling interval. Time is in milliseconds. */
public record StatementDelta(long calls, double totalExecTimeMs) {}
