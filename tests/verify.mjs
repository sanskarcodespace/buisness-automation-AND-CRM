import { spawn, execFileSync } from "node:child_process";
import { existsSync, openSync, closeSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
const url = "http://127.0.0.1:3030/";
const run = (...args) => execFileSync("npm", args, { stdio: "inherit" });
if (
  !["next", "playwright", "typescript", "eslint"].every((name) =>
    existsSync("node_modules/" + name + "/package.json"),
  )
)
  run("ci");
for (const task of [
  "check",
  "lint",
  "build",
  "test:backend",
  "test:analytics",
  "test:runtime",
])
  run("run", task);
async function ready() {
  let response;
  try {
    response = await fetch(url, {
      signal: AbortSignal.timeout(12000),
      redirect: "manual",
    });
  } catch {
    return false;
  }
  if (!response.ok)
    throw Error("Local server returned HTTP " + response.status);
  if (!(await response.text()).includes('id="builder"'))
    throw Error("Port 3030 is serving another application");
  return true;
}
if (!(await ready())) {
  const log = openSync(".relay-dev.log", "a");
  const child = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "dev",
      "--webpack",
      "-H",
      "127.0.0.1",
      "-p",
      "3030",
    ],
    { detached: true, stdio: ["ignore", log, log] },
  );
  closeSync(log);
  child.unref();
  for (let i = 0; i < 90; i++) {
    await delay(500);
    if (child.exitCode !== null || child.signalCode)
      throw Error("Server stopped. See .relay-dev.log");
    if (await ready()) break;
  }
  if (!(await ready())) throw Error("Could not verify Relay on port 3030");
}
run("run", "browser");
