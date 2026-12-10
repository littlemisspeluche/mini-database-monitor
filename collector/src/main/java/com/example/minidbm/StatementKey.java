package com.example.minidbm;

/** Identity of a statement in pg_stat_statements: (userid, dbid, queryid, toplevel). */
public record StatementKey(long userId, long dbId, long queryId, boolean topLevel) {}
