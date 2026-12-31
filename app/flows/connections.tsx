"use client";
import { identityFetch } from "../lib/session-sync";
import { useState, useEffect, useCallback } from "react";
import { Download, PlugZap } from "lucide-react";
import {
  host,
  routes,
  names,
  defaults,
  sample,
  envelope,
  sources,
  type Route,
  type Status,
  template,
} from "../lib/n8n-model";
import type { Board } from "../lib/board";
import type { Step } from "../lib/flow-model";
import { message } from "../identity-client";
import "./flow.css";

export function MappingEditor({
  step,
  patch,
  trigger,
}: {
  step: Step;
  patch: (v: Partial<Step>) => void;
  trigger: string;
}) {
  const r = step.route;
  return (
    <>
      <label>
        n8n destination
        <select
          value={r || ""}
          onChange={(e) => {
            const route = e.target.value as Route;
            patch({ route, map: defaults[route] });
          }}
        >
          <option value="" disabled>
            Select a template
          </option>
          {routes.map((v) => (
            <option key={v} value={v}>
              {names[v]}
            </option>
          ))}
        </select>
      </label>
      {r && (
        <>
          <small>
            Map Relay fields to JSON keys. Leave blank to omit. Unavailable
            values become null.
          </small>
          {sources.map((s) => (
            <label key={s}>
              {s}
              <input
                placeholder="Omit"
                maxLength={40}
                value={step.map?.[s] || ""}
                onChange={(e) => {
                  const m = { ...step.map };
                  if (!e.target.value) delete m[s];
                  else if (
                    /^[A-Za-z][A-Za-z0-9_]*$/.test(e.target.value) &&
                    e.target.value !== "constructor" &&
                    e.target.value !== "prototype"
                  )
                    m[s] = e.target.value;
                  else return;
                  patch({ map: m });
                }}
              />
            </label>
          ))}
          <strong>Sample payload</strong>
          <code style={{ whiteSpace: "pre-wrap" }}>
            {JSON.stringify(
              envelope(r, step.map || {}, sample, trigger, "example", true),
              null,
              2,
            )}
          </code>
        </>
      )}
    </>
  );
}
function download(org: string, r: Route, signed = false) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(template(org, r, signed), null, 2)], {
      type: "application/json",
    }),
  );
  link.download = "Relay-" + r + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
