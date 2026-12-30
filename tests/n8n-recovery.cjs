const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const {
  supervise,
  workerStatus,
  loginDir,
} = require("../.test-build/n8n-health");
async function run() {
  const root = process.cwd(),
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "relay-supervisor-"));
  let state;
  try {
    for (const name of ["scripts", ".test-build"])
      await fs.symlink(path.join(root, name), path.join(dir, name), "dir");
    process.chdir(dir);
    // No signing material or real workspace. Only verify monitor lifecycle.
    await fs.writeFile(
      ".env.local",
      "RELAY_N8N_ORG=test\nRELAY_N8N_KEY=test\nRELAY_N8N_SIGNING_KEY=test\n",
    );
    for (const k of Object.keys(process.env))
      if (k.startsWith("RELAY_N8N_")) delete process.env[k];
    process.env.NODE_ENV = "development";
    process.env.RELAY_N8N_AUTOSTART = "1";
    await supervise();
    state = globalThis.relayVerifier;
    const waitAlive = async (previous) => {
      for (let i = 0; i < 90; i++) {
        if (
          state.child?.pid &&
          state.child.pid !== previous &&
          (await workerStatus()) !== "Offline"
        )
          return state.child.pid;
        await delay(250);
      }
      assert.fail("No fresh verifier heartbeat");
    };
    const first = await waitAlive();
    await fs.mkdir(loginDir, { recursive: true });
    const heartbeat = path.join(loginDir, "check-worker");
    assert.equal(await workerStatus(loginDir), "Offline");
    await fs.writeFile(
      heartbeat,
      JSON.stringify({ at: Date.now(), status: "Test login worker" }),
    );
    assert.equal(await workerStatus(loginDir), "Test login worker");
    assert.notEqual(await workerStatus(), "Test login worker");
    await fs.writeFile(
      heartbeat,
      JSON.stringify({ at: Date.now() - 12000, status: "Test login worker" }),
    );
    assert.equal(await workerStatus(loginDir), "Offline");
    state.child.kill();
    const second = await waitAlive(first);
    assert.notEqual(first, second);
    console.log("Verifier restart and fresh heartbeat passed");
  } finally {
    if (state) {
      clearInterval(state.timer);
      state.child?.kill();
    }
    process.chdir(root);
    await fs.rm(dir, { recursive: true, force: true });
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
