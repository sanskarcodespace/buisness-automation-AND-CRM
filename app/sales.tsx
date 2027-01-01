import { amount, inr } from "./lib/plans";
import { useRouter } from "next/navigation";
import { useState, useRef } from "react";
import { plans, discount, industries, channels } from "./data";
import {
  Sparkles,
  Minus,
  Maximize2,
  Minimize2,
  RotateCcw,
  Send,
  Check,
} from "lucide-react";
const money = (v: number) =>
  "₹" + v.toLocaleString("en-IN", { maximumFractionDigits: 2 });
export function Commerce() {
  const router=useRouter();
  const [values, set] = useState(["500", "5", "8", "5000", "2499"]),
    [annual, toggle] = useState(false);
  const [n, r, t, v, c] = values.map(Number),
    gain = (n * (t - r)) / 100,
    revenue = gain * v,
    net = revenue - c;
  const valid =
    values.every(
      (s, i) => s !== "" && +s >= 0 && +s <= [1e7, 100, 100, 1e8, 1e8][i],
    ) && Number.isInteger(n);
  return (
    <>
      <section id="roi">
        <h2>Estimate your monthly return</h2>
        <div className="split panel">
          <div>
            {[
              "Monthly enquiries",
              "Current conversion (%)",
              "Expected conversion (%)",
              "Average customer value (₹)",
              "Monthly automation cost (₹)",
            ].map((l, i) => (
              <label key={l}>
                {l}
                <input
                  required
                  type="number"
                  step={i ? "any" : 1}
                  min="0"
                  max={[1e7, 100, 100, 1e8, 1e8][i]}
                  value={values[i]}
                  onChange={(e) =>
                    set(values.map((s, j) => (j === i ? e.target.value : s)))
                  }
                />
              </label>
            ))}
          </div>
          <div className="sample" aria-live="polite">
            {valid
              ? Object.entries({
                  "Additional conversions": +gain.toFixed(3),
                  "Potential added revenue": money(revenue),
                  "Estimated net benefit": money(net),
                  "Estimated ROI": c
                    ? ((net / c) * 100).toFixed(1) + "%"
                    : "Undefined at zero cost",
                }).map(([l, x]) => (
                  <div key={l}>
                    {l}
                    <h3>{x}</h3>
                  </div>
                ))
              : "Use whole enquiries up to 10 million, rates from 0 to 100 and amounts from ₹0 to ₹100 million."}
            <small>Estimates only. Actual results may vary.</small>
          </div>
        </div>
      </section>
      <section className="tint" id="pricing">
        <h2>Plans for every stage</h2>
        <p>14-day trial · Simulated billing only. No real charges.</p>
        <div className="tabs row">
          {["Monthly", "Yearly · Save " + discount + "%"].map((s, i) => (
            <button
              key={s}
              aria-pressed={annual === !!i}
              onClick={() => toggle(!!i)}
            >
              {s}
            </button>
          ))}
        </div>
        <div className="plans">
          {plans.map(([name, cost, features], i) => (
            <div className="panel" key={name}>
              {i === 1 && <span className="tag">Recommended</span>}
              <h3>{name}</h3>
              <strong className="number">
                {annual && cost ? inr(amount(name, "Annual")) : money(cost)}
              </strong>{" "}
              / {annual ? "year" : "month"}
              <button
                className={i === 1 ? "primary" : "outline"}
                onClick={() => {
                  const path="/dashboard?view=billing&plan="+name+"&cycle="+(annual?"Annual":"Monthly")
                  try {sessionStorage.setItem("relay.plan",path)} catch {}
                  router.push("/signup")
                }}
              >
                Explore {name}
              </button>
              {features.split("|").map((f) => (
                <div className="row" key={f}>
                  <Check size={16} />
                  {f}
                </div>
              ))}
              <details>
                <summary>Plan details</summary>Includes{" "}
                {features.split("|")[0].toLowerCase()}.{" "}
                {annual
                  ? "Billed annually at " +
                    (cost ? inr(amount(name, "Annual") / 12) : money(0)) +
                    " per month."
                  : "Simulated monthly billing."}
              </details>
            </div>
          ))}
        </div>
        <details>
          <summary>Compare features</summary>
          <div className="compare">
            <b>Feature</b>
            {plans.map((p) => (
              <b key={p[0]}>{p[0]}</b>
            ))}
          </div>
          {plans
            .flatMap((p) => p[2].split("|").slice(1))
            .filter((f) => !f.startsWith("Everything"))
            .map((f) => (
              <div className="compare" key={f}>
                <span>{f}</span>
                {plans.map(([n], i) => (
                  <span key={n}>
                    {plans.slice(0, i + 1).some((p) => p[2].includes(f))
                      ? "Yes"
                      : "—"}
                  </span>
                ))}
              </div>
            ))}
        </details>
      </section>
    </>
  );
}
function respond(q: string) {
  if (/plan|price|pricing|cost|₹|free/i.test(q))
    return (
      plans.map((p) => p[0] + " " + money(p[1])).join(", ") +
      " per month. Simulation only. No real charges."
    );
  if (/industr|business|estate|health|fitness|salon/i.test(q))
    return (
      "Explore examples for " + industries.map((a) => a[0]).join(", ") + "."
    );
  if (/automat|flow|bot|build/i.test(q))
    return "In the builder, select a message, edit its text and test the path from welcome to follow-up.";
  return (
    "Explore a shared inbox for " +
    channels.join(", ") +
    ", lead scoring, CRM and analytics. Ask me about pricing, industries or automation."
  );
}
export function Astra() {
  const [open, set] = useState(false),
    [big, expand] = useState(false),
    [chat, edit] = useState<string[]>([]),
    [busy, wait] = useState(false),
    timer = useRef<number>(0),
    log = useRef<HTMLDivElement>(null);
  function scroll() {
    requestAnimationFrame(() => {
      if (log.current) log.current.scrollTop = log.current.scrollHeight;
    });
  }
  function ask(q: string) {
    if (!q.trim() || busy) return;
    edit([...chat, q]);
    wait(true);
    scroll();
    timer.current = window.setTimeout(() => {
      edit([...chat, q, respond(q)]);
      wait(false);
      scroll();
    }, 650);
  }
  return open ? (
    <aside
      className={"astra " + (big ? "big" : "")}
      onKeyDown={(e) => {
        if (e.key === "Escape") set(false);
      }}
    >
      <div className="bar">
        <Sparkles size={18} />
        <b>Astra · Demo</b>
        <button
          aria-label="Reset chat"
          onClick={() => {
            clearTimeout(timer.current);
            edit([]);
            wait(false);
          }}
        >
          <RotateCcw />
        </button>
        <button
          aria-label={big ? "Restore" : "Maximise"}
          onClick={() => expand(!big)}
        >
          {big ? <Minimize2 /> : <Maximize2 />}
        </button>
        <button aria-label="Minimise" onClick={() => set(false)}>
          <Minus />
        </button>
      </div>
      <div ref={log} role="log">
        <p>Hi, I’m Astra. Try a sample question.</p>
        {chat.map((m, i) => (
          <div key={i} className={"bubble " + (i % 2 ? "" : "green")}>
            {m}
          </div>
        ))}
        {busy && <span className="typing">Typing…</span>}
      </div>
      <div className="row suggestions">
        {["Features", "Pricing", "Industries", "Automation"].map((q) => (
          <button disabled={busy} key={q} onClick={() => ask(q)}>
            {q}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(String(new FormData(e.currentTarget).get("q")));
          e.currentTarget.reset();
        }}
      >
        <input
          name="q"
          aria-label="Ask Astra"
          placeholder="Ask Astra…"
          required
          maxLength={200}
        />
        <button disabled={busy} aria-label="Send question">
          <Send />
        </button>
      </form>
    </aside>
  ) : (
    <button
      className="launcher"
      aria-label="Ask Astra"
      onClick={() => {
        set(true);
        scroll();
      }}
    >
      <Sparkles />
    </button>
  );
}
