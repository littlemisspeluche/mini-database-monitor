package com.example.minidbm;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.SQLException;
import java.util.List;
import org.junit.jupiter.api.Test;

class MainTest {

    @Test
    void isTransient_connectionAndRestartErrorsOnly() {
        for (String state : List.of("08001", "08006", "08003", "57P01", "57P02", "57P03", "53300")) {
            assertTrue(Main.isTransient(new SQLException("x", state)), state);
        }
        // authentication, missing database/table, permission, our own errors, unknown
        for (String state : List.of("28P01", "28000", "3D000", "42P01", "42501", "42703", "55000", "XX000", "02000")) {
            assertFalse(Main.isTransient(new SQLException("x", state)), state);
        }
        assertFalse(Main.isTransient(new SQLException("no state")));
    }
}
