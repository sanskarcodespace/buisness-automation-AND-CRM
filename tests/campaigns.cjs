const assert = require("node:assert/strict");
const { campaigns, campaignTick } = require("../.test-build/campaigns");
const { fresh, segment } = require("../.test-build/campaign-model");
module.exports = async (db, uid, org, viewer, foreign) => {
  const call = (kind, extra = {}) =>
    campaigns(db, uid, { org, kind, ...extra });
  await assert.rejects(campaigns(db, viewer, { org, kind: "read" }), /denied/);
  await assert.rejects(call("read", { org: foreign }), /denied/);
  const env = process.env.NODE_ENV;
  process.env.NODE_ENV = "development";
  try {
    const config = {
      ...fresh,
      name: "Demo",
      qa: true,
      fast: true,
      fail: true,
      blocks: [{ type: "Text", text: "Hello {{name}}", url: "" }],
    };
    const { samples } = await call("read");
    assert.equal(segment([...samples, ...samples], config).length, 16);
    let {
      items: [item],
    } = await call("launch", { config });
    const update = (kind) => call(kind, { id: item.id, version: item.version });
    await call("mute", { id: samples[0].id });
    await campaignTick(db);
    let s = await call("read");
    assert.equal(s.items[0].state, "Paused", s.items[0].issue);
    assert.equal(s.receipts.length, 15);
    await assert.rejects(update("pause"));
    item = s.items[0];
    await update("retry");
    await campaignTick(db);
    await campaignTick(db);
    s = await call("read");
    assert.equal(s.items[0].state, "Completed", s.items[0].issue);
    assert.equal(s.receipts.length, 15);
    assert(
      s.receipts.every(
        (r) => !r.result.failed && r.result.body.startsWith("Hello "),
      ),
    );
    item = s.items[0];
    await update("archive");
    item = (await call("read")).items[0];
    await update("delete");
    assert.equal((await call("read")).receipts.length, 0);
    const empty = await call("read");
    assert.deepEqual(await call("read", { known: empty.revision }), {
      unchanged: true,
    });
    await assert.rejects(
      campaigns(db, viewer, { org, kind: "workflowTest" }),
      /denied/,
    );
    await call("workflowTest");
    const created = await call("read", { known: empty.revision });
    assert.equal(created.items[0].state, "Running");
    await campaignTick(db);
    const done = await call("read", { known: created.revision });
    assert.equal(done.items[0].state, "Completed");
    assert.equal(done.receipts.length, 10);
    assert.equal(done.proofs[0].state, "Queued");
    await require("../.test-build/flows").tick(db);
    const finished = await call("read", { known: done.revision });
    assert.equal(finished.proofs[0].state, "Completed");
    assert.match(
      finished.proofs[0].logs.join(" "),
      /campaign.completed · 10 synthetic sends/,
    );
    const { recoverCampaignTests } = require("../.test-build/campaigns");
    const { sql } = require("../.test-build/db");
    const flow = finished.proofs[0].id;
    await db.query(
      sql`DELETE FROM "FlowRun" WHERE flow=${flow} AND org=${org} RETURNING id`,
    );
    await recoverCampaignTests(db);
    await recoverCampaignTests(db);
    const repaired = await call("read");
    assert.equal(repaired.proofs.length, 1);
    assert.equal(repaired.proofs[0].state, "Queued");
    assert.equal(repaired.receipts.length, 10);
    process.env.NODE_ENV = "production";
    await assert.rejects(call("workflowTest"), /Development only/);
    console.log(
      "Campaign cross-tab revisions and isolated workflow execution passed",
    );
    console.log(
      "Campaign permissions, suppression, deduplication, retry and archive passed",
    );
  } finally {
    if (env === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = env;
  }
};
