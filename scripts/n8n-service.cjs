// Register the verifier for the current macOS login session. No credentials in the plist.
const { execFileSync } = require("node:child_process");
const { writeFileSync, mkdirSync, existsSync } = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const label = "com.relay.n8n-verifier";
const domain = "gui/" + process.getuid();
const file = path.join(root, ".relay", label + ".plist");
const run = (...args) =>
  execFileSync("/bin/launchctl", args, { stdio: "inherit" });
const esc = (v) =>
  v.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
if (process.platform !== "darwin") throw Error("macOS only");
if (process.argv[2] === "stop") run("bootout", domain + "/" + label);
else {
  if (
    !existsSync(path.join(root, ".test-build/n8n-health.js")) ||
    !existsSync(path.join(root, ".env.local"))
  )
    throw Error("Compile the verifier and provision local keys first");
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(
    file,
    `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>Label</key><string>${label}</string>
<key>WorkingDirectory</key><string>${esc(root)}</string>
<key>ProgramArguments</key><array><string>${esc(process.execPath)}</string><string>--env-file=.env.local</string><string>scripts/verify-n8n.cjs</string></array>
<key>KeepAlive</key><true/><key>ThrottleInterval</key><integer>5</integer>
<key>StandardErrorPath</key><string>${esc(root)}/.relay/worker-error.log</string>
<key>StandardOutPath</key><string>${esc(root)}/.relay/worker.log</string>
</dict></plist>`,
    { mode: 0o600 },
  );
  run("bootstrap", domain, file);
}
