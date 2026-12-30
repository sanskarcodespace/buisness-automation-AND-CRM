// User-level macOS login agent for signed synthetic checks only.
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { homedir } = require("node:os");
const { setTimeout: delay } = require("node:timers/promises");
const root = path.resolve(__dirname, "..");
const label = "com.relay.n8n-verifier";
const domain = "gui/" + process.getuid();
const file = path.join(homedir(), "Library", "LaunchAgents", label + ".plist");
const run = (...args) =>
  execFileSync("/bin/launchctl", args, { stdio: "inherit" });
const esc = (v) =>
  v.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const plist = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>Label</key><string>${label}</string>
<key>WorkingDirectory</key><string>${esc(root)}</string>
<key>ProgramArguments</key><array><string>${esc(process.execPath)}</string><string>--env-file=.env.local</string><string>scripts/verify-n8n.cjs</string><string>--login-worker</string></array>
<key>KeepAlive</key><true/><key>ThrottleInterval</key><integer>10</integer>
<key>StandardErrorPath</key><string>${esc(root)}/.relay/worker-error.log</string>
<key>StandardOutPath</key><string>${esc(root)}/.relay/worker.log</string>
</dict></plist>`;
async function main() {
  process.chdir(root);
  if (process.platform !== "darwin" || process.getuid() === 0)
    throw Error("Run as the Mac login user.");
  if (process.argv[2] === "check") {
    execFileSync("/usr/bin/plutil", ["-lint", "-"], { input: plist });
    return;
  }
  if (process.argv[2] === "stop") {
    if (fs.readFileSync(file, "utf8") !== plist)
      throw Error("Service definition differs. No changes made.");
    run("bootout", domain + "/" + label);
    fs.unlinkSync(file);
    return;
  }
  if (
    process.env.CODEX_NETWORK_PROXY_ACTIVE === "1" ||
    process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0"
  )
    throw Error(
      "Requires an approved persistent Mac network with verified TLS.",
    );
  const {
    reachability,
    loginDir,
    workerStatus,
  } = require("../.test-build/n8n-health");
  if (!fs.existsSync(".env.local"))
    throw Error("Local signing configuration missing.");
  if ((await reachability()) !== "HTTPS reachable")
    throw Error("The current network cannot verify n8n HTTPS.");
  if (fs.existsSync(file)) {
    if (
      fs.readFileSync(file, "utf8") === plist &&
      (await workerStatus(loginDir)) === "HTTPS reachable"
    )
      return;
    throw Error(
      "An existing service definition needs review. No changes made.",
    );
  }
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.mkdirSync(loginDir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, plist, { mode: 0o600, flag: "wx" });
  let loaded = false;
  try {
    run("bootstrap", domain, file);
    loaded = true;
    for (let n = 0; n < 30; n++) {
      await delay(1000);
      if ((await workerStatus(loginDir)) === "HTTPS reachable") {
        console.log(
          "Mac login worker reached n8n over HTTPS. Verify signed delivery in Relay.",
        );
        return;
      }
    }
    throw Error(
      "Login worker could not confirm HTTPS. Check macOS folder access and approved network settings.",
    );
  } catch (e) {
    if (loaded) run("bootout", domain + "/" + label);
    fs.unlinkSync(file);
    throw e;
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
