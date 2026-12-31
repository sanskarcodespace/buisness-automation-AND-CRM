import { identityFetch } from "./lib/session-sync";
export async function post(action: string, body: object = {}) {
  const r = await identityFetch("/api/identity/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) {
    if (r.status === 401 && ["save", "finish"].includes(action))
      window.location.replace("/login");
    throw new Error(data.error || "Please try again.");
  }
  return data as { next?: string; message?: string; version: number };
}
export function message(e: unknown) {
  return e instanceof Error ? e.message : "Connection failed. Try again.";
}
