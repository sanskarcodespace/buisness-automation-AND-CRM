"use client";
import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";
import {
  GripVertical,
  ArrowLeft,
  ArrowRight,
  Sparkles,
  RefreshCw,
} from "lucide-react";
import { localDay, shift } from "./lib/board-model";
import {
  bounds,
  defaults,
  groups,
  filters,
  dimensions,
  config,
  mode,
  select,
  measure,
  summary,
  breakdown,
  relevant,
  type Fact,
  type Settings,
} from "./lib/insight-model";
import "./insights.css";
type Totals = Record<string, number | null>;
type Row = { name: string } & Record<string, string | number | null>;
type Report = {
  id: string;
  name: string;
  config: Settings;
  due: string | null;
  snapshot?: {
    at: string;
    start: string;
    end: string;
    totals: Totals;
    groups: Row[];
  };
};
type Data = {
  day: string;
  rows: Fact[];
  connection: string;
  reports: Report[];
  revision: string;
};
const fmt = (m: string, n: number | null) =>
  n == null
    ? "—"
    : (m.includes("₹") ? "₹" : "") +
      n.toLocaleString("en-IN", { maximumFractionDigits: 2 }) +
      (m.includes("%") ? "%" : "");
function growth(v: number | null, p: number | null) {
  return p && v != null ? ((v - p) * 100) / Math.abs(p) : null;
}
function download(matrix: (string | number | null)[][], excel: boolean) {
  const escape = (v: string) =>
    v
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
  const text = excel
    ? '<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Relay"><Table>' +
      matrix
        .map(
          (row) =>
            "<Row>" +
            row
              .map(
                (v) =>
                  '<Cell><Data ss:Type="' +
                  (typeof v === "number" ? "Number" : "String") +
                  '">' +
                  escape(String(v ?? "")) +
                  "</Data></Cell>",
              )
              .join("") +
            "</Row>",
        )
        .join("") +
      "</Table></Worksheet></Workbook>"
    : "\ufeff" +
      matrix
        .map((row) =>
          row
            .map(
              (v) =>
                '"' +
                (typeof v === "string" && /^\s*[=+@-]/.test(v) ? "'" : "") +
                String(v ?? "").replaceAll('"', '""') +
                '"',
            )
            .join(","),
        )
        .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([text], {
      type: excel ? "application/vnd.ms-excel" : "text/csv;charset=utf-8",
    }),
  );
  a.download = "Relay-report." + (excel ? "xml" : "csv");
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function insight(
  question: string,
  lang: string,
  current: Fact[],
  prior: Fact[],
  c: Settings,
) {
  const q = question.toLowerCase(),
    hi = lang === "हिन्दी",
    hing = lang === "Hinglish";
  const metric =
    Object.values(groups)
      .flat()
      .find((m) => m === question) ||
    Object.values(groups)
      .flat()
      .sort((a, b) => b.length - a.length)
      .find((m) => q.includes(m.toLowerCase().replace(/ [%₹]$/, ""))) ||
    (/बिक्री|कमाई|aamdani|sales|revenue/.test(q)
      ? "Revenue ₹"
      : /लीड|lead/.test(q)
        ? "Leads"
        : /रूपांतरण|convert|conversion|कन्वर्जन/.test(q)
          ? "Conversion %"
          : /चैट|chat|बातचीत/.test(q)
            ? "Conversations"
            : /workflow|कार्यप्रवाह/.test(q)
              ? "Runs"
              : /ट्रेंड|trend|बदलाव/.test(q) || !q
                ? c.metrics[0]
                : null);
  if (!metric)
    return hi
      ? "कोई उपलब्ध मेट्रिक चुनें।"
      : hing
        ? "Available metric chunein."
        : "Ask about a listed metric or trend.";
  const a = measure(current, metric, c),
    b = measure(prior, metric, c),
    g = growth(a, b);
  if (!current.some((r) => relevant(r, metric)))
    return hi
      ? "इस अवधि में डेटा नहीं है।"
      : hing
        ? "Is period mein data nahi hai."
        : "No matching observations in this period.";
  const prefix =
    metric +
    " · " +
    fmt(metric, a) +
    " · " +
    (hi ? "पिछली अवधि" : hing ? "Pichhli period" : "Previous") +
    " " +
    fmt(metric, b) +
    (g == null ? "" : " · " + g.toFixed(1) + "%");
  const alert =
    g != null && Math.abs(g) >= 20
      ? hi
        ? " · बड़ा बदलाव"
        : hing
          ? " · Bada change"
          : " · Unusual shift (≥20%)"
      : "";
  const trend =
    metric === "Conversion %" && g != null && g < 0
      ? measure(current, "Converted", c)! < measure(prior, "Converted", c)!
        ? hi
          ? " · कम लीड बदलीं। अधूरी डील जाँचें।"
          : hing
            ? " · Kam conversions. Open deals check karein."
            : " · Fewer leads converted. Review open proposals and overdue follow-ups."
        : hi
          ? " · लीड की वृद्धि तेज़ थी। नए स्रोत जाँचें।"
          : hing
            ? " · Leads zyada tezi se badhi. Naye sources dekhein."
            : " · Lead volume grew faster than wins. Review the mix of acquisition sources."
      : "";
  const ratio =
    metric === "Conversion %"
      ? " · " +
        [prior, current]
          .map(
            (rs) =>
              measure(rs, "Converted", c) + " / " + measure(rs, "Leads", c),
          )
          .join(" → ")
      : "";
  return (
    prefix +
    alert +
    ratio +
    trend +
    " · " +
    (hi
      ? "स्रोत और चरण की तुलना करें। कारण प्रमाणित नहीं है।"
      : hing
        ? "Source aur stage compare karein. Cause confirm nahi hai."
        : "Compare sources and stages before attributing a cause.")
  );
}
export default function Insights({
  org,
  zone,
  reportsPage,
}: {
  org: string;
  zone: string;
  reportsPage: boolean;
}) {
  const [remove, confirmRemoval] = useState("");
  const [data, setData] = useState<Data>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [fixture, setFixture] = useState<Fact[]>(),
    [c, set] = useState(() => defaults(localDay(zone))),
    [name, setName] = useState("Monthly performance"),
    [id, setId] = useState(""),
    [metric, pick] = useState(""),
    [detail, drill] = useState<{ metric: string; key?: string }>(),
    [lang, language] = useState("English"),
    [question, ask] = useState(""),
    [open, toggle] = useState(false);
  const version = useRef(""),
    pending = useRef(false),
    channel = useRef<BroadcastChannel | null>(null),
    dirty = useRef(false),
    queued = useRef<(() => void) | null>(null),
    drag = useRef(""),
    dialog = useRef<HTMLDialogElement>(null);
  const run = useCallback(
    async (kind = "read", extra: object = {}) => {
      if (pending.current) {
        if (kind === "read") dirty.current = true;
        else if (!queued.current) {
          setBusy(true);
          queued.current = () => void run(kind, extra);
        }
        return;
      }
      pending.current = true;
      if (kind !== "read") setBusy(true);
      try {
        const response = await fetch("/api/identity/insights", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            org,
            kind,
            ...extra,
            known: kind === "read" ? version.current : undefined,
          }),
        });
        const result = await response.json();
        if (!response.ok) throw Error(result.error || "Unable to load reports");
        setError("");
        if (kind === "fixture") {
          setFixture(result.rows);
          set({
            ...defaults(result.day),
            period: "7 days",
            metrics: ["Leads", "Converted", "Conversion %", "Revenue ₹"],
          });
          pick("");
          setId("");
          return;
        }
        if (result.rows) {
          version.current = result.revision;
          setData(result);
        }
        if (kind !== "read") {
          setNotice(
            kind === "generate"
              ? "Snapshot ready · email simulated"
              : kind === "delete"
                ? "Report deleted"
                : "Report saved",
          );
          channel.current?.postMessage("refresh");
          if (kind === "delete" || kind === "save") setId("");
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Please retry");
      } finally {
        pending.current = false;
        setBusy(false);
        if (queued.current) {
          const next = queued.current;
          queued.current = null;
          next();
        } else if (dirty.current) {
          dirty.current = false;
          queueMicrotask(() => void run());
        }
      }
    },
    [org],
  );
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) void run();
    };
    const bc =
      typeof BroadcastChannel === "function"
        ? new BroadcastChannel("relay-reports-" + org)
        : null;
    channel.current = bc;
    if (bc) bc.onmessage = refresh;
    const timer = setInterval(refresh, 6500);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    let active = true;
    void run().then(() => {
      if (
        active &&
        process.env.NODE_ENV === "development" &&
        new URLSearchParams(location.search).get("qa") === "analytics-tests"
      )
        void run("fixture");
    });
    return () => {
      active = false;
      clearInterval(timer);
      bc?.close();
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [org, run]);
  const valid = config.safeParse(c).success;
  const chart = c.metrics.includes(metric) ? metric : c.metrics[0];
  const view = useMemo(() => {
    if (!data || !valid) return null;
    const rows = (fixture || data.rows).filter((r) => mode(r) === c.mode);
    const { current, prior } = select(rows, c, data.day);
    return {
      rows,
      current,
      prior,
      now: summary(current, c),
      before: summary(prior, c),
      table: breakdown(current, c) as Row[],
      previous: new Map((breakdown(prior, c) as Row[]).map((r) => [r.name, r])),
    };
  }, [data, fixture, c, valid]);
  const patch = (p: Partial<Settings>) => set({ ...c, ...p });
  const button = (label: string, fn: () => void, disabled = false) => (
    <button
      type="button"
      className="dbtn"
      disabled={disabled || busy}
      onClick={fn}
    >
      {label}
    </button>
  );
  const retry = error && (
    <div role="alert">
      {error} {button("Retry", () => void run())}
    </div>
  );
  if (!data)
    return retry || <p className="dskeleton">Gathering workspace data…</p>;
  const day = data.day,
    range = valid ? bounds(c, day) : null,
    stamp = (s: string) =>
      new Date(s).toLocaleString("en-IN", { timeZone: zone });
  const move = (m: string, to: number) => {
    if (!c.metrics.includes(m)) return;
    const arr = c.metrics.filter((x) => x !== m);
    arr.splice(to, 0, m);
    patch({ metrics: arr });
  };
  const show = (m: string, key?: string) => {
    drill({ metric: m, key });
    dialog.current?.showModal();
  };
  const exportRows = (
    excel: boolean,
    settings: Settings,
    totals: Totals,
    rows: Row[],
    period: string,
  ) =>
    download(
      [
        ["Relay", fixture ? "Synthetic QA" : settings.mode, period, zone],
        [settings.dimension, ...settings.metrics],
        ["Total", ...settings.metrics.map((m) => totals[m])],
        ...rows.map((r) => [r.name, ...settings.metrics.map((m) => r[m])]),
      ],
      excel,
    );
  const changeMode = (mode: Settings["mode"]) => {
    setFixture(undefined);
    setId("");
    set({
      ...defaults(day),
      mode,
      ...(mode === "Workspace"
        ? {}
        : { metrics: groups.Campaigns.slice(0, 4), dimension: "Campaign" }),
    });
  };
  const recordRows =
    detail && view
      ? view.current.filter(
          (r) =>
            relevant(r, detail.metric) &&
            (!detail.key || (r[c.dimension] || "Unassigned") === detail.key),
        )
      : [];
  return (
    <section className="bi">
      {retry}
      <div className="birow tools">
        {(["Workspace", "Simulation", "QA samples"] as const).map((x) => (
          <button
            key={x}
            className="dbtn"
            aria-pressed={!fixture && x === c.mode}
            onClick={() => changeMode(x)}
          >
            {x}
          </button>
        ))}
        {process.env.NODE_ENV === "development" &&
          button("Boundary & sync QA", () => void run("fixture"))}
        <button
          className="dbtn"
          aria-label="Check for updates"
          onClick={() => void run()}
        >
          <RefreshCw size={15} />
        </button>
      </div>
      {fixture && (
        <p className="dp">
          Synthetic fixture only · Last 7 days: 12 leads, 3 converted (25%),
          ₹30,000 won. Today: 6 leads, 2 converted. Yesterday: 6 leads, 1
          converted. Local midnight · {zone}. Open Reports in another tab and
          save a workspace report to check library sync. Saved reports:{" "}
          {data.reports.length} · revision {data.revision.slice(0, 8)}.{" "}
          {button("Exit fixture", () => changeMode("Workspace"))}
        </p>
      )}
      {!fixture && (reportsPage || open) && (
        <div className="dp">
          <h3>Report library · {data.reports.length}</h3>
          <div className="birow tools">
            <input
              aria-label="Report name"
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
            />
            <label>
              Schedule{" "}
              <select
                value={c.schedule}
                onChange={(e) =>
                  patch({ schedule: e.target.value as Settings["schedule"] })
                }
              >
                {["Off", "Daily", "Weekly"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            {button(
              id ? "Update report" : "Save report",
              () => void run("save", { name, id: id || undefined, config: c }),
              !name.trim() || !valid,
            )}
            {button("New report", () => {
              setId("");
              setName("Untitled report");
              set(defaults(day));
            })}
          </div>
          <small>
            Private · email simulated only · schedules start from save time.
            Updating replaces the latest snapshot.
          </small>
          {data.reports.map((r) => (
            <div className="birow report" key={r.id}>
              <div>
                <strong>{r.name}</strong>
                <br />
                <small>
                  {r.config.mode} · {r.due ? stamp(r.due) : "Manual"}
                </small>
              </div>
              {button("Edit / open", () => {
                setId(r.id);
                setName(r.name);
                set(r.config);
                pick("");
              })}
              {button(
                "Duplicate",
                () =>
                  void run("save", {
                    config: { ...r.config, schedule: "Off" },
                    name: r.name.slice(0, 73) + " · copy",
                  }),
              )}
              {button("Generate", () => void run("generate", { id: r.id }))}
              {remove === r.id ? (
                <div className="birow">
                  <span>Delete report and snapshot?</span>
                  {button("Cancel", () => confirmRemoval(""))}
                  {button("Confirm deletion", () => {
                    confirmRemoval("");
                    void run("delete", { id: r.id });
                  })}
                </div>
              ) : (
                button("Delete", () => confirmRemoval(r.id))
              )}
              {r.snapshot &&
                button("Snapshot CSV · " + stamp(r.snapshot.at), () =>
                  exportRows(
                    false,
                    r.config,
                    r.snapshot!.totals,
                    r.snapshot!.groups,
                    r.snapshot!.start + " – " + r.snapshot!.end,
                  ),
                )}
            </div>
          ))}
          <p role="status">{notice}</p>
        </div>
      )}
      <div className="dp">
        <div className="birow tools">
          <select
            aria-label="Date range"
            value={c.period}
            onChange={(e) =>
              patch({ period: e.target.value as Settings["period"] })
            }
          >
            {[
              "Today",
              "Yesterday",
              "7 days",
              "30 days",
              "90 days",
              "Custom",
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          {c.period === "Custom" &&
            (["from", "to"] as const).map((k) => (
              <input
                key={k}
                type="date"
                aria-label={k}
                value={c[k]}
                onChange={(e) => patch({ [k]: e.target.value })}
              />
            ))}
          {filters.map((k) => (
            <select
              key={k}
              aria-label={k}
              value={c.filter[k] || ""}
              onChange={(e) =>
                patch({ filter: { ...c.filter, [k]: e.target.value } })
              }
            >
              <option value="">All · {k}</option>
              {[
                ...new Set((view?.rows || []).map((r) => r[k]).filter(Boolean)),
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          ))}
          {button("Clear filters", () => patch({ filter: {} }))}
          {!reportsPage &&
            !fixture &&
            button(open ? "Close library" : "Save / open", () => toggle(!open))}
        </div>
        <h3>
          {fixture ? "Synthetic QA" : c.mode} ·{" "}
          {range
            ? range.start + " – " + range.end
            : "Choose a valid period of up to 366 days"}
        </h3>
        <small>
          {zone} ·{" "}
          {range &&
            "Compared with " +
              range.previous +
              " – " +
              shift(range.start, -1)}{" "}
          · n8n {data.connection} · synthetic checks only
        </small>
        <div className="birow tools">
          {Object.entries(groups).map(([title, metrics]) => (
            <button
              className="dbtn"
              key={title}
              disabled={!!fixture && title !== "Sales"}
              onClick={() => {
                const next =
                  title === "Campaigns" && c.mode === "Workspace"
                    ? "Simulation"
                    : title === "Sales" || title === "Inbox"
                      ? "Workspace"
                      : c.mode;
                patch({
                  metrics,
                  dimension:
                    title === "Campaigns"
                      ? "Campaign"
                      : title === "Automation"
                        ? "Trigger"
                        : "Day",
                  mode: next,
                  filter: next === c.mode ? c.filter : {},
                });
                pick("");
              }}
            >
              {title}
            </button>
          ))}
        </div>
        <details className="tools">
          <summary>Customise metrics & assumptions</summary>
          {Object.entries(groups).map(([key, ms]) => (
            <div key={key} className="birow">
              <strong>{key}</strong>
              {ms.map((m) => (
                <label key={m}>
                  <input
                    type="checkbox"
                    checked={c.metrics.includes(m)}
                    disabled={c.metrics.length === 1 && c.metrics[0] === m}
                    onChange={(e) =>
                      patch({
                        metrics: e.target.checked
                          ? [...c.metrics, m]
                          : c.metrics.filter((x) => x !== m),
                      })
                    }
                  />{" "}
                  {m}
                </label>
              ))}
            </div>
          ))}
          <div className="birow">
            {(["cost", "minutes"] as const).map((k) => (
              <label key={k}>
                {k === "cost"
                  ? "₹ per send attempt"
                  : "Minutes saved per successful run"}{" "}
                <input
                  type="number"
                  min={0}
                  max={k === "cost" ? 10000000 : 1440}
                  value={c[k]}
                  onChange={(e) =>
                    patch({
                      [k]: Math.min(
                        k === "cost" ? 10000000 : 1440,
                        Math.max(0, +e.target.value),
                      ),
                    })
                  }
                />
              </label>
            ))}
          </div>
        </details>
      </div>
      {view && range && (
        <>
          {!view.current.length && (
            <p className="dp">
              No matching records. Widen the date range or clear filters.
            </p>
          )}
          {c.metrics.includes("Leads") && Number(view.now.Leads) > 0 && (
            <div className="dp">
              <h3>Lead funnel · current outcomes</h3>
              {["Leads", "Qualified", "Converted"].map((m) => (
                <button className="bifunnel" key={m} onClick={() => show(m)}>
                  <span>{m}</span>
                  <meter
                    min={0}
                    max={view.now.Leads!}
                    value={measure(view.current, m, c)!}
                  />
                  <b>{measure(view.current, m, c)}</b>
                </button>
              ))}
            </div>
          )}
          <div className="bigrid">
            {c.metrics.map((m, i) => {
              const a = view.now[m],
                p = view.before[m],
                g = growth(a, p);
              return (
                <div
                  key={m}
                  className="dp bikpi"
                  data-active={chart === m}
                  draggable
                  onDragStart={() => (drag.current = m)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => move(drag.current, i)}
                >
                  <button onClick={() => pick(m)} title="Chart this metric">
                    {m}
                    <strong>{fmt(m, a)}</strong>
                    <small>
                      {g == null
                        ? "No growth baseline"
                        : (g > 0 ? "+" : "") + g.toFixed(1) + "%"}{" "}
                      · prior {fmt(m, p)}
                    </small>
                  </button>
                  <div className="birow tools">
                    <GripVertical size={14} />
                    <button
                      disabled={!i}
                      aria-label={"Move " + m + " earlier"}
                      onClick={() => move(m, i - 1)}
                    >
                      <ArrowLeft size={15} />
                    </button>
                    <button
                      disabled={i === c.metrics.length - 1}
                      aria-label={"Move " + m + " later"}
                      onClick={() => move(m, i + 1)}
                    >
                      <ArrowRight size={15} />
                    </button>
                    <button onClick={() => show(m)}>Records ↗</button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="dp">
            <div className="birow">
              <h3>{chart} by</h3>
              <select
                aria-label="Dimension"
                value={c.dimension}
                onChange={(e) =>
                  patch({ dimension: e.target.value as Settings["dimension"] })
                }
              >
                {dimensions.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
              <div className="birow tools">
                {["CSV", "Excel"].map((label) => (
                  <button
                    key={label}
                    className="dbtn"
                    onClick={() =>
                      exportRows(
                        label === "Excel",
                        c,
                        view.now,
                        view.table,
                        range.start + " – " + range.end,
                      )
                    }
                  >
                    {label}
                  </button>
                ))}
                {button("Print / PDF", () => window.print())}
              </div>
            </div>
            {view.table.length > 0 && (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart
                  data={view.table.map((r, i) => ({
                    name: r.name,
                    Current: r[chart],
                    Previous:
                      (c.dimension === "Day"
                        ? view.previous.get(
                            shift(
                              r.name,
                              (Date.parse(range.previous) -
                                Date.parse(range.start)) /
                                86400000,
                            ),
                          )
                        : view.previous.get(r.name))?.[chart] ?? null,
                    i,
                  }))}
                >
                  <CartesianGrid vertical={false} stroke="var(--edge)" />
                  <XAxis
                    dataKey="name"
                    fontSize={11}
                    tickFormatter={(s) => String(s).slice(0, 14)}
                  />
                  <YAxis
                    fontSize={11}
                    tickFormatter={(v) =>
                      Number(v).toLocaleString("en-IN", { notation: "compact" })
                    }
                  />
                  <Tooltip
                    contentStyle={{
                      background: "var(--paper)",
                      borderColor: "var(--edge)",
                    }}
                    formatter={(v) => fmt(chart, Number(v))}
                  />
                  <Legend />
                  <Bar
                    dataKey="Previous"
                    fill="#96a9b5"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="Current"
                    fill="#049572"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                    onClick={(_, i) => show(chart, view.table[i].name)}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
            <div className="biscroll">
              <table>
                <thead>
                  <tr>
                    <th>{c.dimension}</th>
                    {c.metrics.map((m) => (
                      <th key={m}>{m}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {view.table.map((r) => (
                    <tr key={r.name}>
                      <th>{r.name}</th>
                      {c.metrics.map((m) => (
                        <td key={m}>
                          <button onClick={() => show(m, r.name)}>
                            {fmt(m, r[m] as number | null)}
                          </button>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {c.metrics.includes("Conversations") && (
              <Heat rows={view.current} />
            )}
          </div>
          <div className="dp">
            <h3>
              <Sparkles size={17} /> Astra · local rules
            </h3>
            <div className="birow tools">
              <select
                aria-label="Language"
                value={lang}
                onChange={(e) => language(e.target.value)}
              >
                {["English", "हिन्दी", "Hinglish"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
              <input
                aria-label="Analytics question"
                placeholder="How is conversion trending?"
                value={question}
                onChange={(e) => ask(e.target.value)}
              />
            </div>
            <p aria-live="polite">
              {insight(question || chart, lang, view.current, view.prior, c)}
            </p>
          </div>
          <details className="dp">
            <summary>Definitions & data coverage</summary>
            <p>
              Leads use active contacts by creation date and current stage.
              Converted means won at least once. Deals use last modification
              date, including for won revenue. Cycle estimates use contact
              creation to won deal update. Forecast sums open value ×
              probability. Agent is the current owner or assignee.
            </p>
            <p>
              Website chats start at the first timestamped visitor message.
              Visitors use linked contact or thread. Handoffs use observed
              escalation or team replies. Unanswered means the visitor spoke
              last. Gaps count current fallback matches. Resolution times and
              completed run durations require recorded timestamps. Satisfaction
              is unavailable without ratings.
            </p>
            <p>
              Simulated campaign rates divide by attempts. Positive attributed
              revenue marks conversion. ROI = (attribution − cost) / cost.
              Workflow success uses all starts, including pending. Saved time is
              estimated. Action shows logged paths. n8n covers retained
              synthetic checks only. A dash means insufficient data.
            </p>
          </details>
          <dialog ref={dialog}>
            <div className="birow">
              <h3>
                {detail?.metric} · {recordRows.length} records
              </h3>
              {button("Close", () => dialog.current?.close())}
            </div>
            {recordRows.map((r) => (
              <div className="report" key={r.kind + r.id}>
                <strong>{r.label}</strong> · {r.kind} · {stamp(r.at)}
                <br />
                <small>
                  {r.id} · {r.Stage || r.Channel || r.Trigger} {r.Agent}
                </small>
              </div>
            ))}
          </dialog>
        </>
      )}
    </section>
  );
}
function Heat({ rows }: { rows: Fact[] }) {
  const bins = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const r of rows)
    if (r.kind === "Chat") bins[new Date(r.Day!).getUTCDay()][Number(r.Hour)]++;
  const peak = Math.max(1, ...bins.flat());
  return (
    <div className="biscroll">
      <h3>Conversation starts · local hour</h3>
      <div className="biheat">
        <span />
        {bins[0].map((_, i) => (
          <small key={i}>{i}</small>
        ))}
      </div>
      {bins.map((row, i) => (
        <div key={i} className="biheat">
          <small>{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][i]}</small>
          {row.map((v, j) => (
            <span
              title={j + ":00 · " + v + " chats"}
              key={j}
              style={{
                background: "rgba(6,165,122," + (0.06 + (0.9 * v) / peak) + ")",
              }}
            >
              {v || ""}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}
