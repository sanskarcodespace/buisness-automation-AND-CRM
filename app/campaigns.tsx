"use client";
import {identityFetch} from "./lib/session-sync";
import { useState, useEffect, useCallback, useRef } from "react";
import {
  Plus,
  GripVertical,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  channels,
  fresh,
  fields,
  types,
  render,
  message,
  segment,
  mapping,
  type Snapshot,
  type Config,
  type Campaign,
  type Receipt,
} from "./lib/campaign-model";
import "./campaigns.css";

const starters = [
  [
    "Property launch",
    "Hi {{name}}, explore our new homes in {{location}}. Would you like the floor plan?",
  ],
  [
    "Site visit",
    "Hi {{name}}, your site visit is coming up. Reply to confirm a convenient time.",
  ],
  [
    "Clinic reminder",
    "Hello {{name}}, please confirm your upcoming appointment or request a different time.",
  ],
  [
    "Restaurant offer",
    "Dinner for two? Show this invitation for a complimentary dessert tonight.",
  ],
  [
    "Gym renewal",
    "Keep your routine going, {{name}}. Would you like to renew your membership?",
  ],
  [
    "Admissions",
    "Hi {{name}}, shall we send the course guide and application deadlines?",
  ],
  [
    "Abandoned cart",
    "Still deciding, {{name}}? Your cart is saved. Let us know if you have questions.",
  ],
  [
    "Salon appointment",
    "Hi {{name}}, your salon appointment is coming up. Reply to confirm your slot.",
  ],
  [
    "Re-engagement",
    "It’s been a while, {{name}}. Are you still interested in updates from us?",
  ],
];
const steps = ["Details", "Channel", "Audience", "Message", "Timing", "Review"];
const metrics = [
  "Sent",
  "Delivered",
  "Read",
  "Clicked",
  "Replied",
  "Failed",
  "Converted",
  "Revenue",
];
function stats(rows: Receipt[]) {
  const ok = rows.filter((x) => !x.result.failed);
  return [
    ok.length,
    ok.length,
    ok.filter((x) => x.result.read).length,
    ok.filter((x) => x.result.clicked).length,
    ok.filter((x) => x.result.replied).length,
    rows.length - ok.length,
    ok.filter((x) => x.result.revenue > 0).length,
    ok.reduce((s, x) => s + x.result.revenue, 0),
  ];
}
function download(data: unknown[][]) {
  const url = URL.createObjectURL(
    new Blob(
      [
        "\uFEFF" +
          data
            .map((row) =>
              row
                .map((x) => {
                  const v = String(x);
                  return (
                    '"' +
                    (/^[\s=+@-]/.test(v) ? "'" : "") +
                    v.replaceAll('"', '""') +
                    '"'
                  );
                })
                .join(","),
            )
            .join("\r\n"),
      ],
      { type: "text/csv" },
    ),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "relay-simulation.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function pick<T extends string>(
  label: string,
  value: T,
  list: readonly T[],
  fn: (v: T) => void,
) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => fn(e.target.value as T)}>
        {list.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
}
function input(
  label: string,
  value: string,
  fn: (s: string) => void,
  type = "text",
) {
  return (
    <label>
      {label}
      <input type={type} value={value} onChange={(e) => fn(e.target.value)} />
    </label>
  );
}
function flag(label: string, value: boolean, fn: (x: boolean) => void) {
  return (
    <label className="cmcheck">
      <input
        type="checkbox"
        checked={value}
        onChange={(e) => fn(e.target.checked)}
      />
      {label}
    </label>
  );
}
export default function Campaigns({
  org,
  role,
  zone,
}: {
  org: string;
  role: string;
  zone: string;
}) {
  const [data, set] = useState<Snapshot>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [notice, note] = useState(""),
    [tab, view] = useState("Campaigns"),
    [step, go] = useState(-1),
    [c, change] = useState(fresh),
    [edit, editing] = useState<Campaign>(),
    [search, find] = useState(""),
    [status, filter] = useState("All"),
    [channel, narrow] = useState("All"),
    [mobile, size] = useState(true),
    [month, shift] = useState(0),
    [metric, plot] = useState("Read"),
    [selected, focus] = useState(""),
    [term, lookup] = useState(""),
    [qa, lab] = useState(false),
    [variant, showB] = useState(false);
  const request = useRef<AbortController | null>(null),
    writing = useRef(false),
    revision = useRef(""),
    bus = useRef<BroadcastChannel | null>(null),
    drag = useRef(-1);
  const allowed = ["OWNER", "ADMIN", "MANAGER"].includes(role);
  const run = useCallback(
    async (kind = "read", extra: object = {}, silent = false) => {
      if (writing.current || (silent && request.current)) return;
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      writing.current = kind !== "read";
      if (!silent) {
        wait(true);
        note("");
      }
      try {
        const r = await identityFetch("/api/identity/campaigns", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            org,
            kind,
            ...extra,
            known: silent ? revision.current : undefined,
          }),
        });
        const result = await r.json();
        if (controller.signal.aborted || result.unchanged) return;
        if (!r.ok) throw Error(result.error || "Try again");
        const changed =
          revision.current && revision.current !== result.revision;
        revision.current = result.revision;
        set(result);
        if (kind !== "read" || changed) bus.current?.postMessage("changed");
        fail("");
        if (kind !== "read")
          note(kind === "launch" ? "Simulation queued" : "Changes saved");
        if (kind === "launch" || kind === "save") {
          go(-1);
          view("Campaigns");
          find("");
          filter("All");
          narrow("All");
        }
      } catch (e) {
        if (!controller.signal.aborted)
          fail(e instanceof Error ? e.message : "Request failed");
      } finally {
        if (request.current === controller) {
          request.current = null;
          writing.current = false;
          wait(false);
        }
      }
    },
    [org],
  );
  useEffect(() => {
    if (!allowed) return;
    const t = setTimeout(() => {
      lab(
        process.env.NODE_ENV === "development" &&
          new URLSearchParams(location.search).get("qa") === "campaign-tests",
      );
      void run();
    }, 0);
    return () => clearTimeout(t);
  }, [allowed, run]);
  useEffect(() => {
    if (!allowed) return;
    const channel =
      typeof BroadcastChannel === "undefined"
        ? null
        : new BroadcastChannel("relay:campaigns:" + org);
    bus.current = channel;
    const refresh = () => {
      if (!document.hidden) void run("read", {}, true);
    };
    const signal = () => void run("read", {}, true);
    channel?.addEventListener("message", signal);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    const timer = setInterval(refresh, 3500);
    return () => {
      clearInterval(timer);
      channel?.close();
      bus.current = null;
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
      request.current?.abort();
      request.current = null;
      writing.current = false;
    };
  }, [allowed, org, run]);
  if (!allowed)
    return (
      <p className="dp">Campaigns require owner, admin or manager access.</p>
    );
  if (!data)
    return (
      <div className="dp">
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button onClick={() => run()}>Retry</button>
          </>
        ) : (
          <p className="dskeleton">Loading campaigns…</p>
        )}
      </div>
    );
  const patch = (x: Partial<Config>) => change({ ...c, ...x });
  const start = (item?: Campaign) => {
    editing(item);
    change(item?.config || { ...fresh, qa, fast: qa });
    go(0);
    fail("");
    note("");
    showB(false);
  };
  const save = (kind: string) => {
    if (!c.name.trim()) {
      fail("Enter a campaign name");
      go(0);
      return;
    }
    void run(kind, { config: c, id: edit?.id, version: edit?.version });
  };
  const presets = (kind: string) => data.assets.filter((x) => x.kind === kind);
  const savePreset = (kind: string) => {
    const label = prompt("Save " + kind.toLowerCase() + " as")?.trim();
    if (
      label &&
      (!presets(kind).some((x) => x.name === label) ||
        confirm("Replace this preset?"))
    )
      void run(kind, { label, config: { ...c, name: c.name || label } });
  };
  const roster = c.qa ? data.samples : data.people,
    audience = segment(roster, c);
  const previewText = variant && c.variant ? c.variant : message(c);
  const preview = (
    <aside className="cmphone">
      <div className="cmrow">
        {["Mobile", "Desktop"].map((x, i) => (
          <button key={x} aria-pressed={mobile === !i} onClick={() => size(!i)}>
            {x}
          </button>
        ))}
      </div>
      <div className={mobile ? "cmdevice" : "cmdevice wide"}>
        <small>{c.channel} · Simulation</small>
        {variant && c.variant ? (
          <p>{audience[0] ? render(c.variant, audience[0]) : c.variant}</p>
        ) : (
          c.blocks.map((b, i) => (
            <div key={i}>
              {b.type === "Text" ? (
                <p>
                  {(audience[0] ? render(b.text, audience[0]) : b.text) ||
                    "Your message appears here"}
                </p>
              ) : (
                <div className="cmmedia">
                  {b.type} · {b.text}
                  <small>{b.url}</small>
                </div>
              )}
            </div>
          ))
        )}
      </div>
      {c.variant && flag("Preview B", variant, showB)}
      <small>
        {[...previewText].length} characters · {audience.length} eligible ·{" "}
        {c.language}
      </small>
      {c.follow.map((x, i) => (
        <p key={i}>
          +{x.after} {c.fast ? "sec" : "min"} · {x.when} · {x.text}
        </p>
      ))}
    </aside>
  );
  const move = (a: number, b: number) => {
    if (a < 0 || a === b) return;
    const blocks = c.blocks.slice();
    blocks.splice(b, 0, ...blocks.splice(a, 1));
    patch({ blocks });
  };
  const text = (s: string) =>
    patch({
      blocks: [...c.blocks, { type: "Text", text: s, url: "" }].filter(
        (b, i) => i || b.text || b.type !== "Text",
      ) as Config["blocks"],
    });
  const list = data.items.filter(
    (x) =>
      (status === "All" ? x.state !== "Archived" : x.state === status) &&
      (channel === "All" || x.config.channel === channel) &&
      x.config.name.toLowerCase().includes(search.toLowerCase()),
  );
  const rows = data.receipts.filter(
      (r) =>
        list.some((x) => x.id === r.campaign) &&
        (tab !== "Analytics" ||
          !list.some((x) => x.id === selected) ||
          r.campaign === selected),
    ),
    totals = stats(rows);
  const format = (d: string) =>
    new Date(d).toLocaleString("en-IN", {
      timeZone: zone,
      dateStyle: "medium",
      timeStyle: "short",
    });
  const date = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: zone });
  const now = new Date(date(new Date()) + "T12:00:00Z"),
    first = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + month, 1),
    );
  const cells = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const act = (item: Campaign, k: string) => {
    if (
      ["archive", "delete", "cancel"].includes(k) &&
      !confirm(
        k +
          " " +
          item.config.name +
          "?" +
          (k === "delete" ? " This permanently removes its results." : ""),
      )
    )
      return;
    void run(k, { id: item.id, version: item.version });
  };
  const buttons = (x: Campaign) => {
    const active = ["Running", "Scheduled"].includes(x.state);
    return (
      <div className="cmrow">
        {x.state === "Draft" && <button onClick={() => start(x)}>Edit</button>}
        {[
          ...(active
            ? [
                "pause",
                ...(x.config.qa && data.samples.length ? ["advance"] : []),
              ]
            : []),
          ...(x.state === "Paused" ? [x.issue ? "retry" : "resume"] : []),
          ...(active || x.state === "Paused" ? ["cancel"] : []),
          "duplicate",
          ...(x.state === "Archived"
            ? ["delete"]
            : !active && x.state !== "Paused"
              ? ["archive"]
              : []),
        ].map((k) => (
          <button key={k} onClick={() => act(x, k)}>
            {k[0].toUpperCase() + k.slice(1)}
          </button>
        ))}
      </div>
    );
  };
  const report = (name: string, rs: Receipt[]) => {
    const values = stats(rs);
    return (
      <div className="cmreport" key={name}>
        <strong>{name}</strong>
        {values.map((v, i) => (
          <span key={i}>
            <small>{metrics[i]}</small>
            {i === 7 ? "₹" : ""}
            {v}
          </span>
        ))}
        <span>
          <small>Conversion</small>
          {values[1] ? ((100 * values[6]) / values[1]).toFixed(1) + "%" : "—"}
        </span>
      </div>
    );
  };
  return (
    <section className="cm">
      <div className="cmrow split">
        <div>
          <small>OUTREACH　 /　 SIMULATION ONLY</small>
          <h2>
            {step < 0 ? "Campaigns" : edit ? "Edit campaign" : "New campaign"}
          </h2>
        </div>
        {step < 0 ? (
          <div className="cmrow">
            <button onClick={() => run()}>Refresh</button>
            <button className="cmprimary" onClick={() => start()}>
              <Plus size={16} />
              Create campaign
            </button>
          </div>
        ) : (
          <button
            onClick={() => {
              if (confirm("Discard unsaved changes?")) go(-1);
            }}
          >
            Close
          </button>
        )}
      </div>
      {error && (
        <p role="alert">
          {error} <button onClick={() => run()}>Refresh data</button>
        </p>
      )}
      <div role="status">{busy ? "Saving…" : notice}</div>
      <fieldset disabled={busy}>
        {step >= 0 ? (
          <>
            <div className="cmsteps">
              {steps.map((s, i) => (
                <button
                  key={s}
                  aria-current={step === i ? "step" : undefined}
                  disabled={i > step}
                  onClick={() => go(i)}
                >
                  {i + 1} · {s}
                </button>
              ))}
            </div>
            <div className={step >= 3 ? "cmcompose" : ""}>
              <article>
                <h3>{steps[step]}</h3>
                {step === 0 && (
                  <>
                    {input("Campaign name", c.name, (name) => patch({ name }))}
                    {input("Objective", c.objective, (objective) =>
                      patch({ objective }),
                    )}
                    {!!data.samples.length &&
                      flag(
                        "Development · synthetic contacts only",
                        c.qa,
                        (qa) => patch({ qa, fast: qa, fail: false }),
                      )}
                    <h4>Start with a playbook</h4>
                    <div className="cmtiles">
                      {starters.map(([name, body]) => (
                        <button
                          key={name}
                          aria-pressed={
                            c.objective === name && c.blocks[0]?.text === body
                          }
                          onClick={() =>
                            patch({
                              name: c.name || name,
                              objective: name,
                              blocks: [{ type: "Text", text: body, url: "" }],
                            })
                          }
                        >
                          {name}
                          <ArrowRight size={14} />
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {step === 1 && (
                  <>
                    <p>
                      No provider connected. All activity stays inside Relay.
                    </p>
                    <div className="cmtiles">
                      {channels.map((channel) => (
                        <button
                          key={channel}
                          aria-pressed={c.channel === channel}
                          onClick={() => patch({ channel })}
                        >
                          {channel} · Simulated
                        </button>
                      ))}
                    </div>
                    <p>
                      Instagram and Messenger require a matching CRM custom
                      field with the channel name. SMS supports text and links.
                      Only opted-in contacts with compatible preferences
                      qualify.
                    </p>
                  </>
                )}
                {step === 2 && (
                  <>
                    <div className="cmrow">
                      <strong>
                        {audience.length} of {roster.length} eligible
                      </strong>
                      <small>
                        {c.qa ? "Synthetic" : "CRM"} · consent and duplicate
                        checks applied
                      </small>
                    </div>
                    {pick("Match", c.any ? "OR" : "AND", ["AND", "OR"], (v) =>
                      patch({ any: v === "OR" }),
                    )}
                    {c.rules.map((r, i) => {
                      const setRule = (v: Partial<typeof r>) =>
                        patch({
                          rules: c.rules.map((x, j) =>
                            i === j ? { ...x, ...v } : x,
                          ),
                        });
                      return (
                        <div key={i} className="cmrow">
                          {pick("Field", r.field, fields, (field) =>
                            setRule({ field }),
                          )}
                          {r.field === "custom" &&
                            input("Key", r.key, (key) => setRule({ key }))}
                          {pick(
                            "Operator",
                            r.op,
                            ["equals", "contains", "≥", "≤"],
                            (op) => setRule({ op }),
                          )}
                          {input(
                            "Value",
                            r.value,
                            (value) => setRule({ value }),
                            r.field === "last" ? "date" : "text",
                          )}
                          <button
                            onClick={() =>
                              patch({
                                rules: c.rules.filter((_, j) => j !== i),
                              })
                            }
                          >
                            Remove
                          </button>
                        </div>
                      );
                    })}
                    <div className="cmrow">
                      <button
                        onClick={() =>
                          patch({
                            rules: [
                              ...c.rules,
                              {
                                field: "location",
                                key: "",
                                op: "contains",
                                value: "",
                              },
                            ],
                          })
                        }
                      >
                        + Filter
                      </button>
                      <button onClick={() => savePreset("Audience")}>
                        Save dynamic audience
                      </button>
                      {presets("Audience").map((a) => (
                        <button
                          key={a.name}
                          onClick={() =>
                            patch({ rules: a.data.rules, any: a.data.any })
                          }
                        >
                          {a.name}
                        </button>
                      ))}
                    </div>
                    <p>
                      Engagement counts inbound messages. Last uses the latest
                      Inbox activity. Recipients are captured at launch and
                      rechecked before every step.
                    </p>
                    {audience.slice(0, 20).map((p) => (
                      <div className="cmline" key={p.id}>
                        {p.name} · {p.stage} · {p.location}
                      </div>
                    ))}
                  </>
                )}
                {step === 3 && (
                  <>
                    {pick(
                      "Language",
                      c.language,
                      ["English", "Hindi", "Hinglish"],
                      (language) => patch({ language }),
                    )}
                    <div className="cmrow">
                      {presets("Template").map((a) => (
                        <button
                          key={a.name}
                          onClick={() =>
                            patch({
                              blocks: a.data.blocks,
                              language: a.data.language,
                              variant: a.data.variant,
                            })
                          }
                        >
                          {a.name}
                        </button>
                      ))}
                      <button onClick={() => savePreset("Template")}>
                        Save template
                      </button>
                      <button
                        onClick={() =>
                          text(
                            c.language === "Hindi"
                              ? "नमस्ते {{name}}, क्या आप " +
                                  c.objective +
                                  " के बारे में जानना चाहेंगे?"
                              : c.language === "Hinglish"
                                ? "Hi {{name}}, " +
                                  c.objective +
                                  " ki details chahiye?"
                                : "Hi {{name}}, interested in " +
                                  c.objective +
                                  "? Reply for details.",
                          )
                        }
                      >
                        Writing assistant · local fallback
                      </button>
                    </div>
                    {c.blocks.map((b, i) => {
                      const put = (v: Partial<typeof b>) =>
                        patch({
                          blocks: c.blocks.map((x, j) =>
                            j === i ? { ...x, ...v } : x,
                          ),
                        });
                      return (
                        <div
                          className="cmblock"
                          draggable
                          key={i}
                          onDragStart={() => (drag.current = i)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => move(drag.current, i)}
                          onDragEnd={() => (drag.current = -1)}
                        >
                          <div className="cmrow">
                            <GripVertical size={16} />
                            {b.type}
                            <button
                              aria-label="Move up"
                              disabled={!i}
                              onClick={() => move(i, i - 1)}
                            >
                              ↑
                            </button>
                            <button
                              aria-label="Move down"
                              disabled={i === c.blocks.length - 1}
                              onClick={() => move(i, i + 1)}
                            >
                              ↓
                            </button>
                            <button
                              onClick={() =>
                                patch({
                                  blocks: c.blocks.filter((_, j) => i !== j),
                                })
                              }
                            >
                              Remove
                            </button>
                          </div>
                          <textarea
                            aria-label={b.type + " content"}
                            value={b.text}
                            placeholder="Write a message or label"
                            onChange={(e) => put({ text: e.target.value })}
                          />
                          {b.type !== "Text" ? (
                            input("HTTPS URL", b.url, (url) => put({ url }))
                          ) : (
                            <div className="cmrow">
                              {[
                                "{{name}}",
                                "{{stage}}",
                                "{{location}}",
                                "{{score}}",
                                "👋",
                                "✨",
                              ].map((t) => (
                                <button
                                  key={t}
                                  onClick={() => put({ text: b.text + t })}
                                >
                                  {t}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                    <div className="cmrow">
                      {types.map((type) => (
                        <button
                          key={type}
                          disabled={
                            c.channel === "SMS" &&
                            type !== "Text" &&
                            type !== "Link"
                          }
                          onClick={() =>
                            patch({
                              blocks: [
                                ...c.blocks,
                                { type, text: "", url: "" },
                              ],
                            })
                          }
                        >
                          + {type}
                        </button>
                      ))}
                    </div>
                    {input(
                      "A/B · optional alternative B (stable 50/50 split)",
                      c.variant,
                      (variant) => patch({ variant }),
                    )}
                  </>
                )}
                {step === 4 && (
                  <>
                    {input(
                      "Start · browser time, blank for now",
                      c.start,
                      (start) => patch({ start }),
                      "datetime-local",
                    )}
                    <div className="cmrow">
                      {input(
                        "Cycles",
                        String(c.repeat),
                        (v) => patch({ repeat: +v }),
                        "number",
                      )}
                      {input(
                        c.fast ? "Interval × 5 sec" : "Days after sequence",
                        String(c.interval),
                        (v) => patch({ interval: +v }),
                        "number",
                      )}
                      {input(
                        "Per contact / 24 h",
                        String(c.limit),
                        (v) => patch({ limit: +v }),
                        "number",
                      )}
                    </div>
                    <p>Quiet hours · {zone} · 0–23, equal hours disable</p>
                    <div className="cmrow">
                      {input(
                        "From",
                        String(c.quiet),
                        (v) => patch({ quiet: +v }),
                        "number",
                      )}
                      {input(
                        "Until",
                        String(c.until),
                        (v) => patch({ until: +v }),
                        "number",
                      )}
                    </div>
                    {c.qa && (
                      <>
                        {flag("Accelerated clock", c.fast, (fast) =>
                          patch({ fast }),
                        )}
                        {flag(
                          "Fail next batch · retry manually",
                          c.fail,
                          (fail) => patch({ fail }),
                        )}
                      </>
                    )}
                    <h4>Sequence · stops on reply or opt-out</h4>
                    {c.follow.map((x, i) => {
                      const update = (v: Partial<typeof x>) =>
                        patch({
                          follow: c.follow.map((f, j) =>
                            j === i ? { ...f, ...v } : f,
                          ),
                        });
                      return (
                        <div className="cmblock" key={i}>
                          {input(
                            c.fast ? "Delay seconds" : "Delay minutes",
                            String(x.after),
                            (v) => update({ after: +v }),
                            "number",
                          )}
                          {pick(
                            "Previous step",
                            x.when,
                            [
                              "Always",
                              "Read",
                              "Unread",
                              "Clicked",
                              "Not clicked",
                            ],
                            (when) => update({ when }),
                          )}
                          {input("Follow-up", x.text, (text) =>
                            update({ text }),
                          )}
                          <button
                            onClick={() =>
                              patch({
                                follow: c.follow.filter((_, j) => j !== i),
                              })
                            }
                          >
                            Remove
                          </button>
                        </div>
                      );
                    })}
                    <button
                      onClick={() =>
                        patch({
                          follow: [
                            ...c.follow,
                            { text: "", after: 5, when: "Always" },
                          ],
                        })
                      }
                    >
                      + Add follow-up
                    </button>
                  </>
                )}
                {step === 5 && (
                  <>
                    <h3>{c.name}</h3>
                    <p>
                      {c.objective} · {c.channel} · {c.language}
                    </p>
                    <p>
                      {audience.length} eligible {c.qa ? "sample" : "CRM"}{" "}
                      contacts · {c.repeat} cycle(s)
                    </p>
                    <p>
                      {c.start
                        ? format(c.start) + " " + zone
                        : "Immediate simulation"}{" "}
                      · Limit {c.limit} per day
                    </p>
                    <p>No external messages or customer data will be sent.</p>
                  </>
                )}
              </article>
              {step >= 3 && preview}
            </div>
            <div className="cmrow split cmfoot">
              <button onClick={() => save("save")}>Save draft</button>
              <div className="cmrow">
                {step > 0 && <button onClick={() => go(step - 1)}>Back</button>}
                <button
                  className="cmprimary"
                  disabled={!c.name.trim() || (step === 5 && !audience.length)}
                  onClick={() => {
                    if (step < 5) go(step + 1);
                    else if (
                      confirm(
                        "Confirm local simulation for " +
                          audience.length +
                          " contacts?",
                      )
                    )
                      save("launch");
                  }}
                >
                  {step === 5 ? "Confirm simulation" : "Continue"}
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            <nav className="cmrow">
              {["Campaigns", "Calendar", "Analytics", "Consent"].map((x) => (
                <button
                  key={x}
                  aria-pressed={tab === x}
                  onClick={() => {
                    view(x);
                    focus("");
                  }}
                >
                  {x}
                </button>
              ))}
            </nav>
            {data.samples.length > 0 &&
              flag(
                "Development lab · start new campaigns with 18 sample contacts",
                qa,
                lab,
              )}
            {process.env.NODE_ENV === "development" &&
              qa &&
              role !== "MANAGER" && (
                <article>
                  <h3>Workflow test · campaign.completed</h3>
                  <p>
                    Queue up to ten sample contacts and a dedicated
                    simulation-only workflow. No CRM recipients or external
                    delivery.
                  </p>
                  <button onClick={() => run("workflowTest")}>
                    Run synthetic completion test
                  </button>
                  <div aria-live="polite">
                    {data.proofs.map((p) => (
                      <div key={p.id} className="cmline">
                        <strong>{p.name}</strong>Campaign · {p.campaign} /
                        Workflow · {p.state || "Awaiting completion"}
                        <small>{p.logs?.join(" → ")}</small>
                      </div>
                    ))}
                  </div>
                </article>
              )}
            {tab === "Consent" ? (
              <article>
                <h3>Subscription preferences</h3>
                <p>
                  Unsubscribe suppresses all campaigns. Removing suppression
                  never overrides CRM consent, contact restrictions or Inbox
                  STOP requests.
                </p>
                {input("Find a contact", term, lookup)}
                {[...data.people, ...(qa ? data.samples : [])]
                  .filter((x) =>
                    x.name.toLowerCase().includes(term.toLowerCase()),
                  )
                  .map((p) => {
                    const muted = presets("Mute").some((x) => x.name === p.id);
                    return (
                      <div key={p.id} className="cmrow split cmline">
                        <span>
                          {p.name} · {p.consent} · {p.preference}
                          {p.blocked ? " · Suppressed" : ""}
                        </span>
                        <button
                          onClick={() => {
                            if (
                              confirm("Change suppression for " + p.name + "?")
                            )
                              void run(muted ? "unmute" : "mute", { id: p.id });
                          }}
                        >
                          {muted ? "Remove suppression" : "Unsubscribe"}
                        </button>
                      </div>
                    );
                  })}
                {!data.people.length && !qa && (
                  <p>Add CRM contacts to manage campaign consent.</p>
                )}
              </article>
            ) : (
              <>
                <div className="cmrow">
                  {input(
                    "Search campaigns",
                    search,
                    (s) => {
                      find(s);
                      focus("");
                    },
                    "search",
                  )}
                  {pick(
                    "State",
                    status,
                    [
                      "All",
                      "Draft",
                      "Scheduled",
                      "Running",
                      "Paused",
                      "Completed",
                      "Cancelled",
                      "Archived",
                    ],
                    (s) => {
                      filter(s);
                      focus("");
                    },
                  )}
                  {pick("Channel", channel, ["All", ...channels], (s) => {
                    narrow(s);
                    focus("");
                  })}
                </div>
                {tab !== "Calendar" && (
                  <div className="cmstats">
                    {[0, 2, 4, 7].map((i) => (
                      <button
                        key={i}
                        onClick={() => {
                          plot(metrics[i]);
                          view("Analytics");
                        }}
                      >
                        <small>{metrics[i]} · simulated</small>
                        <strong>
                          {i === 7 ? "₹" : ""}
                          {totals[i].toLocaleString("en-IN")}
                        </strong>
                      </button>
                    ))}
                  </div>
                )}
                {tab === "Calendar" ? (
                  <article>
                    <div className="cmrow split">
                      <h3>
                        {first.toLocaleString("en-IN", {
                          month: "long",
                          year: "numeric",
                          timeZone: "UTC",
                        })}{" "}
                        · {zone}
                      </h3>
                      <div className="cmrow">
                        <button
                          aria-label="Previous month"
                          onClick={() => shift(month - 1)}
                        >
                          <ChevronLeft size={16} />
                        </button>
                        <button onClick={() => shift(0)}>Today</button>
                        <button
                          aria-label="Next month"
                          onClick={() => shift(month + 1)}
                        >
                          <ChevronRight size={16} />
                        </button>
                      </div>
                    </div>
                    <p>Next scheduled batches</p>
                    <div className="cmcal">
                      {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((x) => (
                        <small key={x}>{x}</small>
                      ))}
                      {Array.from({ length: first.getUTCDay() }, (_, i) => (
                        <span key={i} />
                      ))}
                      {Array.from({ length: cells }, (_, i) => {
                        const day = new Date(first.getTime() + i * 86400000)
                          .toISOString()
                          .slice(0, 10);
                        return (
                          <div
                            key={day}
                            className={
                              day === now.toISOString().slice(0, 10)
                                ? "cmtoday"
                                : ""
                            }
                          >
                            {i + 1}
                            {list
                              .filter(
                                (x) =>
                                  x.due &&
                                  date(new Date(x.due)) === day &&
                                  ["Running", "Paused", "Scheduled"].includes(
                                    x.state,
                                  ),
                              )
                              .map((x) => (
                                <button
                                  key={x.id}
                                  title={x.config.name}
                                  onClick={() => {
                                    find(x.config.name);
                                    view("Campaigns");
                                  }}
                                >
                                  {x.config.name}
                                </button>
                              ))}
                          </div>
                        );
                      })}
                    </div>
                  </article>
                ) : tab === "Campaigns" ? (
                  <article>
                    <div className="cmrow split">
                      <h3>Campaign library · {list.length}</h3>
                      <small>{zone}</small>
                    </div>
                    {!list.length && (
                      <p>
                        No matching campaigns. Start with a playbook or adjust
                        your filters.
                      </p>
                    )}
                    {list.map((x) => (
                      <div key={x.id} className="cmline">
                        <div className="cmrow split">
                          <div>
                            <strong>{x.config.name}</strong>
                            <small>
                              {x.config.channel} ·{" "}
                              {x.config.qa ? "Samples" : "CRM"} ·{" "}
                              {x.config.objective}
                            </small>
                          </div>
                          <span className="cmpill">{x.state}</span>
                          <small>
                            {x.due &&
                            ["Running", "Scheduled", "Paused"].includes(x.state)
                              ? format(x.due)
                              : ""}
                          </small>
                          <button
                            onClick={() => {
                              focus(x.id);
                              view("Analytics");
                            }}
                          >
                            {
                              data.receipts.filter(
                                (r) => r.campaign === x.id && !r.result.failed,
                              ).length
                            }{" "}
                            sent ↗
                          </button>
                        </div>
                        {x.issue && <p role="alert">{x.issue}</p>}
                        {buttons(x)}
                      </div>
                    ))}
                  </article>
                ) : (
                  <>
                    <article>
                      <div className="cmrow split">
                        <h3>Performance · simulation</h3>
                        <button
                          onClick={() =>
                            download([
                              [
                                "Simulated campaign",
                                "Channel",
                                "Time",
                                "Variant",
                                "Step",
                                ...metrics,
                              ],
                              ...rows.map((r) => [
                                data.items.find((x) => x.id === r.campaign)
                                  ?.config.name,
                                r.result.channel,
                                r.created,
                                r.result.arm,
                                r.step + 1,
                                ...stats([r]),
                              ]),
                            ])
                          }
                        >
                          Export CSV
                        </button>
                      </div>
                      <label>
                        Compare or inspect
                        <select
                          value={selected}
                          onChange={(e) => focus(e.target.value)}
                        >
                          <option value="">All matching campaigns</option>
                          {list.map((x) => (
                            <option value={x.id} key={x.id}>
                              {x.config.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      {!rows.length ? (
                        <p>No simulated deliveries for this selection.</p>
                      ) : (
                        <>
                          <p>
                            Simulated outcomes only. Successful sends count as
                            delivered. Conversions model a ₹500 purchase on a
                            subset of clicks. Rate = converted deliveries /
                            delivered.
                          </p>
                          <div className="cmchart">
                            {metrics.slice(0, 7).map((m, i) => (
                              <button
                                key={m}
                                aria-pressed={m === metric}
                                title={m + " · " + totals[i]}
                                onClick={() => plot(m)}
                              >
                                <strong>{totals[i]}</strong>
                                <i
                                  style={{
                                    height:
                                      4 +
                                      (104 * totals[i]) /
                                        Math.max(1, totals[0] + totals[5]),
                                  }}
                                />
                                {m}
                              </button>
                            ))}
                          </div>
                          {pick("Compare by", metric, metrics, plot)}
                          {list
                            .filter((x) => !selected || selected === x.id)
                            .map((x) => {
                              const rs = rows.filter(
                                  (r) => r.campaign === x.id,
                                ),
                                v = stats(rs)[metrics.indexOf(metric)];
                              return (
                                <div key={x.id} className="cmline">
                                  <strong>
                                    {x.config.name} · {v}
                                  </strong>
                                  <div
                                    className="cmbar"
                                    style={{
                                      width:
                                        (100 * v) /
                                          Math.max(
                                            1,
                                            totals[metrics.indexOf(metric)],
                                          ) +
                                        "%",
                                    }}
                                  />
                                  {report("Summary", rs)}
                                </div>
                              );
                            })}
                          <h4>Engagement by stage and variant</h4>
                          {[
                            ...new Set(
                              rows.map(
                                (r) => r.result.stage + " · " + r.result.arm,
                              ),
                            ),
                          ].map((g) =>
                            report(
                              g,
                              rows.filter(
                                (r) =>
                                  r.result.stage + " · " + r.result.arm === g,
                              ),
                            ),
                          )}
                          <details>
                            <summary>Simulated delivery history</summary>
                            {rows.map((r) => (
                              <p
                                key={[
                                  r.campaign,
                                  r.recipient,
                                  r.cycle,
                                  r.step,
                                ].join(":")}
                              >
                                {format(r.created)} · {r.result.arm} ·{" "}
                                {r.result.failed
                                  ? "Failed"
                                  : r.result.replied
                                    ? "Replied"
                                    : r.result.clicked
                                      ? "Clicked"
                                      : r.result.read
                                        ? "Read"
                                        : "Delivered"}{" "}
                                · {r.result.body}
                              </p>
                            ))}
                          </details>
                        </>
                      )}
                    </article>
                    <article>
                      <details>
                        <summary>Automation event · local only</summary>
                        <p>
                          Campaign completed triggers internal notifications,
                          conditions, delays and simulated messages for CRM
                          simulations. Sample campaigns skip workflows. n8n
                          delivery is disabled.
                        </p>
                        <code>
                          {mapping.event} · {mapping.fields.join(", ")}
                        </code>
                      </details>
                    </article>
                  </>
                )}
              </>
            )}
          </>
        )}
      </fieldset>
    </section>
  );
}
