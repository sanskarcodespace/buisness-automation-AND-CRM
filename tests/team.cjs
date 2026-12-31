const assert = require("node:assert/strict");
const { embedded, sql } = require("../.test-build/db"),
  { team } = require("../.test-build/team"),
  { authorize } = require("../.test-build/workspace"),
  { answerTeam } = require("../.test-build/team-model");
async function test() {
  const db = await embedded(true),
    q = db.query,
    org = crypto.randomUUID(),
    other = crypto.randomUUID(),
    owner = crypto.randomUUID(),
    agent = crypto.randomUUID(),
    viewer = crypto.randomUUID();
  try {
    for (const key of [org, other])
      await q(
        sql`INSERT INTO "Organisation"(id,name,slug) VALUES(${key},'Lab',${key}) RETURNING id`,
      );
    for (const uid of [owner, agent, viewer])
      await q(
        sql`INSERT INTO "User"(id,email,verified) VALUES(${uid},${uid + "@example.org"},now()) RETURNING id`,
      );
    await q(
      sql`INSERT INTO "Membership"(org,uid,role) VALUES(${org},${owner},'OWNER'),(${org},${viewer},'VIEWER'),(${other},${agent},'OWNER') RETURNING uid`,
    );
    const run = (uid, kind, extra = {}) =>
      team(db, uid, { org, kind, ...extra });
    const env = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";
    const credentials = (await run(owner, "qa")).qa;
    if (env) process.env.NODE_ENV = env;
    else delete process.env.NODE_ENV;
    const { login, current, selectWorkspace, logout } = require("../.test-build/auth");
    const { board } = require("../.test-build/board");
    assert.equal(credentials.length, 5);
    const cookies = {};
    for (const entry of credentials) {
      const session = await login(db, entry.email, entry.password, false);
      cookies[entry.role] = session.value;
      const user = await current(q, session.value);
      const dash = await board(q, user.uid);
      assert.equal(dash.role, entry.role);
      assert.equal(dash.list.length, entry.role === "OWNER" ? 2 : 1);
    }
    // Two tabs observe the same cookie jar. A full account swap must
    // invalidate even if both accounts belong to the same organisation.
    let cookie = cookies.OWNER;
    const observe = () => current(q, cookie);
    const initialOwner = await observe();
    cookie = cookies.VIEWER;
    const restricted = await observe();
    assert.notEqual(initialOwner.revision, restricted.revision);
    assert.equal((await board(q, restricted.uid, restricted.workspace)).role, "VIEWER");
    await assert.rejects(selectWorkspace(q, cookie, other));
    cookie = cookies.OWNER;
    assert.equal((await observe()).revision, initialOwner.revision);
    const alternate = (await board(q, initialOwner.uid)).list.find(w => w.id !== initialOwner.workspace);
    await selectWorkspace(q, cookie, alternate.id);
    const changed = await observe();
    assert.equal(changed.workspace, alternate.id);
    assert.notEqual(changed.revision, initialOwner.revision);
    await selectWorkspace(q, cookie, initialOwner.workspace);
    assert.equal((await observe()).revision, initialOwner.revision);
    await logout(q, cookie);
    assert.equal(await observe(), null);
    cookie = cookies.VIEWER;
    await q(sql`UPDATE "Session" SET expires=now() WHERE uid=${restricted.uid} RETURNING uid`);
    assert.equal(await observe(), null);
    const invite = { role: "AGENT", email: agent + "@example.org" };
    await assert.rejects(run(viewer, "invite", invite));
    await run(owner, "invite", invite);
    await assert.rejects(run(viewer, "accept", { target: org }));
    await run(owner, "revoke", invite);
    await assert.rejects(run(agent, "accept", { org: other, target: org }));
    await run(owner, "invite", invite);
    await q(
      sql`UPDATE "Invitation" SET expires=now()-interval '1 minute' WHERE org=${org} RETURNING org`,
    );
    await assert.rejects(run(agent, "accept", { org: other, target: org }));
    await run(owner, "invite", invite);
    await run(agent, "accept", { org: other, target: org });
    const first = await run(owner, "read");
    const p = first.members.find((m) => m.uid === agent);
    assert.equal(p.role, "AGENT");
    await assert.rejects(
      run(agent, "transfer", { target: owner, confirm: true }),
    );
    const edit = { ...p, target: agent, denied: ["CRM"] };
    await run(owner, "edit", edit);
    await assert.rejects(authorize(q, agent, org, "reply", "CRM"));
    await authorize(q, agent, org, "reply", "Inbox");
    const a = await run(agent, "post", {
      body: "Internal",
      mentions: [owner],
      parent: null,
    });
    const b = await run(owner, "post", {
      body: "Reply",
      mentions: [],
      parent: a.posts[0].id,
    });
    assert.equal(b.posts.length, 2);
    assert.equal((await run(agent, "read", { org: other })).posts.length, 0);
    assert.equal((await run(viewer, "read")).audit.length, 0);
    await assert.rejects(
      run(viewer, "post", { body: "No", parent: null, mentions: [] }),
    );
    const task = crypto.randomUUID();
    await q(
      sql`INSERT INTO "Task"(id,org,title,description,due,priority,assignee) VALUES(${task},${org},'Test','','','Normal',${owner}) RETURNING id`,
    );
    const items = (await run(owner, "read")).work;
    assert.equal(
      (await run(owner, "route", { items, mode: "load" })).work[0].owner,
      agent,
    );
    await assert.rejects(run(owner, "route", { items, mode: "round" }));
    const { insights } = require("../.test-build/insights");
    const stats = await insights(db, owner, { org, kind: "read" });
    assert.equal(
      stats.rows.find((r) => r.id === task).values["Open workload"],
      1,
    );
    await run(agent, "availability", { available: false });
    const moved = (
      await run(owner, "route", {
        items: (await run(owner, "read")).work,
        mode: "round",
      })
    ).work;
    assert.equal(moved[0].owner, owner);
    await assert.rejects(
      run(owner, "edit", { ...edit, target: owner, active: false }),
    );
    await run(owner, "edit", { ...edit, active: false });
    await assert.rejects(run(agent, "read"));
    await authorize(q, agent, other, "ownership");
    await run(owner, "edit", edit);
    assert.match(answerTeam("कितने टीम सदस्य हैं?", first.members, false), /3/);
    assert.match(answerTeam("kaun available hai", first.members, false), /2/);
    await run(owner, "transfer", { target: agent, confirm: true });
    await authorize(q, agent, org, "ownership");
    await assert.rejects(authorize(q, owner, org, "ownership"));
    console.log(
      "Team role, tenant, assignment, audit, discussion, revocation and transfer passed",
    );
  } finally {
    await db.close();
  }
}
test().catch((e) => {
  console.error(e.message, e.stack?.slice(0, 420));
  process.exitCode = 1;
});
