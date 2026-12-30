import { host } from "./n8n-model";
import { readFile } from "node:fs/promises";

export function temporaryProxy() {
  return (
    process.env.CODEX_NETWORK_PROXY_ACTIVE === "1" &&
    process.env.NODE_USE_ENV_PROXY === "1" &&
    !!(process.env.HTTPS_PROXY || process.env.https_proxy)
  );
}
export function failure(error: unknown) {
  const e = error as { name?: string; cause?: { code?: string } };
  const code = e?.cause?.code ?? "";
  if (["ENOTFOUND", "EAI_AGAIN"].includes(code)) return "DNS resolution failed";
  if (/TLS|CERT|SSL|SELF_SIGNED/.test(code)) return "TLS verification failed";
  if (code === "ECONNREFUSED")
    return process.env.NODE_USE_ENV_PROXY === "1" &&
      (process.env.HTTPS_PROXY || process.env.https_proxy)
      ? "Proxy connection refused"
      : "Connection refused";
  if (e?.name === "TimeoutError" || /TIMEOUT|TIMEDOUT/.test(code))
    return "Network timeout";
  return "Network unavailable";
}

let cache: { until: number; status: Promise<string> } | undefined;
export function reachability() {
  if (!cache || Date.now() >= cache.until)
    cache = {
      until: Date.now() + 30000,
      status: fetch(host + "/", {
        method: "HEAD",
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(6000),
      })
        .then((r) => (r.status < 500 ? "HTTPS reachable" : "HTTP " + r.status))
        .catch(failure),
    };
  return cache.status;
}

export async function workerStatus(dir = ".relay") {
  try {
    const h = JSON.parse(await readFile(dir + "/check-worker", "utf8"));
    if (
      Number.isFinite(h.at) &&
      Math.abs(Date.now() - h.at) < 6000 &&
      typeof h.status === "string" &&
      h.status.length < 80
    )
      return h.status as string;
  } catch {}
  return "Offline";
}

// Keep jobs for the independent login agent out of the session worker queue.
export const loginDir = ".relay/login-worker";
export async function routeStatus() {
  const [direct, worker, login] = await Promise.all([
    reachability(),
    workerStatus(),
    workerStatus(loginDir),
  ]);
  return { direct, worker, login, temporary: temporaryProxy() };
}

// One local supervisor per dev server, independent of React and browser lifetimes.
type Supervisor = {
  timer: NodeJS.Timeout;
  child?: import("node:child_process").ChildProcess;
  last: number;
};
const shared = globalThis as typeof globalThis & { relayVerifier?: Supervisor };
export async function supervise() {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.RELAY_N8N_AUTOSTART !== "1" ||
    shared.relayVerifier
  )
    return;
  const state: Supervisor = {
    last: 0,
    timer: setInterval(() => void watch(), 4000),
  };
  shared.relayVerifier = state;
  state.timer.unref();
  async function watch() {
    if (Date.now() - state.last < 12000 || (await workerStatus()) !== "Offline")
      return;
    state.last = Date.now();
    try {
      const { spawn } = await import("node:child_process");
      const { access } = await import("node:fs/promises");
      await access(".test-build/n8n-health.js");
      if (state.child?.exitCode === null && !state.child.killed)
        state.child.kill();
      const child = spawn(
        process.execPath,
        ["--env-file=.env.local", "scripts/verify-n8n.cjs"],
        {
          stdio: "ignore",
          env: { ...process.env, RELAY_WORKER_PARENT: String(process.pid) },
        },
      );
      state.child = child;
      child.on("error", () => {
        if (state.child === child) state.child = undefined;
      });
      child.unref();
    } catch {
      /* Wait for local verifier compilation, then retry. */
    }
  }
  await watch();
}
