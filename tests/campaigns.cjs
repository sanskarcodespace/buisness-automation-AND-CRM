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
    console.log(
      "Campaign permissions, suppression, deduplication, retry and archive passed",
    );
  } finally {
    if (env === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = env;
  }
};