export default function Connections({ b }: { b: Board }) {
  const [state, set] = useState<Status>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [route, select] = useState<Route>("lead");
  const allowed = b.role === "OWNER" || b.role === "ADMIN";
  const run = useCallback(
    async (kind: string, extra: object = {}) => {
      wait(true);
      fail("");
      try {
        const r = await identityFetch("/api/identity/n8n", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ org: b.org, change: { kind, ...extra } }),
        });
        const data = await r.json();
        if (!r.ok) throw Error(data.error || "Please retry.");
        set(data);
      } catch (e) {
        fail(message(e));
      } finally {
        wait(false);
      }
    },
    [b.org],
  );
  useEffect(() => {
    if (allowed) {
      const id = setTimeout(() => void run("read"), 0);
      return () => clearTimeout(id);
    }
  }, [allowed, run]);
  const monitor = !!state?.health;
  useEffect(() => {
    if (!monitor || busy || !allowed) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void run("read");
    }, 30000);
    return () => clearInterval(timer);
  }, [monitor, busy, allowed, run]);
  if (!allowed)
    return (
      <section className="dp">
        Only workspace owners and admins can manage connections.
      </section>
    );
  return (
    <section className="wf">
      <div className="wf-bar">
        <PlugZap size={24} />
        <div>
          <small>INTEGRATIONS / COMMUNITY EDITION</small>
          <h2>n8n</h2>
        </div>
        <button disabled={busy} onClick={() => run("read")}>
          Refresh status
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!state && !error && <p className="dp dskeleton">Reading settings…</p>}
      {state && (
        <>
          <div className="wf-side" style={{ maxHeight: "none" }}>
            <div className="wf-bar">
              <h3>{host}</h3>
              <span className={"wf-badge " + (state.live ? "Active" : "")}>
                {state.live ? "Live delivery enabled" : "Simulation"}
              </span>
              <span>
                {state.signed
                  ? "RS256 · outbound only"
                  : state.configured
                    ? "Credentials stored"
                    : "No credentials"}
              </span>
            </div>
            {state.health && (
              <div role="status">
                <div>
                  Next.js{state.health.temporary ? " (session proxy)" : ""} ·{" "}
                  {state.health.direct}
                </div>
                <div>Local worker · {state.health.worker}</div>
                <div>Mac login worker · {state.health.login}</div>
                {state.health.temporary && state.health.login === "Offline" && (
                  <small>
                    Session connectivity can expire. Persistent delivery is
                    unverified.
                  </small>
                )}
              </div>
            )}
            <small>Workspace · {b.org}</small>
            <p>
              Provision from server environment variables only. Add an n8n step
              in Workflows to map and preview fields. Simulation keeps workflow
              data local.
            </p>
            <div className="wf-bar">
              <button
                disabled={busy}
                onClick={() => {
                  if (
                    !state.configured ||
                    confirm("Replace credentials and return to simulation?")
                  )
                    run("provision");
                }}
              >
                Provision from server
              </button>
              <button
                className="primary"
                disabled={busy || !state.configured}
                onClick={() => {
                  if (
                    state.live ||
                    confirm(
                      (state.signed
                        ? "Send mapped fields from new workflow runs to "
                        : "Enable inbound webhooks and send mapped fields from new workflow runs to ") +
                        host +
                        "?",
                    )
                  )
                    run(state.live ? "simulate" : "live");
                }}
              >
                {state.live ? "Switch to simulation" : "Enable live delivery"}
              </button>
              <button
                disabled={busy || !state.configured}
                onClick={() =>
                  confirm("Remove stored credentials and disable delivery?") &&
                  run("disconnect")
                }
              >
                Disconnect
              </button>
            </div>
            <h3>Inbound events</h3>
            <code>POST /api/workflow?provider=n8n</code>
            <small>
              Use Bearer authentication and a stable Idempotency-Key. Send a
              flat JSON object with name, email, stage, score, source, location
              or message. Append &amp;test=1 to validate without execution.
            </small>
            <label>
              Destination · active Webhook workflows without an n8n step
              <select
                disabled={busy || state.signed}
                value={state.target || ""}
                onChange={(e) =>
                  run("target", { target: e.target.value || null })
                }
              >
                <option value="">Disabled</option>
                {state.options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </label>
            {state.target &&
              !state.options.some((o) => o.id === state.target) && (
                <p role="alert">
                  The selected workflow is unavailable. Choose another
                  destination.
                </p>
              )}
          </div>
          <h3>Import into n8n</h3>
          <div className="wf-templates">
            {routes.map((r) => (
              <button key={r} onClick={() => download(b.org, r, state.signed)}>
                <small>INACTIVE · JSON</small>
                <strong>{names[r]}</strong>
                <span>
                  <Download size={14} />
                  Download template
                </span>
              </button>
            ))}
          </div>
          <p>
            Import as new workflows.{" "}
            {state.signed
              ? "Attach JWT Auth with the RS256 verification public key."
              : "Attach Header Auth named X-Relay-Key with the outbound token to each webhook before publishing."}{" "}
            The templates prepare records locally in n8n without messaging
            customers.
          </p>
          <div className="wf-side" style={{ maxHeight: "none" }}>
            <h3>Connection tests</h3>
            <div className="wf-bar">
              <select
                aria-label="Test destination"
                value={route}
                onChange={(e) => select(e.target.value as Route)}
              >
                {routes.map((r) => (
                  <option key={r} value={r}>
                    {names[r]}
                  </option>
                ))}
              </select>
              <button disabled={busy} onClick={() => run("local", { route })}>
                Simulate locally
              </button>
              <button
                disabled={busy || !state.configured}
                onClick={() => run("test", { route })}
              >
                {busy ? "Checking connection…" : "Send synthetic test to n8n"}
              </button>
            </div>
            <code style={{ whiteSpace: "pre-wrap" }}>
              {JSON.stringify(
                envelope(
                  route,
                  defaults[route],
                  sample,
                  "connection.test",
                  "example",
                  true,
                ),
                null,
                2,
              )}
            </code>
            <small>Real runs and retries appear in Workflows → History.</small>
            {state.checks.map((c) => (
              <div key={c.at}>
                <small>
                  {new Date(c.at).toLocaleString("en-IN", {
                    timeZone: b.profile.zone,
                  })}
                </small>
                {c.result}
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
