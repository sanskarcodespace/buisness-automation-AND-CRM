const fs = require("node:fs/promises"),
  os = require("node:os"),
  path = require("node:path"),
  a = require("node:assert/strict");
const { PGlite } = require("@electric-sql/pglite");
const { embedded, sql } = require("../.test-build/db");
async function test() {
  const cwd = process.cwd(),
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "relay-test-"));
  try {
    await fs.cp("prisma/migrations", path.join(dir, "prisma/migrations"), {
      recursive: true,
    });
    process.chdir(dir);
    await fs.mkdir(".relay");
    const db = new PGlite(path.join(dir, ".relay/dev"));
    await db.exec(
      await fs.readFile(
        "prisma/migrations/202612290001_identity/migration.sql",
        "utf8",
      ),
    );
    await db.exec(
      `INSERT INTO "Organisation"(id,slug,name) VALUES ('before','legacy','Existing tenant')`,
    );
    await db.close();
    for (let i = 0; i < 2; i++) {
      const next = await embedded();
      try {
        a.equal(
          (
            await next.query(
              sql`SELECT name FROM "Organisation" WHERE id='before'`,
            )
          )[0].name,
          "Existing tenant",
        );
        a.equal((await next.query(sql`SELECT id FROM "Task"`)).length, 0);
        a.equal((await next.query(sql`SELECT id FROM "Campaign"`)).length, 0);
        a.equal(
          (
            await next.query(
              sql`SELECT id FROM "PipelineStage" WHERE org='before'`,
            )
          ).length,
          7,
        );
        a.equal(
          (await next.query(sql`SELECT name FROM "_relay_versions"`)).length,
          (await fs.readdir("prisma/migrations")).filter(n=>/^\d+_/.test(n)).length,
        );
      } finally {
        await next.close();
      }
    }
    console.log("Legacy migration preserved tenant on upgrade and reopen");
  } finally {
    process.chdir(cwd);
    await fs.rm(dir, { recursive: true, force: true });
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
