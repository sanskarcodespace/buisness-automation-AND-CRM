const a = require("node:assert/strict"),
  { randomBytes } = require("node:crypto");
const { settings } = require("../.test-build/n8n");
const { workflows, receive, tick } = require("../.test-build/flows");
const { node } = require("../.test-build/flow-model");
const { template, routes, host, path } = require("../.test-build/n8n-model");
const { sql } = require("../.test-build/db");
module.exports = async (db, uid, org, viewer, other) => {
  const { failure } = require("../.test-build/n8n-health");
  a.match(failure({ cause: { code: "ENOTFOUND" } }), /DNS/);
  a.match(failure({ cause: { code: "CERT_HAS_EXPIRED" } }), /TLS/);
  a.match(failure({ cause: { code: "ECONNREFUSED" } }), /refused/);
  a.match(failure({ name: "TimeoutError" }), /timeout/);
  const q = db.query,
    manage = (kind, data = {}) => settings(q, uid, org, { kind, ...data });
  const original = global.fetch,
    env = { ...process.env },
    calls = [];
  const incoming = randomBytes(32).toString("hex"),
    out = randomBytes(32).toString("hex");
  let status = 200;
  global.fetch = async (url, init) => {
    a.equal(url, host + "/webhook/" + path(org, "lead"));
    a.ok(init.headers["X-Relay-Key"] === out);
    a.equal(init.redirect, "error");
    calls.push(JSON.parse(init.body));
    return new Response(null, { status });
  };
  try {
    for (const route of routes) {
      const t = template(org, route);
      a.equal(t.active, false);
      a.equal(t.nodes[0].parameters.authentication, "headerAuth");
      a.equal(t.nodes[0].parameters.path, path(org, route));
      a.equal(t.nodes.length, 3);
    }
    await a.rejects(settings(q, viewer, org, { kind: "read" }), /denied/);
    await a.rejects(settings(q, uid, other, { kind: "live" }), /denied/);
    const local = await manage("local");
    a.equal(local.live, false);
    a.equal(calls.length, 0);
    delete process.env.RELAY_N8N_SIGNING_KEY;
    Object.assign(process.env, {
      RELAY_N8N_ORG: org,
      RELAY_N8N_INBOUND: incoming,
      RELAY_N8N_OUTBOUND: out,
      RELAY_N8N_KEY: randomBytes(32).toString("base64"),
    });
    const result = await manage("provision");
    const stored = JSON.stringify([
      result,
      await q(sql`SELECT * FROM "N8nConnection"`),
    ]);
    a.ok(!stored.includes(out) && !stored.includes(incoming));
    const call = (change) => workflows(db, uid, org, change);
    const save = (step) =>
      call({
        kind: "save",
        state: "Active",
        name: "Connector",
        graph: {
          trigger: "Webhook",
          nodes: [
            node.parse({
              id: "start",
              type: "Trigger",
              x: 0,
              y: 0,
              next: "end",
            }),
            node.parse({ ...step, id: "end", x: 100, y: 0 }),
          ],
        },
      });
    const send = await save({
      type: "n8n",
      route: "lead",
      map: { name: "customer" },
    });
    const { key } = await call({ ...send, kind: "rotate" });
    const run = async () =>
      (await call({ kind: "runs" })).runs.find((v) => v.flow === send.id);
    await receive(q, key, "local", { name: "Example" });
    await tick(db);
    a.match((await run()).logs.at(-1), /Simulation/);
    a.equal(calls.length, 0);
    await manage("test", { route: "lead" });
    a.equal(calls[0].test, true);
    await a.rejects(manage("target", { target: send.id }));
    const inbound = await save({ type: "Notify", value: "Synthetic event" });
    await manage("target", { target: inbound.id });
    const fire = () =>
      receive(q, incoming, "same", { message: "Test only" }, false, true);
    await a.rejects(fire());
    await manage("live");
    await a.rejects(receive(q, out, "bad", {}, false, true));
    a.equal((await fire()).queued, true);
    a.equal((await fire()).queued, false);
    status = 503;
    await receive(q, key, "live", {
      name: "Example",
      email: "exclude@example.invalid",
    });
    await tick(db);
    const failed = await run();
    a.equal(failed.state, "Failed");
    a.deepEqual(calls[1].fields, { customer: "Example" });
    status = 200;
    await call({ kind: "retry", id: failed.id });
    await tick(db);
    a.equal((await run()).state, "Completed");
    a.equal(calls[1].id, calls[2].id);
    await manage("disconnect");
    await a.rejects(fire());
    const { publicKey, privateKey } =
      require("node:crypto").generateKeyPairSync("rsa", {
        modulusLength: 2048,
      });
    process.env.RELAY_N8N_SIGNING_KEY = privateKey
      .export({ type: "pkcs8", format: "der" })
      .toString("base64");
    const signed = await manage("provision");
    a.ok(signed.signed && !signed.live && !signed.target);
    a.ok(!JSON.stringify(signed).includes(process.env.RELAY_N8N_SIGNING_KEY));
    await a.rejects(manage("target", { target: null }), /disabled/);
    await manage("live");
    await a.rejects(fire());
    await manage("simulate");
    const { jwtVerify } = await import("jose");
    const seen = new Set();
    global.fetch = async (url, init) => {
      a.equal(init.body, "{}");
      if (!init.headers.Authorization)
        return new Response(null, { status: 401 });
      const aud = url.split("/").pop();
      const { payload } = await jwtVerify(
        init.headers.Authorization.slice(7),
        publicKey,
        { issuer: "relay", audience: aud, algorithms: ["RS256"] },
      );
      a.equal(payload.id, init.headers["Idempotency-Key"]);
      a.equal(payload.jti, payload.id);
      a.equal(payload.exp - payload.iat, 60);
      a.equal(payload.test, true);
      a.equal(path(org, payload.route), aud);
      const duplicate = seen.has(payload.id);
      seen.add(payload.id);
      return Response.json(
        duplicate
          ? { execution: "2", duplicate: true }
          : { execution: "1", accepted: true, id: payload.id },
      );
    };
    for (const route of routes) {
      a.equal(
        template(org, route, true).nodes[0].parameters.authentication,
        "jwtAuth",
      );
      const result = (await manage("test", { route })).checks[0].result;
      a.match(
        result,
        /Unsigned rejected .*signed retry.*accepted.*skipped duplicate/,
      );
    }
    a.equal(seen.size, 3);
    global.fetch = async () => new Response(null, { status: 200 });
    a.match((await manage("test")).checks[0].result, /Failed.*Unsigned/);
    await manage("disconnect");
    console.log(
      "n8n simulation, mapping, templates, isolation, secret redaction, inbound deduplication and mocked delivery retry passed",
    );
  } finally {
    global.fetch = original;
    for (const k of Object.keys(process.env).filter((k) =>
      k.startsWith("RELAY_N8N_"),
    ))
      delete process.env[k];
    Object.assign(process.env, env);
  }
};
