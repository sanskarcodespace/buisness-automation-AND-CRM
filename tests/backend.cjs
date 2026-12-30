const { strict: a } = require("node:assert");
const { embedded, sql } = require("../.test-build/db");
const {
  signup,
  requestLink,
  consume,
  current,
  login,
  logout,
  limit,
  googleLogin,
} = require("../.test-build/auth");
const {
  save,
  progress,
  dashboard,
  authorize,
  platformAdmin,
} = require("../.test-build/workspace");
const {
  defaults,
  localize,
  greetings,
  draft,
} = require("../.test-build/fields");
const hindi = localize(defaults, "Hindi");
a.equal(hindi.welcome, greetings.Hindi);
a.equal(localize(hindi, "Hinglish").welcome, greetings.Hinglish);
a.equal(localize({ ...defaults, language: "Hindi" }).welcome, greetings.Hindi);
const custom = draft.parse({
  ...hindi,
  customWelcome: true,
  welcome: "Namaste!",
});
a.equal(localize(custom, "English").welcome, "Namaste!");
async function test() {
  const db = await embedded(true),
    q = db.query;
  try {
    const email = "test@example.com",
      p = "a-test-passphrase",
      changed = "a-new-test-password";
    const v = await signup(db, email, p);
    a.ok(v);
    a.equal(await signup(db, email.toUpperCase(), p), null);
    a.equal(await current(q), null);
    await a.rejects(login(db, email, p, false), /Verify/);
    await q(
      sql`UPDATE "VerificationToken" SET expires=now()-interval '1 minute' RETURNING uid`,
    );
    await a.rejects(consume(db, v), /expired/);
    const key = await requestLink(db, email, false);
    const s = await consume(db, key);
    await a.rejects(consume(db, key), /expired/);
    const u = await current(q, s.value);
    a.equal(u.done, false);
    await a.rejects(login(db, email, "wrong", true), /incorrect/);
    const long = await login(db, email, p, true);
    a.equal(long.seconds, 2592000);
    a.equal((await current(q, long.value)).uid, u.uid);
    await logout(q, long.value);
    a.equal(await current(q, long.value), null);
    const expired = await requestLink(db, email, true);
    await q(sql`UPDATE "PasswordReset" SET expires=now() RETURNING uid`);
    await a.rejects(consume(db, expired, changed), /expired/);
    const reset = await requestLink(db, email, true);
    await consume(db, reset, changed);
    a.equal(await current(q, s.value), null);
    await a.rejects(consume(db, reset, p), /expired/);
    await a.rejects(login(db, email, p, false), /incorrect/);
    const session = await login(db, email, changed, false);
    const data = {
      ...defaults,
      fullName: "Sample User",
      business: "Relay Test",
      industry: "Fitness",
      goals: ["Generate leads"],
      channels: ["WhatsApp"],
      workspace: "Sample workspace",
      slug: "sample-space",
    };
    await save(db, u.uid, 0, 2, data, false);
    a.equal((await progress(q, u.uid)).step, 2);
    await a.rejects(save(db, u.uid, 0, 1, data, false), /another tab/);
    await a.rejects(save(db, u.uid, 1, 5, { ...data, role: "OWNER" }, true));
    await save(db, u.uid, 1, 5, data, true);
    a.equal((await current(q, session.value)).done, true);
    const own = await dashboard(q, u.uid);
    a.equal(own.role, "OWNER");
    await a.rejects(platformAdmin(q, u.uid));
    const other = await current(
      q,
      (await googleLogin(db, "second@example.com", "fixture-subject")).value,
    );
    await a.rejects(googleLogin(db, email, "different-subject"));
    await a.rejects(dashboard(q, other.uid, own.org), /denied/);
    await a.rejects(save(db, other.uid, 0, 5, data, true), /taken/);
    await save(db, other.uid, 0, 5, { ...data, slug: "other-space" }, true);
    a.equal((await dashboard(q, other.uid)).list.length, 1);
    await q(
      sql`INSERT INTO "Membership"(uid,org) VALUES(${other.uid},${own.org}) RETURNING uid`,
    );
    a.equal(await authorize(q, other.uid, own.org, "read"), "VIEWER");
    await a.rejects(authorize(q, other.uid, own.org, "manage"));
    await a.rejects(authorize(q, other.uid, own.org, "ownership"));
    const { board, mutate } = require("../.test-build/board");
    const {
      standard,
      widgetRows,
      shift,
    } = require("../.test-build/board-model");
    a.deepEqual(
      widgetRows(standard)
        .filter((w) => w.half)
        .map((w) => w.name),
      ["Setup", "Tasks", "Inbox", "Pipeline"],
    );
    const saved = {
      ...standard,
      order: [
        "Metrics",
        "Setup",
        "Activity",
        "Tasks",
        "Inbox",
        "Pipeline",
        "Insights",
      ],
      hidden: ["Inbox"],
    };
    const visible = widgetRows(saved);
    a.deepEqual(
      visible.map((w) => w.name),
      saved.order.filter((w) => w !== "Inbox"),
    );
    a.deepEqual(
      visible.filter((w) => w.half).map((w) => w.name),
      ["Tasks", "Pipeline"],
    );
    const { org } = own,
      uid = u.uid;
    const act = (change) => mutate(db, uid, org, change);
    const empty = await board(q, uid, org);
    a.equal(empty.tasks.length + empty.records.length, 0);
    a.deepEqual(empty.checks, [
      true,
      true,
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
    a.equal(empty.notes.length, 2);
    const task = {
      title: "Follow up",
      description: "Notes",
      due: empty.today,
      priority: "High",
      assignee: uid,
      done: false,
    };
    const foreign = (await dashboard(q, other.uid)).list.find(
      (w) => w.id !== org,
    ).id;
    await a.rejects(
      mutate(db, other.uid, org, { kind: "create", task }),
      /denied/,
    );
    await a.rejects(
      mutate(db, other.uid, foreign, { kind: "create", task }),
      /denied/,
    );
    const created = await act({ kind: "create", task });
    const { id, version } = created.tasks[0];
    a.equal(created.notes.length, 4);
    a.equal((await board(q, other.uid, foreign)).tasks.length, 0);
    await a.rejects(
      mutate(db, other.uid, foreign, { kind: "delete", id, version }),
      /changed/,
    );
    const reminders = (state) =>
      state.notes.filter((n) => n.key.startsWith("due:" + id + ":"));
    const only = (state) => {
      const rows = reminders(state);
      a.equal(rows.length, 1);
      return rows[0];
    };
    // Use a distinct timestamp even when all edits finish within one second.
    const originalKey = only(created).key;
    await q(
      sql`UPDATE "Notification" SET created='2020-01-01 10:30:00' WHERE org=${org} AND uid=${uid} AND key=${originalKey} RETURNING key`,
    );
    const read = only(await act({ kind: "read", seen: true }));
    a.ok(read.seen);
    let currentTask = task,
      taskVersion = version;
    async function edit(patch) {
      currentTask = { ...currentTask, ...patch };
      const result = await act({
        kind: "update",
        id,
        version: taskVersion,
        task: currentTask,
      });
      taskVersion = result.tasks[0].version;
      return result;
    }
    a.deepEqual(only(await edit({ description: "Updated notes" })), read);
    const renamed = only(await edit({ title: "Edited" }));
    a.deepEqual(renamed, { ...read, body: "Edited is due " + task.due });
    a.deepEqual(only(await edit({ priority: "Low" })), renamed);
    a.equal(reminders(await edit({ due: shift(task.due, 5) })).length, 0);
    const tomorrow = shift(task.due, 1);
    const rescheduled = only(await edit({ due: tomorrow }));
    a.equal(rescheduled.key, "due:" + id + ":" + tomorrow);
    a.equal(rescheduled.seen, false);
    await act({ kind: "read", seen: true });
    const completed = await edit({ done: true });
    a.ok(
      completed.tasks[0].done &&
        completed.notes.some((n) => n.body.includes("Completed")),
    );
    a.equal(reminders(completed).length, 0);
    await a.rejects(act({ kind: "delete", id, version }), /changed/);
    const reopened = await edit({ done: false });
    a.ok(!reopened.tasks[0].done);
    a.equal(only(reopened).seen, false);
    const reassigned = await edit({ assignee: other.uid });
    a.equal(reminders(reassigned).length, 0);
    const recipient = await board(q, other.uid, org);
    a.equal(only(recipient).seen, false);
    a.equal(only(recipient).body, "Edited is due " + tomorrow);
    a.deepEqual(only(await board(q, other.uid, org)), only(recipient));
    await mutate(db, other.uid, org, { kind: "read", seen: true });
    await edit({ description: "Updated by manager" });
    a.ok(only(await board(q, other.uid, org)).seen);
    a.ok((await act({ kind: "read", seen: true })).notes.every((n) => n.seen));
    await act({ kind: "layout", layout: { ...standard, dark: true } });
    a.ok((await board(q, uid, org)).prefs.dark);
    a.ok(!(await board(q, other.uid, org)).prefs.dark);
    const deleted = await act({ kind: "delete", id, version: taskVersion });
    a.equal(reminders(await board(q, other.uid, org)).length, 0);
    a.ok(!deleted.tasks.length && deleted.checks[3]);
    console.log(
      "Dashboard task lifecycle, isolation, assignment, notifications and preferences passed",
    );
    await require("./crm.cjs")(db, uid, org, other.uid, foreign);
    await require("./studio.cjs")(db, uid, org, other.uid, foreign);
    await require("./flows.cjs")(db, uid, org, other.uid, foreign);
    await require("./n8n.cjs")(db, uid, org, other.uid, foreign);
    await require("./campaigns.cjs")(db, uid, org, other.uid, foreign);
    await limit(q, "test", 1);
    await a.rejects(limit(q, "test", 1), /Too many/);
    await q(sql`UPDATE "Session" SET expires=now() RETURNING uid`);
    a.equal(await current(q, session.value), null);
    console.log(
      "Passed: signup, duplicate, verification, credentials, logout, session expiry, recovery, onboarding, slug rollback, isolation, roles, throttling",
    );
  } finally {
    await db.close();
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
