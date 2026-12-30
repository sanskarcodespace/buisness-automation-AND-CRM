const { processCheck } = require("../.test-build/n8n");
const fs = require("node:fs/promises");
const { setTimeout: delay } = require("node:timers/promises");
async function main() {
  if (
    process.env.NODE_ENV === "production" ||
    !process.env.RELAY_N8N_SIGNING_KEY ||
    !process.env.RELAY_N8N_KEY ||
    !process.env.RELAY_N8N_ORG
  )
    throw Error();
  await fs.mkdir(".relay", { recursive: true, mode: 0o700 });
  let beat = 0;
  for (;;) {
    if (Date.now() - beat > 1500) {
      await fs.writeFile(".relay/check-worker", "", { mode: 0o600 });
      beat = Date.now();
    }
    for (const file of await fs.readdir(".relay")) {
      if (!/^check-[a-f0-9-]{36}\.request$/.test(file)) continue;
      const base = ".relay/" + file.slice(0, -8);
      try {
        await fs.rename(base + ".request", base + ".running");
        const job = JSON.parse(await fs.readFile(base + ".running", "utf8"));
        const output = await processCheck(job);
        await fs.writeFile(base + ".out", JSON.stringify(output), {
          mode: 0o600,
        });
        await fs.rename(base + ".out", base + ".result");
        console.log(output.result);
      } catch {
        console.error("Rejected or interrupted synthetic check");
      } finally {
        await fs.unlink(base + ".running").catch(() => {});
      }
    }
    await delay(250);
  }
}
main().catch(() => {
  console.error("Check local n8n provisioning.");
  process.exitCode = 1;
});
