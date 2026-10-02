import "server-only";

import { statSync } from "node:fs";
import { join } from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";

import * as schema from "./schema";

export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

const migrationsFolder = join(process.cwd(), "drizzle");
const journalPath = join(migrationsFolder, "meta", "_journal.json");

const g = globalThis as unknown as {
  __elementsDb?: Promise<Database>;
  /** Modification time of the migration journal the open database was last migrated to. */
  __elementsDbJournal?: string;
  __elementsDbMigrating?: Promise<void>;
};

/** Identifies the current set of migrations; changes whenever drizzle-kit writes a new one. */
function journalVersion() {
  try {
    return String(statSync(journalPath).mtimeMs);
  } catch {
    return "missing";
  }
}

/** Applies the migrations in ./drizzle with the migrator that matches the driver. Already applied ones are skipped. */
async function applyMigrations(db: Database) {
  if (process.env.DATABASE_URL) {
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    await migrate(db as unknown as PostgresJsDatabase<typeof schema>, { migrationsFolder });
    return;
  }
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  await migrate(db as unknown as PgliteDatabase<typeof schema>, { migrationsFolder });
}

/**
 * Postgres when DATABASE_URL is set (production), otherwise an embedded PGlite database
 * in .data/pglite so the site runs locally with no services. Migrations in ./drizzle are
 * applied once per process.
 */
async function connect(): Promise<Database> {
  const version = journalVersion();
  let db: Database;
  if (process.env.DATABASE_URL) {
    const { default: postgres } = await import("postgres");
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const max = Number(process.env.DATABASE_POOL_MAX) || 5;
    const client = postgres(process.env.DATABASE_URL, { max, prepare: false });
    db = drizzle(client, { schema }) as unknown as Database;
  } else {
    // a database inside the container would be wiped on every deploy
    if (process.env.NODE_ENV === "production") throw new Error("DATABASE_URL is not set. Production needs a Postgres connection string.");
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const client = new PGlite(join(process.cwd(), ".data/pglite"));
    db = drizzle(client, { schema }) as unknown as Database;
  }
  await applyMigrations(db);
  g.__elementsDbJournal = version;
  return db;
}

/**
 * The dev server keeps its connection across reloads (it lives on globalThis), so a migration
 * generated while it runs would otherwise wait for a restart. Re-run the migrator when the
 * journal changes.
 */
async function migrateIfJournalChanged(db: Database) {
  const version = journalVersion();
  if (version === g.__elementsDbJournal) return;
  g.__elementsDbMigrating ??= applyMigrations(db)
    .then(() => {
      g.__elementsDbJournal = version;
    })
    .finally(() => {
      g.__elementsDbMigrating = undefined;
    });
  await g.__elementsDbMigrating;
}

/** The shared database connection, migrated to the latest schema. */
export async function getDb(): Promise<Database> {
  g.__elementsDb ??= connect().catch((err: unknown) => {
    g.__elementsDb = undefined;
    throw err;
  });
  const db = await g.__elementsDb;
  if (process.env.NODE_ENV !== "production") await migrateIfJournalChanged(db);
  return db;
}

export { schema };
