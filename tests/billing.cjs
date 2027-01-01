const a = require("node:assert/strict");
const { billingLab, validateInvoice } = require("../.test-build/billing-lab");
const { scenarios, level, invoiceData } = require("../.test-build/plans");
const { simulation } = require("../.test-build/payments");
const { pdf } = require("../.test-build/report-export");
async function run() {
  process.env.NODE_ENV = "development";
  delete process.env.DATABASE_URL;
  a.deepEqual(
    [79, 80, 89, 90, 99, 100, 101].map((n) => level(n, 100)),
    [0, 80, 80, 90, 90, 100, 100],
  );
  const order = {
    id: "test",
    org: "qa",
    amount: 99900,
    currency: "INR",
    operation: "charge",
  };
  const [{ raw, signature }] = simulation.settle(order, "Test success");
  a.throws(() => simulation.verify(raw + " ", signature, order));
  a.throws(() => simulation.verify(raw, signature, { ...order, org: "other" }));
  a.throws(() => simulation.verify(raw, signature, { ...order, amount: 0 }));
  for (const scenario of scenarios) {
    const r = await billingLab(scenario);
    a.ok(r.result);
    if (scenario === "Invoice PDF") {
      a.match(r.result, /Native PDF verified/);
      a.ok(r.result.includes(r.invoice.id));
      const preview = new Uint8Array(Buffer.from(r.preview, "base64"));
      await validateInvoice(preview, r.invoice.id);
      await a.rejects(validateInvoice(preview.slice(0, -20), r.invoice.id));
      await a.rejects(validateInvoice(preview, "wrong-number"));
      const { amount, inr } = require("../.test-build/plans");
      a.equal(inr(amount("Starter", "Annual")), "₹9,590.40");
      a.equal(inr(amount("Starter", "Annual") / 12), "₹799.20");
      for (const change of [{tier:"Free"}, {total:117881}, {tax:17981}, {created:"2026-12-31T18:29:59Z"}]) {
        const altered = await pdf(invoiceData({...r.invoice,...change}, "Asia/Kolkata"));
        await a.rejects(validateInvoice(altered, r.invoice.id));
      }
      const bytes = await pdf(
        invoiceData(r.invoice, "Asia/Kolkata"),
        "Simulation invoice",
      );
      a.equal(Buffer.from(bytes).subarray(0, 5).toString(), "%PDF-");
    }
    console.log("PASS", scenario);
  }
  await counters();
  process.env.NODE_ENV = "production";
  await a.rejects(billingLab("Refund"));
}
run().catch((e) => {
  console.error(e.message, e.stack?.split("\n").slice(1, 6));
  process.exitCode = 1;
});

async function counters() {
  const { embedded, sql } = require("../.test-build/db");
  const { billing } = require("../.test-build/billing");
  const { meter, feature } = require("../.test-build/entitlements");
  const { billingAnswer, amount } = require("../.test-build/plans");
  const id = () => crypto.randomUUID(),
    org = id(),
    uid = id(),
    bot = id(),
    thread = id();
  const db = await embedded(true),
    q = db.query;
  const request = (kind = "read", extra = {}) =>
    billing(db, uid, { org, kind, confirm: true, id: id(), ...extra });
  try {
    await q(
      sql`INSERT INTO "Organisation"(id,name,slug) VALUES(${org},'Usage',${org}) RETURNING id`,
    );
    await q(
      sql`INSERT INTO "User"(id,email,verified) VALUES(${uid},${uid + "@relay.test"},now()) RETURNING id`,
    );
    await q(
      sql`INSERT INTO "Membership"(org,uid,role) VALUES(${org},${uid},'OWNER') RETURNING uid`,
    );
    await q(
      sql`INSERT INTO "Contact"(org,id,data,photo,email,phone) VALUES(${org},${id()},'{}','','','') RETURNING id`,
    );
    await q(
      sql`INSERT INTO "Campaign"(org,id,actor,config,state) VALUES(${org},${id()},${uid},'{}','Draft') RETURNING id`,
    );
    await q(
      sql`INSERT INTO "Chatbot"(org,id,draft) VALUES(${org},${bot},'{}') RETURNING id`,
    );
    await q(
      sql`INSERT INTO "BotThread"(org,id,bot,secret,messages,node,state) VALUES(${org},${thread},${bot},'local','[{"role":"Bot"},{"role":"Visitor"}]','start','Bot') RETURNING id`,
    );
    await q(
      sql`UPDATE "BotThread" SET messages=messages||'[{"role":"Bot"},{"role":"Agent"}]'::jsonb WHERE id=${thread} RETURNING id`,
    );
    await q(
      sql`INSERT INTO "KnowledgeSource"(org,id,title,kind,url,body,state,error) VALUES(${org},${id()},'FAQ','Text','','₹','Ready','') RETURNING id`,
    );
    await meter(q, org, "runs");
    await meter(q, org, "api");
    const start = await request();
    a.deepEqual(start.usage, {
      members: 1,
      contacts: 1,
      bots: 1,
      conversations: 1,
      messages: 2,
      storage: 3,
      campaigns: 1,
      api: 1,
      runs: 1,
    });
    a.match(billingAnswer("current plan", start, "UTC"), /Enterprise/);
    a.match(billingAnswer("कितने संदेश बाकी हैं", start, "UTC"), /99998 बाकी/);
    a.match(
      billingAnswer("kitne messages bache hai", start, "UTC"),
      /99998 baaki/,
    );
    a.equal(amount("Starter", "Annual"), 959040);
    await q(
      sql`UPDATE "Subscription" SET bucket='2000-01' WHERE org=${org} RETURNING org`,
    );
    const free = await request("switch", {
      tier: "Free",
      cycle: "Monthly",
      version: start.version,
    });
    a.equal(free.usage.messages, 0);
    a.equal(free.usage.contacts, 1);
    await a.rejects(
      request("method", { method: "Test success", version: start.version }),
      /another tab/,
    );
    await a.rejects(meter(q, org, "api"), (e) => e.status === 402);
    await a.rejects(feature(q, org, "campaigns"), (e) => e.status === 402);
    await q(
      sql`UPDATE "Contact" SET archived=true WHERE org=${org} RETURNING id`,
    );
    await q(sql`DELETE FROM "KnowledgeSource" WHERE org=${org} RETURNING id`);
    await q(
      sql`UPDATE "Campaign" SET state='Archived' WHERE org=${org} RETURNING id`,
    );
    const end = await request();
    a.equal(end.usage.contacts + end.usage.storage + end.usage.campaigns, 0);
    console.log(
      "PASS actual counters, rollover, stale version, entitlements and multilingual usage",
    );
  } finally {
    await db.close();
  }
}
