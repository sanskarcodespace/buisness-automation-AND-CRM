const a = require("node:assert/strict"),
  { crm } = require("../.test-build/crm"),
  { blank, initial, encodeCSV, parseCSV } = require("../.test-build/crm-model"),
  { board, mutate } = require("../.test-build/board"),
  { sql } = require("../.test-build/db");
module.exports = async function (db, uid, org, viewer, foreign) {
  const q = db.query,
    call = (kind, args = {}) => crm(db, uid, org, { ...args, kind }),
    other = (kind, args = {}) => crm(db, viewer, org, { ...args, kind });
  const lead = {
    data: {
      ...blank,
      name: "Asha",
      email: "Asha@example.org",
      phone: "+91 98765 43210",
      source: "Website",
      custom: { "Preferred property location": "Faridabad" },
    },
    owner: uid,
    stage: "new",
    status: "Open",
    factors: [100, 90, 90, 95, 80, 100],
  };
  const { id } = await call("save", lead);
  const open = () => call("profile", { id }),
    ref = async () => ({ id, version: (await open()).version });
  const profile = await open();
  a.equal(profile.score, 93);
  const [stored] = await q(
    sql`SELECT to_char(created,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS stamp FROM "Contact" WHERE org=${org} AND id=${id}`,
  );
  a.equal(new Date(profile.created).toISOString(), stored.stamp);
  a.equal(new Date(profile.events[0].created).toISOString(), stored.stamp);
  a.equal(new Date(profile.history[0].created).toISOString(), stored.stamp);
  a.equal((await call("list")).count, 1);
  a.equal(
    (
      await call("list", {
        filter: {
          ...initial,
          search: "Asha",
          rules: [{ field: "score", op: "≥", value: "75" }],
        },
      })
    ).count,
    1,
  );
  for (const [search, expected] of [
    ["designation", 0],
    ["Faridabad", 1],
  ]) {
    const matches = await call("list", { filter: { ...initial, search } });
    a.equal(matches.count, expected);
  }
  await a.rejects(other("save", lead), /Read-only/);
  await a.rejects(
    call("save", { ...lead, data: { ...lead.data, email: "" } }),
    /Duplicate/,
  );
  await a.rejects(
    call("save", {
      ...lead,
      data: { ...lead.data, phone: "", email: "asha@example.org" },
    }),
    /Duplicate/,
  );
  await a.rejects(crm(db, uid, foreign, { kind: "list" }), /denied/);
  await q(
    sql`UPDATE "Membership" SET role='AGENT' WHERE org=${org} AND uid=${viewer} RETURNING uid`,
  );
  a.equal((await other("export")).rows.length, 0);
  await a.rejects(other("profile", { id }), /unavailable/);
  await a.rejects(
    other("bulk", { items: [await ref()], operation: "assign", value: viewer }),
    /denied/,
  );
  const stale = await ref();
  await call("note", { ...stale, text: "Site visit" });
  await a.rejects(call("note", { ...stale, text: "Stale" }), /changed/);
  for (const amount of [6000000, 1000000])
    await call("deal", {
      ...(await ref()),
      deal: {
        name: "Flat " + amount,
        stage: "won",
        amount,
        probability: 80,
        closing: "",
        reason: "",
        owner: uid,
      },
    });
  const snapshot = (await board(q, uid, org)).crm;
  a.equal(snapshot.cohorts[0].won, 7000000);
  a.equal(snapshot.cohorts[0].wins, 1);
  a.match(
    (await call("ask", { question: "Show deals above ₹50 lakh" })).answer,
    /6000000/,
  );
  a.match(
    (await call("ask", { question: "Show customers interested in Faridabad" }))
      .answer,
    /Asha/,
  );
  a.equal((await call("list", { pipeline: true })).deals.length, 2);
  a.equal((await other("list", { pipeline: true })).deals.length, 0);
  const today = (await board(q, uid, org)).today;
  const task = {
    title: "Visit",
    description: "Confirm",
    due: today,
    time: "00:00",
    state: "Open",
    assignee: uid,
    reminder: 60,
  };
  await call("follow", { ...(await ref()), task });
  const f = (await open()).follow[0];
  const check = async () =>
    (await board(q, uid, org)).notes.filter(
      (n) => n.key.includes(f.task) && !n.key.startsWith("assigned:"),
    );
  a.equal((await check()).length, 1);
  a.equal((await check()).length, 1);
  await mutate(db, uid, org, {
    kind: "update",
    id: f.task,
    version: 0,
    task: {
      title: "Visit",
      due: today,
      priority: "Normal",
      description: "Confirm",
      assignee: uid,
      done: true,
    },
  });
  a.equal((await check()).length, 0);
  a.ok((await open()).follow[0].done);
  const dupe = await call("save", {
    ...lead,
    confirmDuplicate: true,
    note: "Duplicate history",
  });
  await call("merge", {
    ...(await ref()),
    secondary: { id: dupe.id, version: 0 },
    confirm: true,
  });
  a.equal((await open()).notes.length, 2);
  a.equal((await call("list")).count, 1);
  await call("settings", { version: 0, weights: [100, 0, 0, 0, 0, 0] });
  a.equal((await open()).score, 100);
  const rows = [
    { name: "Valid" },
    { name: "Bad", email: "invalid" },
    { name: "Duplicate", phone: "9876543210" },
  ];
  a.equal((await call("preview", { rows })).accepted, 1);
  a.equal((await call("import", { rows })).errors.length, 2);
  a.equal((await call("list", { size: 1, page: 1 })).rows.length, 1);
  a.deepEqual(parseCSV(encodeCSV([["=1", "a,b", 'a"b']])), [
    ["'=1", "a,b", 'a"b'],
  ]);
  await call("bulk", {
    items: [await ref()],
    operation: "assign",
    value: viewer,
  });
  a.equal((await other("export")).count, 1);
  await call("bulk", { items: [await ref()], operation: "archive" });
  a.equal((await other("export")).count, 0);
  await call("bulk", { items: [await ref()], operation: "restore" });
  const cfg = await call("list");
  const stage = { id: require("node:crypto").randomUUID(), name: "Site visit" };
  await call("settings", {
    version: cfg.config.version,
    fields: ["Preferred property location"],
    stages: [stage, ...cfg.stages],
  });
  a.equal((await call("list")).stages[0].name, stage.name);
  const current = await open();
  await call("save", { ...current, stage: stage.id });
  const v = (await call("list")).config.version;
  await a.rejects(
    call("settings", { version: v, stages: cfg.stages, confirm: true }),
    /linked/,
  );
  await call("view", { name: "My view", filter: initial });
  a.equal((await call("list")).views.length, 1);
  a.equal((await other("list")).views.length, 0);
  await a.rejects(
    call("bulk", {
      operation: "tag",
      value: "atomic",
      items: [await ref(), stale],
    }),
    /changed/,
  );
  a.ok(!(await open()).data.tags.includes("atomic"));
  await call("bulk", { operation: "round", items: (await call("list")).rows });
  a.equal(new Set((await call("list")).rows.map((r) => r.owner)).size, 2);
  console.log("CRM regression passed");
};
