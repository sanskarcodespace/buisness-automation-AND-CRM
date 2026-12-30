const { processCheck } = require("../.test-build/n8n");
const {
  reachability,
  loginDir,
  temporaryProxy,
} = require("../.test-build/n8n-health");
const fs = require("node:fs/promises");
const { setTimeout: delay } = require("node:timers/promises");
const login = process.argv.includes("--login-worker");
const dir = login ? loginDir : ".relay";
const beat = dir + "/check-worker";
async function atomic(path, value) {
  const tmp = path + "." + process.pid + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(value), { mode: 0o600 });
  await fs.rename(tmp, path);
}
async function main() {
  if (
    (login &&
      (temporaryProxy() || process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0")) ||
    process.env.NODE_ENV === "production" ||
    !process.env.RELAY_N8N_SIGNING_KEY ||
    !process.env.RELAY_N8N_KEY ||
    !process.env.RELAY_N8N_ORG
  )
    throw Error();
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  let status = "Checking HTTPS",
    active = 0;
  const pulse = () =>
    atomic(beat, {
      at: Date.now(),
      status: active ? "Testing · " + active : status,
    });
  await pulse();
  setInterval(() => pulse().catch(() => process.exit(1)), 1500);
  const probe = async () => {
    status = await reachability();
  };
  void probe();
  setInterval(probe, 32000);
  async function handle(base) {
    active++;
    try {
      const job = JSON.parse(await fs.readFile(base + ".running", "utf8"));
      const output = await processCheck(job);
      await atomic(base + ".result", output);
      console.log(output.result);
    } catch {
      console.error("Rejected or interrupted synthetic check");
    } finally {
      active--;
      await fs.unlink(base + ".running").catch(() => {});
    }
  }
  let sweep = 0;
  for (;;) {
    if (
      process.env.RELAY_WORKER_PARENT &&
      String(process.ppid) !== process.env.RELAY_WORKER_PARENT
    )
      process.exit(0);
    const clean = Date.now() > sweep;
    if (clean) sweep = Date.now() + 60000;
    for (const file of await fs.readdir(dir)) {
      if (!/^check-[a-f0-9-]{36}\.(request|running|result|tmp)$/.test(file))
        continue;
      const path = dir + "/" + file;
      if (
        clean &&
        Date.now() -
          (await fs.stat(path).catch(() => ({ mtimeMs: Date.now() }))).mtimeMs >
          120000
      ) {
        await fs.unlink(path).catch(() => {});
        continue;
      }
      if (!file.endsWith(".request") || active >= 3) continue;
      const base = path.slice(0, -8);
      try {
        await fs.rename(path, base + ".running");
      } catch {
        continue;
      }
      void handle(base);
    }
    await delay(300);
  }
}
main().catch(() => {
  console.error("Check local n8n provisioning.");
  process.exit(1);
});
