// Real Next.js production handler over an in-process HTTP connection. No port binding.
process.env.NODE_ENV = "production";
process.env.APP_ORIGIN = "https://relay.example";
for (const key of [
  "RELAY_AI_LIVE",
  "DATABASE_URL",
  "AUTH_GOOGLE_ID",
  "AUTH_GOOGLE_SECRET",
  "AUTH_SECRET",
  "RESEND_API_KEY",
  "MAIL_FROM",
])
  process.env[key] = "";
const next = require("next"),
  http = require("node:http"),
  { duplexPair } = require("node:stream"),
  a = require("node:assert/strict");
const app = next({ dev: false, hostname: "relay.example", port: 443 });
const handler = app.getRequestHandler();
const server = http.createServer(handler);
let cookie = "";
function get(path, body, origin = "https://relay.example", revision) {
  return new Promise((resolve, reject) => {
    const [client, host] = duplexPair();
    for (const stream of [client, host])
      Object.assign(stream, {
        setTimeout() {
          return this;
        },
        setNoDelay() {
          return this;
        },
        setKeepAlive() {
          return this;
        },
        ref() {},
        unref() {},
        remoteAddress: "127.0.0.1",
        encrypted: true,
      });
    server.emit("connection", host);
    const req = http.request(
      {
        hostname: "relay.example",
        path,
        method: body ? "POST" : "GET",
        headers: {
          origin,
          cookie,
          ...(revision ? {"x-relay-revision":revision} : {}),
          "Content-Type": "application/json",
          connection: "close",
        },
        createConnection: () => client,
      },
      (res) => {
        let text = "";
        res.on("data", (c) => (text += c));
        res.on("end", () =>
          resolve({ status: res.statusCode, headers: res.headers, text }),
        );
      },
    );
    req.on("error", reject);
    req.end(body && JSON.stringify(body));
  });
}
(async () => {
  await app.prepare();
  for (const [route, title] of Object.entries({
    "/": "Turn every conversation",
    "/login": "Welcome back",
    "/signup": "Create your account",
    "/forgot-password": "Forgot your password",
    "/reset-password": "Choose a new password",
    "/verify-email": "Verify your email",
  })) {
    const r = await get(route);
    a.equal(r.status, 200, route);
    a.ok(r.text.includes(title), route);
    if (route === "/")
      for (const marker of [
        'id="builder"',
        'id="knowledge"',
        'id="inbox"',
        'id="crm"',
        'id="pricing"',
        'id="roi"',
        "Ask Astra",
      ])
        a.ok(r.text.includes(marker), marker);
  }
  for (const path of ["/onboarding", "/dashboard"]) {
    const r = await get(path);
    a.equal(r.status, 307);
    a.equal(r.headers.location, "/login");
  }
  a.equal(
    (await get("/api/identity/login", {}, "https://invalid.example")).status,
    403,
  );
  a.equal((await get("/api/auth/csrf")).status, 503);
  const { signup, requestLink } = require("../.test-build/auth");
  const { defaults } = require("../.test-build/fields");
  const { embedded } = require("../.test-build/db");
  process.env.NODE_ENV = "test";
  const db = await embedded(true);
  process.env.NODE_ENV = "production";
  globalThis.relayDB = Promise.resolve(db);
  const email = "runtime@example.com",
    password = "runtime-test-phrase";
  const call = (name, data) => get("/api/identity/" + name, data);
  const v = await signup(db, email, password);
  a.equal((await call("signup", { email, password })).status, 503);
  a.equal(
    (
      await call("signup", {
        email: "qa-0123456789abcdef@relay.test",
        password,
      })
    ).status,
    503,
    "Production must never use local verification",
  );
  const verified = await call("verify", { token: v });
  a.equal(verified.status, 200, verified.text);
  const accept = (r) => {
    const raw = r.headers["set-cookie"][0];
    a.ok(
      raw.includes("HttpOnly") &&
        raw.includes("Secure") &&
        raw.includes("SameSite=lax"),
    );
    cookie = raw.split(";")[0];
  };
  accept(verified);
  a.equal((await get("/dashboard")).headers.location, "/onboarding");
  const initial = await get("/onboarding");
  a.equal(initial.status, 200);
  const wizard = initial.text.match(/<form[^>]*>[\s\S]*?<\/form>/)?.[0];
  a.ok(wizard);
  a.match(wizard, /<fieldset[^>]* disabled/);
  a.match(
    wizard,
    /<button(?=[^>]*type="button")(?=[^>]* disabled)[^>]*>Continue/,
  );
  a.doesNotMatch(wizard, /type="submit"/);
  a.equal((await call("logout", {})).status, 200);
  a.equal((await get("/onboarding")).status, 307);
  a.equal((await call("login", { email, password: "bad" })).status, 401);
  const signed = await call("login", { email, password, remember: true });
  accept(signed);
  a.ok(signed.headers["set-cookie"][0].includes("Max-Age=2592000"));
  const data = {
    ...defaults,
    fullName: "Test Person",
    business: "Sample Shop",
    industry: "Fitness",
    goals: ["Generate leads"],
    channels: ["WhatsApp"],
    workspace: "Sample HQ",
    slug: "sample-hq",
  };
  a.equal((await call("save", { data, step: 2, version: 0 })).status, 200);
  a.equal((await call("save", { data, step: 0, version: 0 })).status, 409);
  a.ok(
    (await get("/onboarding")).text.includes("What would you like to achieve"),
  );
  a.equal((await call("finish", { data, step: 5, version: 1 })).status, 200);
  a.equal((await get("/onboarding")).headers.location, "/dashboard");
  a.ok((await get("/dashboard")).text.includes("Sample Shop"));
  a.equal((await get("/dashboard?workspace=unauthorized")).status, 404);
  const { sql } = require("../.test-build/db");
  const [{ uid, org }] = await db.query(sql`SELECT uid,org FROM "Membership"`);
  const ai=()=>call("agents",{org,change:{kind:"providers"}})
  const providers=await ai()
  a.equal(providers.status,200)
  a.equal(JSON.parse(providers.text).config.primary,"Local")
  a.equal(JSON.parse(providers.text).live,false)
  a.equal((await call("agents",{org,change:{kind:"lab"}})).status,403)
  a.equal((await call("agents",{org:crypto.randomUUID(),change:{kind:"providers"}})).status,403)
  a.ok((await get("/dashboard?view=providers")).text.includes("AI Providers"))
  const sub=await call("billing",{org,kind:"read"});
  a.equal(sub.status,200);
  a.equal(JSON.parse(sub.text).status,"Trial");
  a.equal(JSON.parse(sub.text).usage.members,1);
  a.equal((await call("billing",{org,kind:"lab",scenario:"Refund"})).status,403);
  a.equal((await call("billing",{org:crypto.randomUUID(),kind:"read"})).status,403);
  a.ok((await get("/dashboard?view=billing")).text.includes("Billing"));
  console.log("PASS billing trial, production lab exclusion, membership usage and isolation");
  const settings = await call("settings", {org, kind:"read"});
  a.equal(settings.status,200);
  const account=JSON.parse(settings.text);
  a.equal(account.lab,false);
  a.equal(account.factor,false);
  a.equal(account.sessions.filter(s=>s.current).length,1);
  a.equal((await call("settings",{org,kind:"security-test",scenario:"TOTP"})).status,403);
  a.equal((await call("settings",{org,kind:"lab",confirm:true})).status,403);
  a.equal((await call("settings",{org:crypto.randomUUID(),kind:"read"})).status,403);
  a.equal((await get("/api/v1/tasks")).status,401);
  console.log("PASS production settings, API authentication and lab isolation");
  const connector = await call("n8n", { org, change: {kind:"local",route:"support"} });
  a.equal(connector.status,200);
  a.equal(JSON.parse(connector.text).live,false);
  a.match(JSON.parse(connector.text).checks[0].result,/Simulation/);
  a.equal((await call("n8n",{org:require("node:crypto").randomUUID(),change:{kind:"read"}})).status,403);
  const delivered = await call("notifications", { org });
  a.equal(delivered.status, 200);
  a.ok(JSON.parse(delivered.text).notes.some(n => n.key === "welcome"));
  a.equal((await call("notifications", { org: require("node:crypto").randomUUID() })).status, 403);
  a.ok(!(await get("/dashboard?qa=workflow-tests")).text.includes("Workflow tests · Local development"));
  const task = {
    title: "Review case",
    description: "",
    done: false,
    due: "2028-04-21",
    priority: "High",
    assignee: uid,
  };
  const session = async () => {
    const r = await call("session", {});
    a.equal(r.status,200);
    a.equal(r.headers["cache-control"],"no-store");
    return JSON.parse(r.text);
  };
  const owner = await session();
  a.equal(owner.workspace,org);
  a.ok(owner.remaining > 0);
  const write = revision => get("/api/identity/board",{org,change:{kind:"create",task}},undefined,revision);
  const setRole = role => db.query(sql`UPDATE "Membership" SET role=${role}::"Role" WHERE uid=${uid} RETURNING uid`);
  await setRole("VIEWER");
  const viewer = await session();
  a.equal((await ai()).status,403);
  a.equal((await call("billing",{org,kind:"switch",tier:"Starter",cycle:"Monthly",id:crypto.randomUUID(),version:0,confirm:true})).status,403);
  a.deepEqual(JSON.parse((await call("billing",{org,kind:"read"})).text).history,[]);
  a.notEqual(owner.revision,viewer.revision);
  a.equal((await write(owner.revision)).status,409);
  a.equal((await write(viewer.revision)).status,403);
  a.equal((await write()).status,403);
  await setRole("OWNER");
  a.equal((await write(viewer.revision)).status,409);
  a.equal((await session()).revision,owner.revision);
  await db.query(sql`UPDATE "Membership" SET active=false WHERE uid=${uid} RETURNING uid`);
  a.equal((await session()).workspace,null);
  a.equal((await write()).status,403);
  a.equal((await call("workspace",{org})).status,403);
  await db.query(sql`UPDATE "Membership" SET active=true WHERE uid=${uid} RETURNING uid`);
  console.log("PASS stale tabs in both directions, server permissions and deactivation");
  const create = await call("board", { org, change: { kind: "create", task } });
  a.equal(create.status, 200);
  a.equal(JSON.parse(create.text).tasks[0].title, task.title);
  a.equal(
    (
      await call("board", {
        org,
        change: { kind: "create", task: { ...task, due: "2028-02-31" } },
      })
    ).status,
    400,
  );
  a.equal(
    (
      await call("board", {
        org: require("node:crypto").randomUUID(),
        change: { kind: "refresh" },
      })
    ).status,
    403,
  );
  a.ok((await get("/dashboard")).text.includes(task.title));
  const { fresh } = require("../.test-build/bot-model");
  const studio = async (change) => {
    const r = await call("studio", { org, change });
    a.equal(r.status, 200, r.text);
    return JSON.parse(r.text);
  };
  const doc = await studio({
    kind: "source",
    type: "TXT",
    title: "Guide",
    body: "The showroom opens at noon.",
    url: "",
  });
  const { id: bot } = await studio({
    kind: "publish",
    config: { ...fresh, sources: [doc.id] },
  });
  a.equal((await get("/widget/" + bot)).status, 200);
  a.equal((await get("/qa/widget/" + bot)).status, 404);
  const result = await get("/api/widget", { bot, input: { text: "showroom" } });
  a.equal(result.status, 200, result.text);
  a.equal(
    JSON.parse(result.text).messages.at(-1).body,
    "The showroom opens at noon.",
  );
  a.ok(!result.text.includes("instructions"));
  console.log("PASS production studio, public widget and cited response");
  const inbox = async (change) => {
    const r = await call("inbox", { org, change });
    a.equal(r.status, 200, r.text);
    return JSON.parse(r.text);
  };
  const [thread] = (await inbox({ kind: "list" })).rows;
  a.equal(thread.unread, 1);
  await inbox({ kind: "note", id: thread.id, text: "Private annotation" });
  await inbox({ kind: "reply", id: thread.id, text: "I can help." });
  const updates = await get("/api/widget", {
    bot,
    token: JSON.parse(result.text).token,
    input: { poll: true },
  });
  a.equal(JSON.parse(updates.text).messages.at(-1).body, "I can help.");
  a.ok(!updates.text.includes("Private annotation"));
  a.equal((await get("/qa/fixtures")).status, 404);
  a.equal((await get("/qa/fixtures/Relay-hours.pdf")).status, 404);
  console.log(
    "PASS website to inbox, private notes, public reply and fixture isolation",
  );
  const { blank } = require("../.test-build/crm-model");
  const crm = (change) => call("crm", { org, change });
  const contact = await crm({
    kind: "save",
    data: { ...blank, name: "Runtime customer", phone: "9876543210" },
    owner: uid,
    stage: "new",
    status: "Open",
    factors: [80, 90, 80, 90, 90, 90],
  });
  a.equal(contact.status, 200, contact.text);
  const cid = JSON.parse(contact.text).id;
  const customer = await crm({ kind: "profile", id: cid });
  a.equal(JSON.parse(customer.text).data.name, "Runtime customer");
  a.equal(
    JSON.parse((await crm({ kind: "ask", question: "Show my hot leads" })).text)
      .answer,
    "Runtime customer",
  );
  a.equal(JSON.parse((await crm({ kind: "list" })).text).count, 1);
  a.equal(
    (
      await call("crm", {
        org: require("node:crypto").randomUUID(),
        change: { kind: "export" },
      })
    ).status,
    403,
  );
  a.equal((await get("/dashboard")).status, 200);
  console.log(
    "PASS authenticated CRM endpoints, assistant and cross-organisation denial",
  );
  const reset = await requestLink(db, email, true);
  a.equal(
    (await call("reset", { token: reset, password: "new-test-phrase" })).status,
    200,
  );
  a.equal((await get("/dashboard")).headers.location, "/login");
  a.equal((await crm({ kind: "list" })).status, 401);
  await db.close();
  console.log(
    "PASS authenticated routes: verification, cookies, login, logout, progress, onboarding, dashboard access, reset revocation",
  );
  console.log(
    "PASS Next.js handler: six public pages, homepage markers, protected redirects, origin checks, OAuth unavailable",
  );
})()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
