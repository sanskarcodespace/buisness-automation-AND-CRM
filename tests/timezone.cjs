const assert = require("node:assert/strict");
const { settingsTime } = require("../.test-build/settings-time");
const { settings } = require("../.test-build/settings");
const { embedded, sql } = require("../.test-build/db");
const { issue, current } = require("../.test-build/auth");
const { notifications, board } = require("../.test-build/board");
const { securityLab } = require("../.test-build/security-lab");
const id = () => crypto.randomUUID();
const clock = {
  zone: "America/New_York",
  personalZone: "Asia/Kolkata",
  dateFormat: "YYYY-MM-DD",
};
const personal = settingsTime(clock, "personal"),
  workspace = settingsTime(clock, "workspace");
async function test() {
  process.env.TZ = "Asia/Kolkata";
  const examples = [
    ["2026-12-31T14:13:46Z", "2026-12-31 · 19:43:46"],
    ["2026-12-31T12:05:04Z", "2026-12-31 · 17:35:04"],
    ["2026-12-31T18:29:59Z", "2026-12-31 · 23:59:59"],
    ["2026-12-31T18:30:00Z", "2027-01-01 · 00:00:00"],
    ["2024-02-29T18:30:00Z", "2024-03-01 · 00:00:00"],
  ];
  for (const [iso, expected] of examples) assert.equal(personal(iso), expected);
  assert.equal(personal("2027-01-01T00:00:00+05:30"), examples[3][1]);
  assert.equal(personal("2026-12-31T18:30:00"), "—");
  assert.equal(workspace("2027-01-01T00:00:00Z"), "2026-12-31 · 19:00:00");
  assert.equal(workspace("2026-03-08T06:59:59Z"), "2026-03-08 · 01:59:59");
  assert.equal(workspace("2026-03-08T07:00:00Z"), "2026-03-08 · 03:00:00");
  const db = await embedded(true),
    q = db.query,
    org = id(),
    uid = id();
  try {
    await q(
      sql`INSERT INTO "Organisation"(id,name,slug) VALUES(${org},'Clock',${org}) RETURNING id`,
    );
    await q(
      sql`INSERT INTO "BusinessProfile"(org,data) VALUES(${org},'{"zone":"America/New_York","business":"Clock","dateFormat":"YYYY-MM-DD"}') RETURNING org`,
    );
    await q(
      sql`INSERT INTO "User"(id,email,verified) VALUES(${uid},${uid + "@relay.test"},now()) RETURNING id`,
    );
    await q(
      sql`INSERT INTO "Membership"(org,uid,role) VALUES(${org},${uid},'OWNER') RETURNING uid`,
    );
    await q(
      sql`INSERT INTO "Onboarding"(uid,org,data,completed) VALUES(${uid},${org},'{"fullName":"Clock"}',now()) RETURNING uid`,
    );
    const cookie = (await issue(q, uid, false)).value;
    const call = async (kind, extra = {}) =>
      JSON.parse(
        JSON.stringify(
          await settings(db, uid, cookie, { org, kind, ...extra }),
        ),
      );
    const initial = await current(q, cookie);
    await call("personal", {
      data: {
        fullName: "Clock",
        language: "English",
        phone: "",
        job: "",
        photo: "",
        zone: "Asia/Kolkata",
      },
    });
    assert.notEqual((await current(q, cookie)).revision, initial.revision);
    const { profile } = await board(q, uid, org);
    assert.equal(profile.personalZone, clock.personalZone);
    assert.equal(profile.zone, clock.zone);
    for (const [iso] of examples) {
      await q(
        sql`INSERT INTO "Notification"(org,uid,key,body,created) VALUES(${org},${uid},${iso},'Test',${iso}::timestamptz AT TIME ZONE 'UTC') RETURNING key`,
      );
    }
    const dashboard = await notifications(q, uid, org);
    const centre = (await call("notifications")).notes;
    for (const [iso, expected] of examples) {
      const row = centre.find((n) => n.key === iso);
      assert.equal(Date.parse(row.created), Date.parse(iso));
      assert.equal(settingsTime(profile, "personal")(row.created), expected);
      assert.equal(
        personal(dashboard.find((n) => n.key === iso).stamp),
        expected,
      );
    }
    await q(
      sql`UPDATE "Session" SET created='2026-12-31 18:30:00',expires='2099-12-31 18:30:00' WHERE uid=${uid} RETURNING uid`,
    );
    await q(
      sql`INSERT INTO "AuditLog"(id,uid,event,created) VALUES(${id()},${uid},'security.test','2026-12-31 18:30:00') RETURNING id`,
    );
    await q(
      sql`INSERT INTO "ImportHistory"(id,org,actor,accepted,rejected,created) VALUES(${id()},${org},${uid},1,0,'2026-12-31 18:30:00') RETURNING id`,
    );
    const info = await call("read");
    assert.equal(personal(info.sessions[0].created), examples[3][1]);
    assert.equal(personal(info.sessions[0].expires), "2100-01-01 · 00:00:00");
    assert.equal(
      personal(info.history.find((h) => h.event === "security.test").created),
      examples[3][1],
    );
    assert.equal(
      workspace((await call("data")).imports[0].created),
      "2026-12-31 · 13:30:00",
    );
    console.log(
      "Kolkata notification parity, shared workspace time, session expiry, history, midnight, leap day and DST passed",
    );
  } finally {
    await db.close();
  }
  process.env.NODE_ENV = "development";
  process.env.RELAY_SECURITY_KEY = Buffer.alloc(32, 4).toString("base64");
  delete process.env.DATABASE_URL;
  for (const scenario of [
    "TOTP",
    "Recovery codes",
    "Session revocation",
    "API keys",
    "Backup validation",
  ]) {
    assert.ok(await securityLab(scenario));
    console.log("Isolated security check passed", scenario);
  }
}
test().catch((e) => {
  console.error(e.message, e.stack?.split("\n").slice(-3));
  process.exitCode = 1;
});
