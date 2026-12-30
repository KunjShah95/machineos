import postgres from "postgres";
import { connection } from "./connect.ts";
import { env } from "./env.ts";

/** An unused connection is given back after this long. The database plan allows only a few in total, shared by every server. */
export const IDLE_SECONDS = 5;

// Survives hot reloads in development, which would otherwise leak connections.
const store = globalThis as unknown as { machineosSql?: postgres.Sql };
export const sql = (store.machineosSql ??= postgres(env.databaseUrl, { max: env.databasePool, idle_timeout: IDLE_SECONDS, ...connection(env.databaseUrl), onnotice: () => {} }));

export type Tx = postgres.TransactionSql;

/** Runs in a transaction that can only see one workspace. Row-level security enforces it. */
export function tenantDb<T>(tenant: string, work: (tx: Tx) => Promise<T>): Promise<T> {
  return sql.begin(async (tx) => {
    await tx`select set_config('app.tenant_id', ${tenant}, true)`;
    return work(tx);
  }) as Promise<T>;
}

export const isConflict = (e: unknown) => e instanceof postgres.PostgresError && ["23505", "23503"].includes(e.code);
