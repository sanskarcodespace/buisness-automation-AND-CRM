const assert = require("node:assert/strict");
const { studio } = require("../.test-build/studio"),
  { live } = require("../.test-build/chat"),
  { fresh } = require("../.test-build/bot-model"),
  { crm } = require("../.test-build/crm");
module.exports = async (db, uid, org, viewer, foreign) => {
  const call = (kind, data = {}) => studio(db, uid, org, { kind, ...data });
  await assert.rejects(
    studio(db, viewer, org, { kind: "save", config: fresh }),
    /denied/,
  );
  await assert.rejects(studio(db, uid, foreign, { kind: "list" }), /denied/);
  const failedSite = await call("source", {
    type: "Website",
    title: "Private page",
    body: "",
    url: "http://localhost/",
  });
  await assert.rejects(
    studio(db, viewer, org, { kind: "retry", id: failedSite.id }),
    /denied/,
  );
  await call("retry", failedSite);
  const retried = (await call("list")).sources.filter(
    (s) => s.id === failedSite.id,
  );
  assert.equal(retried.length, 1);
  assert.match(retried[0].error, /public HTTPS/);
  await call("remove", failedSite);
  const { id: pdf } = await call("source", {
    type: "PDF",
    title: "Document",
    body: samplePdf(),
    url: "",
  });
  assert.match((await call("read", { id: pdf })).body, /Relay PDF document/);
  const { id: hindi } = await call("source", {
    type: "Text",
    title: "Hindi",
    body: "दुकान सोमवार को खुलती है।",
    url: "",
  });
  const preview = await call("test", {
    config: { ...fresh, language: "Hindi", sources: [hindi] },
    node: "",
    state: "Bot",
    input: { text: "दुकान" },
  });
  assert.equal(preview.messages.at(-1).body, "दुकान सोमवार को खुलती है।");
  const { id: source } = await call("source", {
    type: "FAQ",
    title: "Opening hours",
    body: "Open daily from 9 to 5",
    url: "",
  });
  await call("source", {
    type: "PDF",
    title: "Bad file",
    body: "abc",
    url: "",
  });
  assert.ok((await call("list")).sources.some((r) => r.state === "Failed"));
  assert.equal(
    (await call("search", { text: "opening hours" })).results.length,
    1,
  );
  const config = {
    ...fresh,
    sources: [source],
    flow: [
      {
        id: crypto.randomUUID(),
        parent: "",
        label: "Hours",
        body: "opening hours",
        action: "Knowledge",
      },
    ],
  };
  const { id: bot } = await call("save", { config });
  const chat = (input, token) => live(db, { bot, input, token });
  await assert.rejects(chat({}), /offline/);
  await call("publish", { config, id: bot, version: 1 });
  await call("save", {
    config: { ...config, name: "Secret draft" },
    id: bot,
    version: 2,
  });
  await assert.rejects(
    call("save", { config, id: bot, version: 2 }),
    /changed/,
  );
  const { workflows, tick } = require("../.test-build/flows");
  const { make } = require("../.test-build/flow-model");
  const support = await workflows(db, uid, org, {kind:"save", name:"Escalate", state:"Active", graph:make("Customer support escalation")});
  const { token, messages, skin } = await chat({ choice: config.flow[0].id });
  assert.equal(skin.name, config.name);
  assert.equal(messages.at(-1).cite, "Opening hours");
  assert.equal(
    (await chat({ text: "refund policy" }, token)).messages.at(-1).body,
    config.fallback,
  );
  await tick(db);
  const {runs} = await workflows(db, uid, org, {kind:"runs"});
  assert.ok(runs.some(r => r.flow===support.id && r.state==="Completed" && r.logs.at(-1).startsWith("Simulate message")));
  await workflows(db,uid,org,{...support,kind:"pause"});
  await assert.rejects(chat({ poll: true }, "0".repeat(64)), /expired/);
  const lead = { name: "Widget visitor", email: "widget@example.org" };
  await chat({ lead }, token);
  await chat({ lead });
  const list = await crm(db, uid, org, { kind: "list" });
  assert.equal(list.rows.filter((r) => r.data.email === lead.email).length, 1);
  await chat({ choice: "Handoff" }, token);
  const { threads } = await call("threads", { id: bot });
  assert.equal(threads[0].state, "Waiting");
  await require("./mail.cjs")(
    db,
    org,
    uid,
    viewer,
    foreign,
    bot,
    chat,
    token,
    threads[0].id,
  );
  await call("reply", { id: threads[0].id, text: "Hello from the team" });
  assert.equal(
    (await chat({ poll: true }, token)).messages.at(-1).role,
    "Team",
  );
  await call("remove", { id: source });
  assert.equal(
    (await chat({ text: "opening hours" })).messages.at(-1).body,
    config.fallback,
  );
  await call("delete", { id: bot, version: 3 });
  await assert.rejects(chat({}), /offline/);
  console.log(
    "Studio, cited answers, drafts, access control, CRM and handoff passed",
  );
};

// A one-page text PDF generated in memory, with byte offsets for the xref table.
function samplePdf() {
  const line = "BT /F1 12 Tf 20 50 Td (Relay PDF document) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    "<< /Length " + line.length + " >>\nstream\n" + line + "\nendstream",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n",
    xref = "xref\n0 6\n0000000000 65535 f \n";
  objects.forEach((v, i) => {
    xref += String(pdf.length).padStart(10, "0") + " 00000 n \n";
    pdf += i + 1 + " 0 obj\n" + v + "\nendobj\n";
  });
  return Buffer.from(
    pdf +
      xref +
      "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" +
      pdf.length +
      "\n%%EOF",
  ).toString("base64");
}
