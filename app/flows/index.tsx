"use client";
import { identityFetch } from "../lib/session-sync";
import { useEffect, useState, useRef, useCallback } from "react";
import {
  Workflow,
  Plus,
  Play,
  Pause,
  Copy,
  Trash2,
  Undo2,
  Redo2,
  ArrowLeft,
  History,
  FlaskConical,
  Plug,
  ChevronRight,
} from "lucide-react";
import type { Board } from "../lib/board";
import {
  type Graph,
  type Step,
  type Flow,
  type Run,
  fields,
  make,
  templates,
  triggers,
} from "../lib/flow-model";
import { message } from "../identity-client";
import { MappingEditor } from "./connections";
import Canvas from "./canvas";
import WorkflowTests from "./qa";
import "./flow.css";
type Reply = {
  flows: Flow[];
  runs: Run[];
  logs: string[];
  version: number;
  id: string;
  key: string;
};
type Call = (change: object) => Promise<Reply>;
export default function Flows({ b }: { b: Board }) {
  const [list, set] = useState<Flow[]>(),
    [runs, history] = useState<Run[]>([]),
    [opened, open] = useState<Flow>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const channel = useRef<BroadcastChannel | null>(null);
  const executionStamp = useRef<string | undefined>(undefined);
  const known = useRef<string | undefined>(undefined);
  const permitted = ["OWNER", "ADMIN"].includes(b.role);
  const call = useCallback(
    async (change: object) => {
      const r = await identityFetch("/api/identity/flows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ org: b.org, change }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || "Please retry.");
      if (
        "kind" in change &&
        ["save", "delete", "pause", "rotate", "revoke", "retry"].includes(
          String(change.kind),
        )
      ) {
        channel.current?.postMessage("changed");
      }
      return data as Reply;
    },
    [b.org],
  );
  // One execution snapshot for the library, QA panel and editor. A late
  // poll must never overwrite a newer list or retry response.
  const requests = useRef({ revision: 0, reading: 0 });
  const refresh = useCallback(async () => {
    const request = ++requests.current.revision;
    requests.current.reading++;
    try {
      const data = await call({ kind: "sync", known: known.current });
      if (request !== requests.current.revision) return;
      if (data.flows) {
        known.current = data.flows
          .map((f) => f.id + ":" + f.version)
          .sort()
          .join(",");
        set(data.flows);
      }
      // The worker completes runs independently of browser mutations.
      const stamp = data.runs.map((r) => r.id + ":" + r.state).join(",");
      if (
        !document.hidden &&
        executionStamp.current !== undefined &&
        executionStamp.current !== stamp
      )
        channel.current?.postMessage("executions");
      executionStamp.current = stamp;
      history(data.runs);
    } finally {
      requests.current.reading--;
    }
  }, [call]);

  useEffect(() => {
    if (!permitted) return;
    const active = requests.current;
    const t = setTimeout(() => refresh().catch((e) => fail(message(e))), 0);
    function poll() {
      if (document.hidden || active.reading) return;
      // Preserve the last snapshot on transient failures and retry next tick.
      void refresh().catch(() => {});
    }
    // Only broadcast invalidations. Every tab fetches its own authorised snapshot.
    const bus =
      typeof BroadcastChannel === "function"
        ? new BroadcastChannel("relay:workflows:" + b.org)
        : null;
    channel.current = bus;
    let queued: ReturnType<typeof setTimeout>;
    if (bus)
      bus.onmessage = (event) => {
        if (event.data === "executions" && !document.hidden) return;
        clearTimeout(queued);
        queued = setTimeout(() => void refresh().catch(() => {}), 150);
      };
    const timer = setInterval(poll, 3000);
    document.addEventListener("visibilitychange", poll);
    window.addEventListener("focus", poll);
    return () => {
      active.revision++;
      clearTimeout(queued);
      bus?.close();
      channel.current = null;
      clearTimeout(t);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
      window.removeEventListener("focus", poll);
    };
  }, [permitted, refresh, b.org]);
  async function act(change: object, create = false) {
    wait(true);
    fail("");
    try {
      const r = await call(change);
      await refresh();
      if (create) {
        const data = change as Pick<Flow, "name" | "graph">;
        open({
          ...data,
          id: r.id,
          state: "Draft",
          version: 0,
          connected: false,
        });
      }
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  if (!permitted)
    return (
      <section className="dp">
        Only workspace owners and admins can manage workflows.
      </section>
    );
  const library = (
    <section className="wf">
      {process.env.NODE_ENV === "development" &&
        location.host === "127.0.0.1:3030" &&
        new URLSearchParams(location.search).get("qa") === "workflow-tests" && (
          <WorkflowTests
            runs={runs}
            call={call}
            refresh={refresh}
            zone={b.profile.zone}
          />
        )}
      {error && (
        <p role="alert">
          {error} <button onClick={() => location.reload()}>Reload</button>
        </p>
      )}
      <div className="wf-bar">
        <div>
          <small>AUTOMATION LIBRARY</small>
          <h2>Workflows</h2>
        </div>
        <button
          className="primary"
          disabled={busy || !list}
          onClick={() =>
            act(
              {
                kind: "save",
                name: "Untitled workflow",
                graph: make("Blank workflow"),
              },
              true,
            )
          }
        >
          <Plus size={16} />
          New workflow
        </button>
      </div>
      {!list ? (
        <p className="dp dskeleton">Loading workflows…</p>
      ) : !list.length ? (
        <div className="wf-empty">
          <Workflow size={28} />
          <h3>Start with a trigger</h3>
          <p>
            Create a workflow or customise a template. New workflows start as
            drafts.
          </p>
        </div>
      ) : (
        list.map((f) => {
          const run = runs.find((r) => r.flow === f.id);
          return (
            <article key={f.id}>
              <button
                className="wf-title"
                disabled={busy}
                onClick={() => open(f)}
              >
                <Workflow size={20} />
                <span>
                  <strong>{f.name}</strong>
                  <small>
                    {f.graph.trigger} · {f.graph.nodes.length} steps ·{" "}
                    {run?.state || "No runs yet"}
                  </small>
                </span>
              </button>
              <span className={"wf-badge " + f.state}>{f.state}</span>
              <button
                disabled={busy}
                aria-label={"Duplicate " + f.name}
                title="Duplicate"
                onClick={() =>
                  act(
                    {
                      kind: "save",
                      name: f.name.slice(0, 80) + " copy",
                      graph: f.graph,
                    },
                    true,
                  )
                }
              >
                <Copy size={16} />
              </button>
              <button
                disabled={busy || f.state === "Active"}
                title="Pause before deleting"
                aria-label={"Delete " + f.name}
                onClick={() =>
                  confirm("Delete " + f.name + " and its execution history?") &&
                  act({ kind: "delete", id: f.id, version: f.version })
                }
              >
                <Trash2 size={16} />
              </button>
            </article>
          );
        })
      )}
      <h3>Start from a template</h3>
      <div className="wf-templates">
        {Object.keys(templates)
          .slice(1)
          .map((name, i) => (
            <button
              key={name}
              disabled={busy || !list}
              onClick={() =>
                act({ kind: "save", name, graph: make(name) }, true)
              }
            >
              <small>
                0{i + 1} / {templates[name][0]}
              </small>
              <strong>{name}</strong>
              <span>
                Use template <ChevronRight size={14} />
              </span>
            </button>
          ))}
      </div>
    </section>
  );
  return (
    <>
      {opened && (
        <Editor
          key={opened.id}
          initial={opened}
          remote={list?.find((v) => v.id === opened.id)}
          runs={runs.filter((r) => r.flow === opened.id)}
          refreshRuns={refresh}
          b={b}
          call={call}
          back={() => {
            open(undefined);
            refresh().catch((e) => fail(message(e)));
          }}
        />
      )}
      <div hidden={!!opened} style={{ minWidth: 0 }}>
        {library}
      </div>
    </>
  );
}
function Editor({
  b,
  initial,
  remote,
  runs,
  refreshRuns,
  call,
  back,
}: {
  b: Board;
  initial: Flow;
  remote?: Flow;
  runs: Run[];
  refreshRuns: () => Promise<void>;
  call: Call;
  back: () => void;
}) {
  const [f, set] = useState(initial),
    [selected, select] = useState("start"),
    [past, undo] = useState<Graph[]>([]),
    [future, redo] = useState<Graph[]>([]),
    [tab, show] = useState("Steps"),
    [error, fail] = useState(""),
    [saving, status] = useState("Saved"),
    [busy, wait] = useState(false),
    [logs, trace] = useState<string[]>([]),
    [token, key] = useState(""),
    [sample, input] = useState(
      '{"name":"Asha","score":82,"message":"Please help","stage":"new","inactive days":35}',
    );
  const version = useRef(initial.version),
    pending = useRef<Promise<void>>(Promise.resolve()),
    saved = useRef(initial),
    latest = useRef(initial);
  useEffect(() => {
    if (
      busy ||
      saving !== "Saved" ||
      !remote ||
      remote.version <= version.current
    )
      return;
    const timer = setTimeout(() => {
      if (latest.current !== saved.current || remote.version <= version.current)
        return;
      version.current = remote.version;
      latest.current = saved.current = remote;
      set(remote);
      undo([]);
      redo([]);
      trace([]);
      key("");
      fail("");
    }, 0);
    return () => clearTimeout(timer);
  }, [remote, busy, saving]);
  const g = f.graph,
    n = g.nodes.find((v) => v.id === selected) || g.nodes[0],
    active = f.state === "Active",
    locked = busy || active || !remote;
  function change(v: Flow) {
    latest.current = v;
    set(v);
    status("Saving…");
    fail("");
    trace([]);
  }
  function edit(graph: Graph) {
    if (locked) return;
    undo([...past.slice(-49), g]);
    redo([]);
    change({ ...f, graph });
  }
  function patch(v: Partial<Step>) {
    edit({
      ...g,
      nodes: g.nodes.map((s) => (s.id === n.id ? { ...s, ...v } : s)),
    });
  }
  const flush = useCallback(() => {
    const job = pending.current.then(async () => {
      const v = latest.current;
      if (v === saved.current) return;
      const r = await call({ ...v, kind: "save", version: version.current });
      version.current = r.version;
      saved.current = v;
      if (latest.current === v) status("Saved");
    });
    pending.current = job.catch((e) => {
      status("Unsaved");
      fail(message(e));
    });
    return job;
  }, [call]);
  useEffect(() => {
    const t = setTimeout(() => void flush().catch(() => {}), 550);
    return () => clearTimeout(t);
  }, [f, flush]);
  useEffect(
    () => () => {
      void flush().catch(() => {});
    },
    [flush],
  );
  useEffect(() => {
    if (tab === "History") void refreshRuns().catch((e) => fail(message(e)));
  }, [tab, refreshRuns]);
  async function action(kind: string, id = f.id) {
    wait(true);
    fail("");
    try {
      await flush();
      if (kind === "back") {
        back();
        return;
      }
      if (kind === "test") {
        trace([]);
        trace(
          (await call({ kind, graph: g, payload: JSON.parse(sample) })).logs,
        );
        return;
      }
      const r = await call(
        kind === "save"
          ? { ...f, kind, state: "Active", version: version.current }
          : { id, kind, version: version.current },
      );
      if (kind === "retry") {
        await refreshRuns();
        return;
      }
      version.current = r.version;
      const v = {
        ...f,
        state:
          kind === "save"
            ? ("Active" as const)
            : kind === "pause"
              ? ("Paused" as const)
              : f.state,
        connected:
          kind === "rotate" ? true : kind === "revoke" ? false : f.connected,
      };
      saved.current = latest.current = v;
      set(v);
      key(r.key || "");
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  const ports = (["next", "no"] as const).slice(
    0,
    n.type === "Condition" ? 2 : 1,
  );
  return (
    <section className="wf">
      <div className="wf-bar">
        <button
          aria-label="All workflows"
          disabled={busy}
          onClick={() => (!remote ? back() : action("back"))}
        >
          <ArrowLeft size={16} />
        </button>
        <input
          className="wf-name"
          aria-label="Workflow name"
          disabled={locked}
          maxLength={90}
          value={f.name}
          onChange={(e) => change({ ...f, name: e.target.value })}
        />
        <small role="status">
          {f.state} · {saving}
        </small>
        <button
          aria-label="Undo"
          disabled={!past.length || locked}
          onClick={() => {
            redo([g, ...future]);
            change({ ...f, graph: past.at(-1)! });
            undo(past.slice(0, -1));
          }}
        >
          <Undo2 size={16} />
        </button>
        <button
          aria-label="Redo"
          disabled={!future.length || locked}
          onClick={() => {
            undo([...past, g]);
            change({ ...f, graph: future[0] });
            redo(future.slice(1));
          }}
        >
          <Redo2 size={16} />
        </button>
        <button
          disabled={busy || !remote}
          className="primary"
          onClick={() => action(active ? "pause" : "save")}
        >
          {active ? <Pause size={15} /> : <Play size={15} />}
          {active ? "Pause" : "Activate"}
        </button>
      </div>
      {!remote && (
        <p role="alert">
          This workflow was deleted in another tab. Return to the library to
          view current workflows.
        </p>
      )}
      <div className="wf-tabs">
        {["Steps", "Test run", "History", "Connections"].map((t, i) => {
          const Icon = [Workflow, FlaskConical, History, Plug][i];
          return (
            <button key={t} aria-pressed={tab === t} onClick={() => show(t)}>
              <Icon size={15} />
              {t}
            </button>
          );
        })}
      </div>
      {error && (
        <p role="alert">
          {error}{" "}
          {saving === "Unsaved" && (
            <button onClick={() => flush().catch(() => {})}>Retry save</button>
          )}
        </p>
      )}
      <div className="wf-editor">
        <Canvas
          g={g}
          selected={n.id}
          select={(id) => {
            select(id);
            show("Steps");
          }}
          edit={edit}
          locked={locked}
        />
        <div className="wf-side">
          {tab === "Steps" ? (
            <>
              <label>
                Selected step
                <select value={n.id} onChange={(e) => select(e.target.value)}>
                  {g.nodes.map((v, i) => (
                    <option key={v.id} value={v.id}>
                      {i + 1} · {v.type}
                    </option>
                  ))}
                </select>
              </label>
              {active && (
                <small>
                  Pause to edit. Queued runs resume with their original steps.
                </small>
              )}
              <fieldset disabled={locked}>
                {n.type === "Trigger" ? (
                  <>
                    <label>
                      Start when
                      <select
                        value={g.trigger}
                        onChange={(e) =>
                          edit({
                            ...g,
                            trigger: e.target.value as Graph["trigger"],
                          })
                        }
                      >
                        {triggers.map((t) => (
                          <option key={t}>{t}</option>
                        ))}
                      </select>
                    </label>
                    {g.trigger === "Scheduled" && (
                      <label>
                        Run once · UTC
                        <input
                          type="datetime-local"
                          value={g.at?.slice(0, 16) || ""}
                          onChange={(e) =>
                            edit({
                              ...g,
                              at: e.target.value
                                ? new Date(e.target.value + "Z").toISOString()
                                : undefined,
                            })
                          }
                        />
                        <small>Inactive days conditions run per contact.</small>
                      </label>
                    )}
                    {g.trigger === "Webhook" && (
                      <small>Save and open Connections to issue a key.</small>
                    )}
                  </>
                ) : (
                  <>
                    {n.type === "Condition" && (
                      <>
                        <label>
                          Field
                          <select
                            value={n.field}
                            onChange={(e) =>
                              patch({ field: e.target.value as Step["field"] })
                            }
                          >
                            {fields.map((s) => (
                              <option key={s}>{s}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Compare
                          <select
                            value={n.op}
                            onChange={(e) =>
                              patch({ op: e.target.value as Step["op"] })
                            }
                          >
                            {["≥", "≤", "equals", "contains"].map((o) => (
                              <option key={o}>{o}</option>
                            ))}
                          </select>
                        </label>
                      </>
                    )}
                    {n.type === "n8n" && (
                      <MappingEditor
                        step={n}
                        patch={patch}
                        trigger={g.trigger}
                      />
                    )}
                    {n.type !== "Assign lead" && n.type !== "n8n" && (
                      <label>
                        {n.type === "Create contact"
                          ? "Full name"
                          : n.type === "Update contact"
                            ? "Set contact location"
                            : n.type === "Delay"
                              ? "Minutes"
                              : n.type === "HTTP GET"
                                ? "Approved HTTPS URL"
                                : n.type === "Create task"
                                  ? "Task title"
                                  : "Value"}
                        <input
                          value={n.value}
                          maxLength={500}
                          onChange={(e) => patch({ value: e.target.value })}
                        />
                      </label>
                    )}
                    {n.type === "Create contact" && (
                      <label>
                        Email (defaults to event email)
                        <input
                          type="email"
                          value={n.email}
                          onChange={(e) => patch({ email: e.target.value })}
                        />
                      </label>
                    )}
                    {[
                      "Create task",
                      "Notify",
                      "Assign lead",
                      "Create contact",
                    ].includes(n.type) && (
                      <label>
                        Team member
                        <select
                          value={n.member || ""}
                          onChange={(e) =>
                            patch({ member: e.target.value || undefined })
                          }
                        >
                          <option value="">Workflow activator</option>
                          {b.members.map((m) => (
                            <option key={m.uid} value={m.uid}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <small>
                      {n.type === "HTTP GET"
                        ? "Server allowlist only · text or HTML · no redirects"
                        : n.type === "Simulate message"
                          ? "Simulation only. Output appears in history."
                          : n.type === "Delay"
                            ? "Waiting runs survive restarts."
                            : "Insert {name}, {stage}, {message} or {score}."}
                    </small>
                  </>
                )}
                {ports.map((k) => (
                  <label key={k}>
                    {n.type === "Condition"
                      ? k === "no"
                        ? "No →"
                        : "Yes →"
                      : "Next step"}
                    <select
                      value={n[k] || ""}
                      onChange={(e) =>
                        patch({ [k]: e.target.value || undefined })
                      }
                    >
                      <option value="">End workflow</option>
                      {g.nodes.map((v, i) =>
                        i > 0 && v.id !== n.id ? (
                          <option key={v.id} value={v.id}>
                            {i + 1} · {v.type}
                          </option>
                        ) : null,
                      )}
                    </select>
                  </label>
                ))}
                {n.id !== "start" && (
                  <button
                    onClick={() => {
                      edit({
                        ...g,
                        nodes: g.nodes
                          .filter((s) => s.id !== n.id)
                          .map((s) => ({
                            ...s,
                            next: s.next === n.id ? undefined : s.next,
                            no: s.no === n.id ? undefined : s.no,
                          })),
                      });
                      select("start");
                    }}
                  >
                    Remove step
                  </button>
                )}
              </fieldset>
            </>
          ) : tab === "Test run" ? (
            <>
              <h3>Test run</h3>
              <small>
                Dry run · sample JSON only. No writes, waiting or network
                requests.
              </small>
              <textarea
                aria-label="Sample event"
                rows={6}
                value={sample}
                onChange={(e) => input(e.target.value)}
              />
              <button
                disabled={busy}
                className="primary"
                onClick={() => action("test")}
              >
                Run test
              </button>
              <ol>
                {logs.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ol>
            </>
          ) : tab === "History" ? (
            <>
              <h3>Execution history</h3>
              {!runs.length && <small>No recent runs for this workflow.</small>}
              {runs.map((r) => (
                <details key={r.id}>
                  <summary>
                    {r.state} ·{" "}
                    {new Date(r.created).toLocaleString("en-IN", {
                      timeZone: b.profile.zone,
                    })}
                  </summary>
                  <ol>
                    {r.logs.map((l, i) => (
                      <li key={i}>{l}</li>
                    ))}
                  </ol>
                  {r.state === "Failed" && (
                    <button
                      disabled={!active || busy}
                      onClick={() => action("retry", r.id)}
                    >
                      Retry failed step
                    </button>
                  )}
                  {r.state === "Queued" && (
                    <small>
                      Due{" "}
                      {new Date(r.due).toLocaleString("en-IN", {
                        timeZone: b.profile.zone,
                      })}
                    </small>
                  )}
                </details>
              ))}
            </>
          ) : (
            <>
              <h3>Inbound webhook</h3>
              {g.trigger !== "Webhook" ? (
                <small>
                  Select Webhook as the trigger to configure access.
                </small>
              ) : (
                <>
                  <code>POST {location.origin}/api/workflow</code>
                  <small>
                    Send JSON with Authorization: Bearer &lt;key&gt; and a
                    unique Idempotency-Key. Append ?test=1 for a dry run.
                  </small>
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (
                        !f.connected ||
                        confirm("Invalidate the previous key?")
                      )
                        action("rotate");
                    }}
                  >
                    {f.connected ? "Rotate" : "Generate"} key
                  </button>
                  {token && <code>Copy once · {token}</code>}
                  {f.connected && (
                    <button disabled={busy} onClick={() => action("revoke")}>
                      Revoke access
                    </button>
                  )}
                </>
              )}
              <h3>n8n · Webhooks</h3>
              <small>
                Manage the connection in Integrations. Add an n8n step to select
                a destination and preview fields.
              </small>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
