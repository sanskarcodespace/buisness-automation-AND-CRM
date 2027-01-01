"use client";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { CreditCard, Download, FlaskConical, RefreshCw } from "lucide-react";
import type { Board } from "./lib/board";
import { identityFetch } from "./lib/session-sync";
import { settingsTime } from "./lib/settings-time";
import {
  amount,
  discount,
  inr,
  invoiceData,
  labels,
  level,
  metrics,
  monthly,
  quotas,
  recommend,
  scenarios,
  tiers,
  type Summary,
  type Receipt,
  type Cycle,
  type Metric,
} from "./lib/plans";
import "./billing.css";
const display = (key: Metric, n: number) =>
  key === "storage"
    ? n < 1024
      ? n + " B"
      : n < 1048576
        ? (n / 1024).toFixed(1) + " KB"
        : (n / 1048576).toFixed(1) + " MB"
    : n.toLocaleString("en-IN");
async function request(org: string, kind: string, extra: object = {}) {
  const response = await identityFetch("/api/identity/billing", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...extra, org, kind }),
  });
  const out = await response.json();
  if (!response.ok) throw Error(out.error || "Unable to load billing.");
  return out;
}
async function invoice(r: Receipt, zone: string) {
  const { pdf } = await import("./lib/report-export");
  const bytes = await pdf(invoiceData(r, zone), "Simulated invoice");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
  );
  a.download = "Relay-SIM-" + r.id + ".pdf";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export default function Billing({ b, lab }: { b: Board; lab: boolean }) {
  const org = b.org;
  const params=useSearchParams()
  const target=tiers.find(t=>t===params.get("plan"))
  const [data, set] = useState<Summary>(),
    [tab, select] = useState(lab?"QA lab":target?"Plans":"Overview"),
    [cycle, period] = useState<Cycle>(params.get("cycle")==="Annual"?"Annual":"Monthly"),
    [plan, choose] = useState<string>(target??""),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [notice, tell] = useState(""),
    [preview, showPreview] = useState<{ url: string; id: string }>(),
    [results, save] = useState<Record<string, string>>({});
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview.url);
  }, [preview]);
  const sequence = useRef(0),
    pending = useRef(false);
  const load = useCallback(async () => {
    if (pending.current) return;
    const id = ++sequence.current;
    try {
      const s = await request(org, "read");
      if (id === sequence.current) set(s);
    } catch (e) {
      if (id === sequence.current) fail((e as Error).message);
    }
  }, [org]);
  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 15000);
    const channel =
      typeof BroadcastChannel === "undefined"
        ? null
        : new BroadcastChannel("relay.billing." + org);
    if (channel) channel.onmessage = () => void load();
    window.addEventListener("focus", load);
    return () => {
      clearTimeout(first);
      channel?.close();
      clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, [org, load]);
  async function run(kind: string, extra: object = {}, prompt = "") {
    if (!data || pending.current || (prompt && !confirm(prompt))) return;
    pending.current = true;
    sequence.current++;
    wait(true);
    fail("");
    tell("");
    const scenario = String((extra as { scenario?: string }).scenario);
    if (scenario === "Invoice PDF") showPreview(undefined);
    if (kind === "lab") save((prev) => ({ ...prev, [scenario]: "Running…" }));
    try {
      const result = await request(org, kind, {
        id: crypto.randomUUID(),
        confirm: true,
        version: data.version,
        ...extra,
      });
      if (kind === "lab") {
        if (scenario === "Invoice PDF") {
          const bytes = Uint8Array.from(atob(result.preview), (ch) => ch.charCodeAt(0));
          const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
          showPreview({ url, id: result.invoice.id });
        }
        save((prev) => ({ ...prev, [scenario]: "Passed · " + result.result }));
        return;
      }
      set(result);
      if (result.history[0]?.state === "Failed")
        fail(
          "Simulated payment declined. Select Test success in Payment and retry from History.",
        );
      else tell("Saved in simulation. No real money moved.");
      if (kind === "switch" || kind === "retry" || kind === "refund")
        select("History");
      if (typeof BroadcastChannel !== "undefined") {
        const c = new BroadcastChannel("relay.billing." + org);
        c.postMessage("refresh");
        c.close();
      }
    } catch (e) {
      fail((e as Error).message);
      if (kind === "lab") save((prev) => ({ ...prev, [scenario]: "Failed" }));
    } finally {
      wait(false);
      pending.current = false;
    }
  }
  const alert = error && (
    <div role="alert" className="derror">
      {error}{" "}
      <button
        onClick={() => {
          fail("");
          void load();
        }}
      >
        Refresh
      </button>
    </div>
  );
  if (!data) return alert || <p className="dskeleton">Loading subscription…</p>;
  const { tier, status, usage, details, history, method, owner, manage } = data;
  const permitted = !b.profile.restricted?.includes("Preferences"),
    edit = owner && permitted;
  const date = settingsTime(b.profile, "workspace");
  const next = recommend(tier, usage);
  const latest = history.find(
    (h) => !["Billing details", "Payment method"].includes(h.kind),
  );
  const tabs = [
    "Overview",
    "Plans",
    ...(manage ? ["Payment", "History"] : []),
    ...(data.lab ? ["QA lab"] : []),
  ];
  const active = tabs.includes(tab) ? tab : "Overview";
  const go = (s: string) => {
    select(s);
    tell("");
    fail("");
  };
  return (
    <div className="bill">
      <div className="brow">
        <span className="btag">
          <FlaskConical size={15} />
          Simulation only
        </span>
        <small>No real payments · INR · {b.profile.zone}</small>
        <button
          className="dbtn btools"
          aria-label="Refresh billing"
          disabled={busy}
          onClick={() => {
            fail("");
            void load();
          }}
        >
          <RefreshCw size={15} />
        </button>
      </div>
      <nav aria-label="Billing sections">
        {tabs.map((t) => (
          <button
            key={t}
            disabled={busy}
            aria-current={active === t ? "page" : undefined}
            onClick={() => go(t)}
          >
            {t}
          </button>
        ))}
      </nav>
      {alert}
      {notice && <p role="status">{notice}</p>}
      {active === "Overview" && (
        <>
          <section>
            <div className="brow">
              <h2>{tier}</h2>
              <span className="btag">{status}</span>
              <div className="btools">
                <button className="dbtn dsolid" onClick={() => go("Plans")}>
                  {next ? "Explore " + next : "Compare plans"}
                </button>
                {edit &&
                  data.due &&
                  (status === "Cancelling" ? (
                    <button
                      className="dbtn"
                      disabled={busy}
                      onClick={() =>
                        run("resume", {}, "Resume this simulated subscription?")
                      }
                    >
                      Resume
                    </button>
                  ) : (
                    <button
                      className="dbtn"
                      disabled={busy}
                      onClick={() =>
                        run(
                          "cancel",
                          {},
                          "Cancel at the end of this term? Records will be retained.",
                        )
                      }
                    >
                      Cancel at term end
                    </button>
                  ))}
              </div>
            </div>
            <p>
              {status === "Legacy"
                ? "Existing workspace · No automatic billing"
                : data.due
                  ? (status === "Trial"
                      ? "Trial ends"
                      : status === "Grace"
                        ? "Grace ends"
                        : status === "Cancelling"
                          ? "Access ends"
                          : "Renews") +
                    " · " +
                    date(data.due)
                  : "No scheduled renewal"}
            </p>
            {status === "Active" && tier !== "Free" && (
              <strong>
                {inr(amount(tier, data.cycle))} · {data.cycle} before tax
              </strong>
            )}
            {status === "Grace" && (
              <p>
                Renewal failed. Retry in History before access returns to Free.
              </p>
            )}
            {status === "Trial" && (
              <p>
                Trial access automatically returns to Free unless you choose a
                paid simulation.
              </p>
            )}
            {manage && (
              <div className="brow">
                <CreditCard size={18} />
                {method === "None" ? "No payment method" : method}
                <button className="dbtn" onClick={() => go("Payment")}>
                  Payment details
                </button>
              </div>
            )}
          </section>
          <section>
            <h3>Workspace usage</h3>
            <p>
              Messages, workflow runs and API requests reset on the first of
              each month at 00:00 UTC. Other limits reflect current records. AI
              messages count saved chatbot replies.
            </p>
            <div className="bmetrics">
              {metrics.map((k) => {
                const n = usage[k],
                  cap = quotas[tier][k],
                  warn = level(n, cap),
                  pct = cap ? Math.min(100, (100 * n) / cap) : 0;
                return (
                  <div className="bmeter" data-level={warn} key={k}>
                    <div className="brow">
                      <b>{labels[k]}</b>
                      <span>
                        {display(k, n)} / {display(k, cap)}
                      </span>
                    </div>
                    <div
                      role="meter"
                      aria-label={labels[k]}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(pct)}
                    >
                      <i style={{ width: pct + "%" }} />
                    </div>
                    <small>
                      {!cap
                        ? "Upgrade required"
                        : (warn ? warn + "% threshold · " : "") +
                          display(k, Math.max(0, cap - n)) +
                          " remaining"}
                      {n > cap ? " · Over limit" : ""}
                      {monthly.includes(k) ? " · Monthly" : ""}
                    </small>
                  </div>
                );
              })}
            </div>
            {next && (
              <button
                className="dbtn"
                onClick={() => {
                  choose(next);
                  go("Plans");
                }}
              >
                Review {next} limits
              </button>
            )}
          </section>
        </>
      )}
      {active === "Plans" && (
        <>
          <div className="brow">
            {(["Monthly", "Annual"] as const).map((c) => (
              <button
                className="dbtn"
                key={c}
                aria-pressed={cycle === c}
                onClick={() => period(c)}
              >
                {c === "Annual" ? c + " · Save " + discount + "%" : c}
              </button>
            ))}
          </div>
          <p>
            Changes start immediately with a new term and no proration.
            Over-limit records stay accessible. New usage is blocked until
            capacity is available.
          </p>
          {edit && method === "None" && (
            <button className="dbtn" onClick={() => go("Payment")}>
              Choose a simulated payment method
            </button>
          )}
          <div className="bplans">
            {tiers.map((t) => {
              const price = amount(t, cycle),
                total = price + Math.round((price * data.tax) / 10000),
                same =
                  t === tier &&
                  (cycle === data.cycle || t === "Free") &&
                  status === "Active";
              return (
                <article key={t} data-selected={t === (plan || tier)}>
                  <h3>
                    {t}
                    {t === tier ? " · Current" : ""}
                  </h3>
                  <div>
                    <strong>{inr(price)}</strong>
                    <small> / {cycle === "Annual" ? "year" : "month"}</small>
                  </div>
                  <ul>
                    {metrics.map((k) => (
                      <li key={k}>
                        {labels[k]}
                        <b>{quotas[t][k] ? display(k, quotas[t][k]) : "—"}</b>
                      </li>
                    ))}
                  </ul>
                  {edit ? (
                    <button
                      className="dbtn dsolid"
                      disabled={busy || same}
                      onClick={() => {
                        if (price && method === "None") {
                          choose(t);
                          go("Payment");
                          return;
                        }
                        run(
                          "switch",
                          { tier: t, cycle },
                          "Switch to " +
                            t +
                            " immediately? Simulated total " +
                            inr(total) +
                            " including tax. No proration or real charge.",
                        );
                      }}
                    >
                      {same
                        ? "Current plan"
                        : price && method === "None"
                          ? "Set up payment"
                          : "Choose " + t}
                    </button>
                  ) : (
                    <small>Owner approval required</small>
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}
      {active === "Payment" && (
        <>
          <section>
            <h3>Simulated payment method</h3>
            <p>
              Only the owner can change the method. Removing it will cause the
              next renewal to enter a three-day grace period.
            </p>
            <div className="brow">
              {["Test success", "Test decline", "None"].map((m) => (
                <button
                  key={m}
                  className="dbtn"
                  aria-pressed={method === m}
                  disabled={!edit || busy || method === m}
                  onClick={() =>
                    run(
                      "method",
                      { method: m },
                      "Use " + m + " for future simulated payments?",
                    )
                  }
                >
                  {m === "None" ? "Remove method" : m}
                </button>
              ))}
            </div>
            <button className="dbtn" onClick={() => go("Plans")}>
              Review plans
            </button>
          </section>
          <section>
            <h3>Invoice details</h3>
            <form
              key={JSON.stringify(details)}
              onSubmit={(e) => {
                e.preventDefault();
                const f = Object.fromEntries(new FormData(e.currentTarget));
                void run(
                  "profile",
                  { details: { ...f, rate: Number(f.rate) } },
                  "Save invoice details for future transactions?",
                );
              }}
            >
              {(["name", "email", "address", "gstin", "rate"] as const).map(
                (k) => (
                  <label key={k}>
                    {
                      {
                        name: "Business name",
                        email: "Billing email",
                        address: "Billing address",
                        gstin: "GSTIN (optional)",
                        rate: "Simulated tax (%)",
                      }[k]
                    }
                    <input
                      name={k}
                      type={
                        k === "rate"
                          ? "number"
                          : k === "email"
                            ? "email"
                            : "text"
                      }
                      defaultValue={
                        details[k] ??
                        (k === "name"
                          ? b.profile.business
                          : k === "rate"
                            ? 0
                            : "")
                      }
                      required={["name", "email", "rate"].includes(k)}
                      disabled={!permitted || busy}
                      min={0}
                      max={100}
                      step="0.01"
                      maxLength={k === "gstin" ? 15 : 220}
                    />
                  </label>
                ),
              )}
              {permitted && (
                <button className="dbtn dsolid" disabled={busy}>
                  Save billing details
                </button>
              )}
            </form>
          </section>
        </>
      )}
      {active === "History" && (
        <section>
          <h3>Payments and invoices</h3>
          {!history.length && <p>No transactions recorded yet.</p>}
          {history.map((h) => (
            <div className="bentry brow" key={h.id}>
              <div>
                <b>
                  {h.kind} · {h.tier}
                </b>
                <small>
                  {date(h.created)} · {h.state} · {h.method}
                </small>
              </div>
              <div className="btools">
                {!!h.total && <strong>{inr(h.total)}</strong>}
                {h.state === "Paid" && (
                  <button
                    className="dbtn"
                    onClick={() =>
                      invoice(h, b.profile.zone).catch(() =>
                        fail("Invoice generation failed. Try again."),
                      )
                    }
                  >
                    <Download size={15} />
                    Invoice PDF
                  </button>
                )}
                {edit && latest?.id === h.id && h.state === "Failed" && (
                  <button
                    className="dbtn"
                    disabled={busy}
                    onClick={() =>
                      run(
                        "retry",
                        { reference: h.id },
                        "Retry the simulated payment with your current method and tax rate?",
                      )
                    }
                  >
                    Retry
                  </button>
                )}
                {edit &&
                  latest?.id === h.id &&
                  h.state === "Paid" &&
                  status === "Active" && (
                    <button
                      className="dbtn"
                      disabled={busy}
                      onClick={() =>
                        run(
                          "refund",
                          { reference: h.id },
                          "Reverse this simulated payment and return to Free immediately?",
                        )
                      }
                    >
                      Refund
                    </button>
                  )}
              </div>
            </div>
          ))}
        </section>
      )}
      {active === "QA lab" && (
        <section>
          <h3>Disposable billing checks</h3>
          <p>
            Each test runs in a separate in-memory database. No changes to your
            workspace or payment method.
          </p>
          <div className="blab">
            {scenarios.map((s) => (
              <div key={s}>
                <button
                  className="dbtn"
                  disabled={busy}
                  onClick={() => run("lab", { scenario: s })}
                >
                  {s}
                </button>
                <small role="status" style={{ overflowWrap: "anywhere" }}>{results[s]}</small>
                {s === "Invoice PDF" && preview && (
                  <a className="dbtn" href="#invoice-preview">Preview invoice</a>
                )}
              </div>
            ))}
          </div>
          {preview && (
            <section id="invoice-preview" style={{ scrollMarginTop: 90 }}>
              <h3>Sample invoice · Simulation only</h3>
              <div className="btools">
                <a className="dbtn" target="_blank" rel="noopener noreferrer" href={preview.url}>Open PDF</a>
                <a className="dbtn" href={preview.url} download={"Relay-SIM-" + preview.id + ".pdf"}>Download PDF</a>
              </div>
              <iframe title="Isolated invoice preview" src={preview.url}
                style={{ width: "100%", height: "65vh", border: 0, marginTop: 12 }} />
            </section>
          )}
        </section>
      )}
    </div>
  );
}
