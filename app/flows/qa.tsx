"use client";
import { useEffect, useState } from "react";
import { node, type Run } from "../lib/flow-model";
import { message } from "../identity-client";

type Mode = "Webhook" | "Duplicate" | "Retry" | "Scheduled";
type Test = { id: string; label: string; receipt: string; at?: string };
type Props = {
  call: (
    change: object,
  ) => Promise<{
    id: string;
    key: string;
    version: number;
    runs: Run[];
    flows: { id: string; version: number; state: string }[];
  }>;
  refresh: () => Promise<void>;
  zone: string;
};

export default function WorkflowTests({ call, refresh, zone }: Props) {
  const [tests, setTests] = useState<Test[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [delay, seconds] = useState(15);
  useEffect(() => {
    if (!tests.length) return;
    let live = true,
      pending = false;
    async function read() {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const data = await call({ kind: "runs" });
        if (live) setRuns(data.runs);
      } catch (e) {
        if (live) fail(message(e));
      } finally {
        pending = false;
      }
    }
    void read();
    const timer = setInterval(read, 3000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [call, tests]);

  async function run(action: () => Promise<void>) {
    wait(true);
    fail("");
    try {
      await action();
      await refresh();
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }

  async function start(mode: Mode, now: number) {
    const event = crypto.randomUUID();
    const label = "QA · " + mode + " · " + event.slice(0, 6);
    const scheduled = mode === "Scheduled";
    const at = scheduled
      ? new Date(now + delay * 1000).toISOString()
      : undefined;
    const step = mode === "Retry" ? "qa-fail-once" : "notify";
    const graph = {
      trigger: scheduled ? "Scheduled" : "Webhook",
      at,
      nodes: [
        node.parse({ id: "start", type: "Trigger", next: step, x: 40, y: 80 }),
        node.parse({ id: step, type: "Notify", value: label, x: 290, y: 80 }),
      ],
    };
    const { id, version } = await call({
      kind: "save",
      name: label,
      state: "Active",
      graph,
    });
    const record = (receipt: string) =>
      setTests((prev) => [{ id, label, receipt, at }, ...prev]);
    if (scheduled) {
      record("Scheduled once");
      return;
    }
    const issued = await call({ kind: "rotate", id, version });
    async function fire() {
      const res = await fetch("/api/workflow", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + issued.key,
          "Idempotency-Key": event,
        },
        body: JSON.stringify({ message: label }),
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error || "Webhook failed");
      return data.queued;
    }
    try {
      if (!(await fire())) throw Error("First delivery was not queued.");
      if (mode === "Duplicate") {
        if (await fire()) throw Error("Unexpected duplicate execution.");
        record("Two deliveries · second suppressed");
      } else
        record(
          mode === "Retry"
            ? "Queued · first notification will fail once"
            : "Webhook accepted",
        );
    } finally {
      await call({ kind: "revoke", id, version: issued.version });
    }
  }

  return (
    <div className="wf-side" style={{ maxHeight: "none" }}>
      <h3>Workflow tests · Local development</h3>
      <p>
        Each test creates an active QA workflow and sends one internal
        notification on success. Webhook keys are revoked after delivery. Retry
        injects one local failure. No external requests.
      </p>
      <div className="wf-bar">
        {(["Webhook", "Duplicate", "Retry"] as const).map((m) => (
          <button key={m} disabled={busy} onClick={() => run(() => start(m, Date.now()))}>
            {m === "Webhook"
              ? "Send webhook"
              : m === "Retry"
                ? "Trigger failure"
                : "Send duplicate"}
          </button>
        ))}
        <select
          aria-label="Schedule delay"
          value={delay}
          onChange={(e) => seconds(Number(e.target.value))}
        >
          {[15, 30, 60].map((v) => (
            <option value={v} key={v}>
              In {v} seconds
            </option>
          ))}
        </select>
        <button
          className="primary"
          disabled={busy}
          onClick={() => run(() => start("Scheduled", Date.now()))}
        >
          Schedule once
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <div aria-live="polite">
        {tests.map((t) => {
          const matches = runs.filter((r) => r.flow === t.id);
          return (
            <article key={t.id}>
              <div style={{ flex: 1 }}>
                <strong>{t.label}</strong>
                <small>
                  {t.receipt}{" "}
                  {t.at &&
                    new Date(t.at).toLocaleString("en-IN", {
                      timeZone: zone,
                    })}{" "}
                  · {matches.length} {matches.length === 1 ? "run" : "runs"}
                </small>
                {matches.map((r) => (
                  <div key={r.id}>
                    <b>{r.state}</b> · {r.logs.join(" → ")}
                    {r.state === "Failed" && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            await call({ kind: "retry", id: r.id });
                            setRuns((await call({ kind: "runs" })).runs);
                          })
                        }
                      >
                        Retry failed step
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    if (
                      !confirm("Delete this QA workflow and its run history?")
                    )
                      return;
                    const { flows } = await call({ kind: "list" });
                    const f = flows.find((v) => v.id === t.id);
                    if (f) {
                      const version =
                        f.state === "Active"
                          ? (
                              await call({
                                kind: "pause",
                                id: t.id,
                                version: f.version,
                              })
                            ).version
                          : f.version;
                      await call({ kind: "delete", id: t.id, version });
                    }
                    setTests((prev) => prev.filter((v) => v.id !== t.id));
                  })
                }
              >
                Remove test
              </button>
            </article>
          );
        })}
      </div>
    </div>
  );
}
