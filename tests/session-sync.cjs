const assert = require("node:assert/strict");
const { test } = require("node:test");
const modulePath = require.resolve("../.test-build/session-sync.js");
function tab() {
  delete require.cache[modulePath];
  return require(modulePath);
}
test(
  "sibling tabs invalidate on shared-cookie transitions without sharing session data",
  { timeout: 5000 },
  async (t) => {
    global.window = new EventTarget();
    const owner = tab(),
      observer = tab();
    let self = 0;
    t.after(owner.listen(() => self++));
    let resolve;
    t.after(observer.listen(() => resolve()));
    global.document = { querySelector: () => null };
    global.fetch = async () => Response.json({ ok: true });
    for (const action of [
      "logout",
      "login",
      "workspace",
      "logout-all",
      "verify",
      "finish",
      "reset",
    ]) {
      const next = new Promise((r) => (resolve = r));
      await owner.identityFetch("/api/identity/" + action, { method: "POST" });
      await next;
    }
    assert.equal(self, 0);
    assert.equal(
      observer.destination(null, "team-tests"),
      "/login?qa=team-tests",
    );
    assert.equal(
      observer.destination({ done: true }, "team"),
      "/dashboard?qa=team",
    );
    assert.equal(observer.destination({ done: false }, "team"), "/onboarding");
    let checks = 0;
    t.after(observer.listen(() => checks++));
    global.document.querySelector = () => ({
      dataset: { relayRevision: "old" },
    });
    global.fetch = async (path, options) => {
      assert.equal(options.headers.get("x-relay-revision"), "old");
      return Response.json({ stale: true }, { status: 409 });
    };
    await assert.rejects(
      observer.identityFetch("/api/identity/team", {}),
      /Session changed/,
    );
    assert.equal(checks, 1);
    window.dispatchEvent(
      Object.assign(new Event("storage"), { key: "relay.identity.changed" }),
    );
    assert.equal(checks, 2);
  },
);
