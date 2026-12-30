const a = require("node:assert/strict");
const { workflows, tick, receive } = require("../.test-build/flows");
const { make, node, check, templates } = require("../.test-build/flow-model");
const { sql } = require("../.test-build/db");
const { crm } = require("../.test-build/crm");
const { blank } = require("../.test-build/crm-model");
module.exports = async (db, uid, org, viewer, other) => {
  const q = db.query,
    call = (change) => workflows(db, uid, org, change);
  await a.rejects(workflows(db, viewer, org, { kind: "list" }), /denied/);
  await a.rejects(workflows(db, uid, other, { kind: "list" }), /denied/);
  for (const name of Object.keys(templates).slice(1)) check(make(name));
  const g = make("Real estate lead qualification");
  const test = (payload) => call({ kind: "test", graph: g, payload });
  a.match((await test({ score: 90 })).logs[1], /Yes/);
  a.match((await test({ score: 20 })).logs[1], /No/);
  const bad = structuredClone(g);
  bad.nodes[1].next = "start";
  a.throws(() => check(bad));
  const save = (graph) =>
    call({ kind: "save", name: "Checks", state: "Active", graph });
  // The second tab keeps its own last-seen library revision.
  let known;
  async function sync() {
    const result = await call({ kind: "sync", known });
    if (result.flows)
      known = result.flows
        .map((f) => f.id + ":" + f.version)
        .sort()
        .join(",");
    return result;
  }
  await sync();
  a.equal((await sync()).flows, undefined);
  const draft = { kind: "save", name: "Cross-tab", graph: g };
  const made = await call(draft);
  const state = async () =>
    (await sync()).flows.find((f) => f.id === made.id)?.state;
  a.equal(await state(), "Draft");
  const activated = await call({ ...draft, ...made, state: "Active" });
  a.equal(await state(), "Active");
  const paused = await call({ kind: "pause", ...activated });
  a.equal(await state(), "Paused");
  await call({ kind: "delete", ...paused });
  a.equal(await state(), undefined);
  await a.rejects(
    workflows(db, viewer, org, { kind: "sync", known }),
    /denied/,
  );
  const flow = await save(g);
  await sync();
  const run = async (id) =>
    (await call({ kind: "runs" })).runs.find((r) => r.flow === id);
  const contact = await crm(db, uid, org, {
    kind: "save",
    data: { ...blank, name: "Workflow test" },
    stage: "new",
    status: "Open",
    factors: [100, 100, 100, 100, 100, 100],
    owner: null,
  });
  await tick(db);
  const updates = await sync();
  a.equal(updates.flows, undefined);
  a.equal(updates.runs.find((r) => r.flow === flow.id).state, "Completed");
  const first = await run(flow.id);
  a.equal(first.state, "Completed", JSON.stringify(first));
  a.equal(
    (await q(sql`SELECT owner FROM "Contact" WHERE id=${contact.id}`))[0].owner,
    uid,
  );
  await call({ kind: "pause", ...flow });
  const h = make("Lead follow-up");
  h.trigger = "Webhook";
  h.nodes[1] = node.parse({
    ...h.nodes[1],
    type: "Create contact",
    value: "{name}",
  });
  h.nodes[2].next = "last";
  h.nodes.push(
    node.parse({
      id: "last",
      type: "HTTP GET",
      value: "https://localhost/",
      x: 900,
      y: 10,
    }),
  );
  const hook = await save(h);
  const { key } = await call({ kind: "rotate", ...hook });
  await a.rejects(receive(q, "a".repeat(64), "event", {}));
  const fire = () => receive(q, key, "event", { name: "Webhook customer" });
  a.equal((await fire()).queued, true);
  a.equal((await fire()).queued, false);
  await tick(db);
  const failed = await run(hook.id);
  a.equal(failed.state, "Failed");
  a.match(failed.logs.at(-1), /allowlist/);
  await call({ kind: "retry", id: failed.id });
  await tick(db, { request: async () => {} });
  a.equal((await run(hook.id)).state, "Completed");
  a.equal(
    (
      await q(
        sql`SELECT id FROM "Task" WHERE org=${org} AND title='Follow up with Webhook customer'`,
      )
    ).length,
    1,
  );
  const { notifications } = require("../.test-build/board");
  await a.rejects(notifications(q, uid, other), /denied/);
  const probe = make("Lead follow-up");
  probe.trigger = "Webhook";
  probe.nodes = [
    { ...probe.nodes[0], next: "qa-fail-once" },
    node.parse({
      id: "qa-fail-once",
      type: "Notify",
      value: "QA notification",
      x: 240,
      y: 80,
    }),
  ];
  const qa = await save(probe);
  const issued = await call({ kind: "rotate", ...qa });
  await receive(q, issued.key, "qa", {});
  await call({ kind: "revoke", id: qa.id, version: issued.version });
  await a.rejects(receive(q, issued.key, "second", {}));
  const env = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = "development";
    await tick(db);
    const failure = await run(qa.id);
    a.equal(failure.state, "Failed");
    await call({ kind: "retry", id: failure.id });
    await tick(db);
    a.equal((await run(qa.id)).state, "Completed");
    const matches = async (user) =>
      (await notifications(q, user, org)).filter(
        (n) => n.body === "QA notification" && !n.seen,
      );
    a.equal((await matches(uid)).length, 1);
    a.equal((await matches(viewer)).length, 0);
  } finally {
    if (env === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = env;
  }
  const schedule = make("Lead follow-up");
  schedule.trigger = "Scheduled";
  schedule.at = new Date().toISOString();
  const scheduled = await save(schedule);
  await tick(db);
  a.equal((await run(scheduled.id)).state, "Queued");
  await q(
    sql`UPDATE "FlowRun" SET due=now() WHERE flow=${scheduled.id} RETURNING id`,
  );
  await tick(db);
  a.equal((await run(scheduled.id)).state, "Completed");
  a.equal(
    (await call({ kind: "runs" })).runs.filter((r) => r.flow === scheduled.id)
      .length,
    1,
  );
  console.log(
    "Workflow permissions, branching, CRM events, webhook deduplication, GET blocking, retry, schedule and delay passed",
  );
};
