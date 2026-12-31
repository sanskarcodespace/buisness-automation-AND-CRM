const assert = require("node:assert/strict");
const { embedded, sql } = require("../.test-build/db");
const { issue, current, login, hash } = require("../.test-build/auth");
const {
  settings,
  apiRead,
  validateBackup,
} = require("../.test-build/settings");
const { totp } = require("../.test-build/factor");
const { board } = require("../.test-build/board");
async function run() {
  process.env.RELAY_SECURITY_KEY = Buffer.alloc(32, 9).toString("base64");
  const db = await embedded(true),
    q = db.query,
    id = () => crypto.randomUUID(),
    uid = id(),
    org = id(),
    viewer = id(),
    password = "Synthetic-only-123",
    email = uid + "@example.test";
  try {
    assert.equal(totp("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 1), "287082");
    await q(
      sql`INSERT INTO "Organisation"(id,name,slug) VALUES(${org},'Settings',${org}) RETURNING id`,
    );
    await q(
      sql`INSERT INTO "BusinessProfile"(org,data) VALUES(${org},'{"business":"Lab","zone":"Asia/Kolkata","logo":"","color":"#123456"}') RETURNING org`,
    );
    for (const person of [uid, viewer]) {
      await q(
        sql`INSERT INTO "User"(id,email,password,verified) VALUES(${person},${person + "@example.test"},${await hash(password)},now()) RETURNING id`,
      );
      await q(
        sql`INSERT INTO "Membership"(org,uid,role) VALUES(${org},${person},${person === viewer ? "VIEWER" : "OWNER"}::"Role") RETURNING uid`,
      );
      await q(
        sql`INSERT INTO "Onboarding"(uid,org,data,completed) VALUES(${person},${org},'{"fullName":"QA Owner","photo":""}',now()) RETURNING uid`,
      );
    }
    const session = (await issue(q, uid, false)).value,
      other = (await issue(q, viewer, false)).value;
    const call = (kind, extra = {}) =>
      settings(db, uid, session, { kind, org, confirm: true, ...extra });
    for (const kind of ["backup", "archive", "issue", "rename", "data", "lab"])
      await assert.rejects(
        settings(db, viewer, other, {
          kind,
          org,
          confirm: true,
          name: "Denied",
        }),
      );
    await assert.rejects(call("archive"));
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";
    const lab = await call("lab");
    if (prev) process.env.NODE_ENV = prev;
    else delete process.env.NODE_ENV;
    const [account, pass] = lab.once.split(" / ");
    const labCookie = await login(db, account, pass, false);
    const labUser = await current(q, labCookie.value);
    assert.notEqual(labUser.workspace, org);
    await assert.rejects(board(q, labUser.uid, org));
    await call("business", {
      data: {
        business: "Settings Lab",
        logo: "",
        color: "#098765",
        industry: "Services",
        address: "Test",
        phone: "",
        email: "",
        website: "",
        zone: "UTC",
        currency: "USD",
        dateFormat: "YYYY-MM-DD",
        opens: "09:00",
        closes: "18:00",
        days: ["Tue"],
        holidays: ["2027-01-01"],
        available: false,
      },
    });
    const changed = await board(q, uid, org);
    assert.equal(changed.profile.openNow, false);
    assert.equal(changed.profile.currency, "USD");
    const before = await current(q, session);
    await call("personal", {
      data: {
        language: "Hindi",
        photo: "",
        fullName: "Test Person",
        phone: "123",
        job: "Lab",
        zone: "UTC",
      },
    });
    assert.notEqual(before.revision, (await current(q, session)).revision);
    assert.equal((await call("read")).person.fullName, "Test Person");
    await q(sql`DELETE FROM "Notification" WHERE org=${org} RETURNING key`);
    await call("alerts", {
      data: { muted: ["Inbox"], frequency: "Instant", from: "", until: "" },
    });
    await q(
      sql`INSERT INTO "Notification"(uid,org,key,body) VALUES(${uid},${org},'inbox:test','hidden'),(${uid},${org},'lead:test','shown') RETURNING key`,
    );
    assert.equal((await call("notifications")).notes.length, 1);
    await call("bulk", { keys: ["lead:test"], set: "archive" });
    assert.equal((await call("notifications")).notes[0].archived, true);
    await call("alerts", {
      data: { muted: [], frequency: "Hourly", from: "22:00", until: "07:00" },
    });
    await q(
      sql`INSERT INTO "Notification"(uid,org,key,body) VALUES(${uid},${org},'lead:later','later') RETURNING key`,
    );
    assert.equal((await call("notifications")).notes.length, 1);
    const { backup } = await call("backup");
    assert.equal(validateBackup(backup, org), 9);
    assert.throws(() => validateBackup(backup, id()));
    backup.contents.records.Contact.push({ org });
    assert.throws(() => validateBackup(backup, org));
    const key = (
      await call("issue", { scope: "workspace", days: 30, name: "Lab key" })
    ).once;
    assert.equal((await apiRead(db, key, "workspace"))[0].id, org);
    await assert.rejects(apiRead(db, key, "contacts"));
    const info = await call("read");
    assert(!JSON.stringify(info).includes(key));
    const kid = info.keys[0].id;
    const next = (await call("rotate", { id: kid })).once;
    await assert.rejects(apiRead(db, key, "workspace"));
    await call("retire", { id: kid });
    await assert.rejects(apiRead(db, next, "workspace"));
    await call("create", { name: "Second", slug: "second", zone: "UTC" });
    const second = (await current(q, session)).workspace;
    assert.notEqual(second, org);
    await assert.rejects(
      settings(db, viewer, other, { org: second, kind: "read" }),
    );
    await call("archive");
    await assert.rejects(board(q, uid, org));
    await call("restore", { org: second, target: org });
    assert.equal((await board(q, uid, org)).org, org);
    const { secret, codes } = await call("prepare", { password });
    const code = totp(secret, Math.floor(Date.now() / 30000));
    await assert.rejects(call("enable", { password, code, saved: false }));
    await call("enable", { password, code, saved: true });
    await assert.rejects(login(db, email, password, false));
    await assert.rejects(login(db, email, password, false, code));
    const signed = await login(
      db,
      email,
      password,
      false,
      codes[0],
      "Synthetic device",
    );
    await assert.rejects(login(db, email, password, false, codes[0]));
    const read = await call("read");
    assert.equal(read.remaining, 7);
    assert(!JSON.stringify(read).includes(secret));
    await call("revoke", { sid: read.sessions.find((s) => !s.current).sid });
    assert.equal(await current(q, signed.value), null);
    await call("disable", { password, code: codes[1] });
    await call("password", { password, next: "New-Synthetic-123" });
    await assert.rejects(login(db, email, password, false));
    await login(db, email, "New-Synthetic-123", false);
    console.log(
      "Settings isolation, preferences, archive, backup, notifications, key scopes, TOTP, recovery and session revocation passed",
    );
  } finally {
    await db.close();
  }
}
run().catch((e) => {
  console.error(e.message, e.stack?.split("\n").slice(-4));
  process.exitCode = 1;
});
