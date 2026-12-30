// Run against an already-running local dev server so only Next owns PGlite.
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm } from "node:fs/promises";
import assert from "node:assert/strict";

if (process.env.NODE_ENV === "production" || process.env.DATABASE_URL)
  throw Error("QA accounts require the local development database.");
const origin = "http://127.0.0.1:3030";
const tag = randomBytes(8).toString("hex");
const email = "qa-" + tag + "@relay.test";
const password = randomBytes(18).toString("base64url");
const inbox = ".relay/" + email;
let cookie = "";
async function call(action, body) {
  const r = await fetch(origin + "/api/identity/" + action, {
    method: "POST",
    redirect: "error",
    headers: { origin, cookie, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await r.json();
  if (!r.ok) throw Error(action + " failed: " + result.error);
  cookie = r.headers.get("set-cookie")?.split(";")[0] ?? cookie;
  return result;
}

await mkdir(".relay", { recursive: true, mode: 0o700 });
await mkdir(inbox, { mode: 0o700 });
try {
  await call("signup", { email, password });
  const token = await readFile(inbox + "/token", "utf8");
  await call("verify", { token });
} finally {
  await rm(inbox, { recursive: true, force: true });
}
const data = {
  fullName: "Relay QA",
  job: "QA Lead",
  photo: "",
  business: "Relay QA Studio",
  industry: "Real estate",
  website: "",
  country: "India",
  zone: "Asia/Kolkata",
  description: "",
  logo: "",
  size: "Just me",
  goals: ["Generate leads"],
  channels: ["Website chatbot"],
  assistant: "Astra",
  tone: "Friendly",
  language: "English",
  welcome: "Hi! How can I help you today?",
  handover: "When unsure",
  workspace: "Relay QA",
  slug: "qa-" + tag,
  team: "Solo",
  color: "#008762",
};
await call("finish", { data, step: 5, version: 0 });
await call("logout", {});
cookie = "";
assert.equal((await call("login", { email, password })).next, "/dashboard");
try {
  const page = await fetch(origin + "/dashboard", {
    headers: { cookie },
    redirect: "error",
  });
  assert.equal(page.status, 200);
  assert.ok((await page.text()).includes(data.business));
} finally {
  await call("logout", {});
}
console.log({ email, password });
