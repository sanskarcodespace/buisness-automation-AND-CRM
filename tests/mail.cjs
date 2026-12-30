const assert = require("node:assert/strict");
const { mail, visitorFile } = require("../.test-build/mail");
const { sql } = require("../.test-build/db");
module.exports = async (
  db,
  org,
  uid,
  viewer,
  foreign,
  bot,
  chat,
  token,
  id,
) => {
  await db.query(
    sql`UPDATE "Membership" SET role='VIEWER' WHERE org=${org} AND uid=${viewer} RETURNING uid`,
  );
  const run = (kind, props = {}, user = uid) =>
    mail(db, user, org, { id, ...props, kind });
  const fetch = async () => (await run("list")).selected;
  const t = await fetch();
  const { messageTime } = require("../.test-build/mail-model");
  assert.equal(t.modified, t.messages.at(-1).at);
  assert.match(messageTime("2026-12-30T10:11:00.000Z", "Asia/Kolkata"), /3:41/);
  assert.match(messageTime("2026-12-30T10:11:00.000Z", "UTC"), /10:11/);

  assert.equal(t.state, "Waiting");
  assert.equal(t.customer.name, "Widget visitor");
  assert.ok(t.unread > 0);
  await assert.rejects(mail(db, uid, foreign, { kind: "list" }), /denied/);
  await assert.rejects(run("reply", { text: "forbidden" }, viewer), /denied/);
  await run("seen", { inbound: t.inbound });
  assert.equal((await fetch()).unread, 0);
  assert.ok((await run("list", {}, viewer)).selected.unread > 0);
  await run("assign", { assignee: uid });
  await run("priority", { value: "Urgent" });
  await run("labels", { value: ["Site visit"] });
  await run("status", { value: "Resolved" });
  assert.equal(
    (
      await run("list", {
        owner: uid,
        priority: "Urgent",
        label: "visit",
        status: "Resolved",
        search: "widget",
      })
    ).total,
    1,
  );
  await run("note", { text: "Private staff note" });
  await run("snippet", { title: "Intro", text: "Welcome!" });
  assert.equal((await run("list")).snippets.length, 1);
  assert.equal((await run("list", {}, viewer)).snippets.length, 0);
  await run("take");
  const visitor = await chat({ text: "New request" }, token);
  assert.ok(!JSON.stringify(visitor).includes("Private staff note"));
  assert.equal((await fetch()).notes[0].text, "Private staff note");
  assert.equal((await fetch()).unread, 1);
  const file = {
    name: "info.txt",
    content: Buffer.from("Hello").toString("base64"),
  };
  await run("reply", { file, text: "Brochure" });
  const poll = await chat({ poll: true }, token);
  const key = poll.messages.at(-1).file.id;
  assert.deepEqual(await visitorFile(db, { bot, token, file: key }), file);
  await assert.rejects(
    visitorFile(db, { bot, token: "0".repeat(64), file: key }),
    /unavailable/,
  );
  await assert.rejects(run("reply", { file: { ...file, name: "bad.pdf" } }));
  await chat({ attachment: file }, token);
  const incoming = (await fetch()).messages.at(-1).file.id;
  assert.deepEqual(await run("file", { file: incoming }), file);
  await db.query(
    sql`UPDATE "Membership" SET role='AGENT' WHERE org=${org} AND uid=${viewer} RETURNING uid`,
  );
  try {
    assert.equal((await run("list", {}, viewer)).selected, null);
    await assert.rejects(
      run("file", { file: incoming }, viewer),
      /unavailable/,
    );
    await assert.rejects(run("take", {}, viewer), /unavailable/);
  } finally {
    await db.query(
      sql`UPDATE "Membership" SET role='AGENT' WHERE org=${org} AND uid=${viewer} RETURNING uid`,
    );
  }
  await run("resume");
  assert.equal((await chat({ poll: true }, token)).state, "Bot");
  console.log(
    "Inbox access, read markers, CRM, private notes, attachments and handoff passed",
  );
};
