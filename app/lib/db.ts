import {tiers, quotas} from "./plans";
import { Prisma, PrismaClient } from "@prisma/client";
import { readFile, mkdir, readdir } from "node:fs/promises";
import path from "node:path";
export const sql = Prisma.sql;
export type Query = <T = Record<string, unknown>>(
  stmt: Prisma.Sql,
) => Promise<T[]>;
export type Database = {
  query: Query;
  transaction: <T>(fn: (query: Query) => Promise<T>) => Promise<T>;
  close: () => Promise<void>;
};
async function configurePlans(q: Query) {
  for (const tier of tiers) await q(sql`INSERT INTO "PlanQuota"(tier,caps) VALUES(${tier},${JSON.stringify(quotas[tier])}::jsonb) ON CONFLICT(tier) DO UPDATE SET caps=excluded.caps WHERE "PlanQuota".caps<>excluded.caps RETURNING tier`)
}
function postgres(): Database {
  const db = new PrismaClient();
  const wrap =
    (tx: Prisma.TransactionClient): Query =>
    (stmt) =>
      tx.$queryRaw(stmt);
  return {
    query: wrap(db),
    transaction: (fn) =>
      db.$transaction((tx) => fn(wrap(tx)), { timeout: 30000 }),
    close: () => db.$disconnect(),
  };
}
export async function embedded(test = false): Promise<Database> {
  if (process.env.NODE_ENV === "production")
    throw Error("Set DATABASE_URL for production");
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = path.join(process.cwd(), ".relay");
  if (!test) await mkdir(dir, { recursive: true, mode: 0o700 });
  const db = new PGlite(test ? "memory://" : path.join(dir, "dev"));
  await db.waitReady;
  const root = path.join(process.cwd(), "prisma/migrations");
  const migrations = (await readdir(root))
    .filter((n) => /^\d+_/.test(n))
    .sort();
  await db.transaction(async (tx) => {
    await tx.exec(
      'CREATE TABLE IF NOT EXISTS "_relay_versions" (name text PRIMARY KEY)',
    );
    const applied = new Set(
      (
        await tx.query<{ name: string }>('SELECT name FROM "_relay_versions"')
      ).rows.map((r) => r.name),
    );
    for (const name of migrations) {
      if (applied.has(name)) continue;
      const legacy =
        name === "202612290001_identity" &&
        (
          await tx.query(
            "SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='User'",
          )
        ).rows.length;
      if (!legacy)
        await tx.exec(
          await readFile(path.join(root, name, "migration.sql"), "utf8"),
        );
      await tx.query('INSERT INTO "_relay_versions" VALUES ($1)', [name]);
    }
  });
  const wrap =
    (tx: Pick<typeof db, "query">): Query =>
    async <T>(stmt: Prisma.Sql) =>
      (await tx.query<T>(stmt.text, stmt.values)).rows;
  await configurePlans(wrap(db));
  return {
    query: wrap(db),
    transaction: (fn) => db.transaction((tx) => fn(wrap(tx))),
    close: () => db.close(),
  };
}
const globalDb = globalThis as typeof globalThis & {
  relayDB?: Promise<Database>;
};
export async function database() {
  const db = await (globalDb.relayDB ??= (
    process.env.DATABASE_URL ? Promise.resolve(postgres()) : embedded()
  ).catch((err) => {
    delete globalDb.relayDB;
    throw err;
  }));
  await ensureReports(db);
  await (configured??=configurePlans(db.query).catch(e=>{configured=undefined;throw e}));
  return db;
}
// A running embedded development server retains its connection through hot reloads.
let configured:Promise<void>|undefined;
let ready: Promise<void> | undefined;
export async function ensureReports(db: Database) {
  if (process.env.NODE_ENV !== "development" || process.env.DATABASE_URL)
    return;
  return (ready ??= db
    .transaction(async (q) => {
      for (const name of ["202612310002_reports", "202612310003_team","202612310004_session_scope","202701010001_settings","202701010002_billing","202701010003_agents","202701010004_ai"]) {
        if (
          (await q(sql`SELECT name FROM "_relay_versions" WHERE name=${name}`))
            .length
        )
          continue;
        const ddl = await readFile(
          "prisma/migrations/" + name + "/migration.sql",
          "utf8",
        );
        for (const statement of ddl.split(/;\n(?=CREATE|ALTER|UPDATE|INSERT)/))
          await q(Prisma.raw(statement));
        await q(
          sql`INSERT INTO "_relay_versions" VALUES (${name}) RETURNING name`,
        );
      }
    })
    .catch((e) => {
      ready = undefined;
      throw e;
    }));
}
