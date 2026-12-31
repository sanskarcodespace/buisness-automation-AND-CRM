const a = require("node:assert/strict"),
  { embedded, sql } = require("../.test-build/db"),
  { insights, reportTick } = require("../.test-build/insights"),
  {
    dated,
    defaults,
    select,
    fixture,
    summary,
    measure,
  } = require("../.test-build/insight-model");
async function test() {
  const zone = "Asia/Kolkata",
    day = "2026-12-31",
    c = defaults(day);
  const rows = dated(
    [
      { kind: "Lead", at: "2026-12-30T18:29:59Z" },
      { kind: "Lead", at: "2026-12-30T18:30:00Z" },
    ],
    zone,
  );
  a.deepEqual(
    rows.map((x) => x.Day),
    ["2026-12-30", day],
  );
  a.equal(select(rows, { ...c, period: "Today" }, day).prior.length, 1);
  a.equal(measure([], "Conversion %", c), null);
  const sample = fixture(zone, new Date("2026-12-31T12:00:00Z"));
  const midnight = select(sample.rows, { ...c, period: "Today" }, day);
  a.equal(measure(midnight.current, "Leads", c), 6);
  a.equal(measure(midnight.current, "Converted", c), 2);
  a.equal(measure(midnight.prior, "Converted", c), 1);
  a.equal(
    select(sample.rows, { ...c, mode: "Simulation" }, day).current.length,
    0,
  );
  a.deepEqual(summary(sample.rows, c), {
    Leads: 12,
    "Conversion %": 25,
    "Pipeline ₹": 0,
    "Revenue ₹": 30000,
  });
  const db = await embedded(true),
    q = db.query,
    org = crypto.randomUUID(),
    uid = crypto.randomUUID();
  try {
    await q(
      sql`INSERT INTO "User"(id,email) VALUES(${uid},'report@example.invalid') RETURNING id`,
    );
    await q(
      sql`INSERT INTO "Organisation"(id,name,slug) VALUES(${org},'Test','test') RETURNING id`,
    );
    await q(
      sql`INSERT INTO "Membership"(org,uid,role) VALUES(${org},${uid},'OWNER') RETURNING uid`,
    );
    const run = (args) => insights(db, uid, { org, ...args });
    await a.rejects(run({ kind: "read", org: crypto.randomUUID() }), /denied/);
    const saved = await run({
      kind: "save",
      name: "Daily",
      config: { ...c, schedule: "Daily" },
    });
    a.equal(saved.reports.length, 1);
    a.equal(
      (await run({ kind: "read", known: saved.revision })).rows,
      undefined,
    );
    await q(sql`UPDATE "InsightReport" SET due=now() RETURNING id`);
    await reportTick(db);
    const r = await run({ kind: "read" });
    a.equal(r.reports[0].snapshot.totals.Leads, 0);
    a.notEqual(r.revision, saved.revision);
    a.equal(
      (await run({ kind: "delete", id: r.reports[0].id })).reports.length,
      0,
    );
    await q(sql`UPDATE "Membership" SET role='VIEWER' RETURNING uid`);
    await a.rejects(run({ kind: "read" }), /denied/);
    console.log("Reports passed");
  } finally {
    await db.close();
  }
}
test().catch((e) => {
  console.error(e.message, e.stack?.slice(0, 350));
  process.exitCode = 1;
});
