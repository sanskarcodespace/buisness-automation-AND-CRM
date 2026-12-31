export type Identity = {
  revision: string;
  workspace: string | null;
  done: boolean;
  remaining: number;
};
let sender: string | undefined;
const key = "relay.identity.changed";
export function destination(identity: Identity | null, qa: string | null) {
  const suffix = qa && /^[a-z-]{1,48}$/.test(qa) ? "?qa=" + qa : "";
  return !identity
    ? "/login" + suffix
    : identity.done
      ? "/dashboard" + suffix
      : "/onboarding";
}
export function announce() {
  try {
    localStorage.setItem(key, crypto.randomUUID());
  } catch {
    /* Storage may be disabled */
  }
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(key);
    channel.postMessage((sender ??= crypto.randomUUID()));
    channel.close();
  }
}
export function listen(check: () => void) {
  const channel =
    typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(key);
  if (channel)
    channel.onmessage = (e) => {
      if (e.data !== sender) check();
    };
  const storage = (e: StorageEvent) => {
    if (e.key === key) check();
  };
  window.addEventListener("storage", storage);
  window.addEventListener("relay:stale", check);
  return () => {
    channel?.close();
    window.removeEventListener("storage", storage);
    window.removeEventListener("relay:stale", check);
  };
}
export async function sessionStatus(
  signal: AbortSignal,
): Promise<Identity | null> {
  const response = await fetch("/api/identity/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw Error("Session check failed");
  return response.json();
}
export async function identityFetch(path: string, options: RequestInit) {
  if (!path.startsWith("/api/identity/")) return fetch(path, options);
  const revision = document.querySelector<HTMLElement>("[data-relay-revision]")
    ?.dataset.relayRevision;
  const headers = new Headers(options.headers);
  if (revision) headers.set("x-relay-revision", revision);
  const response = await fetch(path, {
    ...options,
    headers,
    cache: "no-store",
  });
  if (
    revision &&
    (response.status === 401 ||
      (response.status === 409 && (await response.clone().json()).stale))
  ) {
    window.dispatchEvent(new Event("relay:stale"));
    throw Error("Session changed");
  }
  if (
    response.ok &&
    /\/(login|logout|logout-all|verify|finish|reset|workspace)$/.test(path)
  )
    announce();
  return response;
}
export async function switchWorkspace(org: string) {
  const res = await identityFetch("/api/identity/workspace", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ org }),
  });
  if (!res.ok) throw Error("Workspace unavailable");
  location.replace("/dashboard");
}
