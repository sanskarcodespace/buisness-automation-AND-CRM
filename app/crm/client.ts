import { identityFetch } from "../lib/session-sync";
import type { Board } from "../lib/board";
import type { Result, Person } from "../lib/crm-model";
export type Input = Record<string, unknown>;
export async function request<T>(
  org: string,
  change: Input,
  signal?: AbortSignal,
): Promise<T> {
  const r = await identityFetch("/api/identity/crm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ org, change }),
    signal,
  });
  if (r.status === 401) location.replace("/login");
  const result = await r.json();
  if (!r.ok) throw Error(result.error || "Could not update CRM");
  return result;
}
export const reference = ({ id, version }: Person) => ({ id, version });
export type Context = {
  b: Board;
  result: Result;
  write: boolean;
  manager: boolean;
  admin: boolean;
  busy: boolean;
  rep: (id: string | null) => string;
  run: (
    change: Input,
    text: string,
    after?: (v: { id?: string }) => void,
  ) => Promise<boolean>;
  error: (s: string) => void;
};
export function download(filename: string, text: string) {
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", text], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
