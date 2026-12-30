import { useState, useEffect, useRef } from "react";
import { animate, motion, useReducedMotion } from "framer-motion";
import { agents, industries, people, channels } from "./data";
import { Box, Avatar } from "./inbox";
import { Builder, Knowledge } from "./builder";
const issues = [
  [
    "Delayed replies",
    "An enquiry waits overnight",
    "Send a welcome message immediately",
  ],
  [
    "Missed enquiries",
    "A DM slips past the team",
    "Create an inbox task for every enquiry",
  ],
  [
    "Manual work",
    "Copy each budget into a spreadsheet",
    "Save answers directly to the CRM",
  ],
  [
    "Scattered chats",
    "Switch between four apps",
    "Filter one shared queue by channel",
  ],
  [
    "Lead quality",
    "Every buyer looks equally urgent",
    "Rank by intent, timing and budget",
  ],
  [
    "Follow-ups",
    "A reminder gets lost",
    "Schedule the next message automatically",
  ],
  [
    "Customer records",
    "Notes are spread across devices",
    "Keep history and owner on one profile",
  ],
];
function Tabs({
  labels,
  id,
  pick,
}: {
  labels: string[];
  id: number;
  pick: (i: number) => void;
}) {
  return (
    <div className="row tabs">
      {labels.map((a, i) => (
        <button key={a} aria-pressed={i === id} onClick={() => pick(i)}>
          {a}
        </button>
      ))}
    </div>
  );
}
function CRM() {
  const [view, toggle] = useState(0),
    [id, set] = useState(0),
    [data, edit] = useState(() =>
      people.map((p) => Array<number>(6).fill(p[9])),
    );
  const score = (i: number) => Math.round(data[i].reduce((a, b) => a + b) / 6);
  const p = people[id];
  return (
    <div className="panel">
      <Tabs labels={["Lead table", "Pipeline"]} id={view} pick={toggle} />
      <div className={view ? "pipeline" : "tableView"}>
        {(view ? ["New", "Qualified", "Booked"] : [""]).map((status) => (
          <div key={status}>
            {status && <h4>{status}</h4>}
            {people.map((v, i) =>
              !status || v[6] === status ? (
                <button
                  className="lead"
                  aria-pressed={i === id}
                  key={i}
                  onClick={() => set(i)}
                >
                  <Avatar i={i} />
                  <b>{v[0]}</b>
                  <span>{channels[i]}</span>
                  <span>{v[6]}</span>
                  <span>{v[5]}</span>
                  <span>{v[8]}</span>
                  <b>
                    {score(i)} ·{" "}
                    {score(i) >= 80 ? "Hot" : score(i) >= 50 ? "Warm" : "Cold"}
                  </b>
                </button>
              ) : null,
            )}
          </div>
        ))}
      </div>
      <div className="split">
        <div>
          <h3>{p[0]}</h3>
          <p>
            {p[4]} · {p[5]}
            <br />
            Assigned to {p[8]} · Follow-up {p[7]}
          </p>
          <strong className="number">{score(id)} / 100</strong>
          <progress value={score(id)} max={100} />
        </div>
        <div>
          {[
            "Intent",
            "Budget",
            "Urgency",
            "Engagement",
            "Requirement completeness",
            "Business fit",
          ].map((n, i) => (
            <label className="factor" key={n}>
              {n}
              <input
                type="range"
                aria-label={n}
                value={data[id][i]}
                onChange={(e) =>
                  edit(
                    data.map((r, j) =>
                      id === j
                        ? r.map((v, k) => (k === i ? +e.target.value : v))
                        : r,
                    ),
                  )
                }
              />
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}
function Counter({ value }: { value: number | string }) {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (reduced || !el || typeof value !== "number") return;
    const animation = animate(0, value, {
      duration: 0.55,
      onUpdate: (n) => {
        el.textContent = String(Math.round(n));
      },
    });
    return () => animation.stop();
  }, [value, reduced]);
  return <strong ref={ref}>{value}</strong>;
}
function Analytics() {
  const [range, set] = useState(1),
    [metric, show] = useState(0),
    [day, hover] = useState(6);
  const base = [
      [34, 30, 43, 52, 46, 59, 62],
      [11, 14, 18, 20, 16, 21, 26],
      [3, 2, 3, 6, 4, 5, 8],
    ],
    factor = [1, 4, 12][range],
    nums = base.map((a) => a.map((v) => v * factor)),
    [total, qualified, sold] = nums.map((a) => a.reduce((x, y) => x + y));
  const names = ["Enquiries", "Qualified leads", "Conversions"];
  return (
    <div className="panel">
      <Tabs labels={["7 days", "28 days", "84 days"]} id={range} pick={set} />
      <div className="stats">
        {Object.entries({
          "Total enquiries": total,
          "Qualified leads": qualified,
          "Conversion rate": ((100 * sold) / total).toFixed(1) + "%",
          "Avg. response": ["12s", "15s", "18s"][range],
          Revenue: "₹" + (sold * 3000).toLocaleString("en-IN"),
          "AI handled": Math.round(total * 0.76),
        }).map(([k, v]) => (
          <div key={k}>
            {k}
            <Counter value={v} />
          </div>
        ))}
      </div>
      <div className="split">
        <div>
          <Tabs labels={names} id={metric} pick={show} />
          <div className="bars">
            {nums[metric].map((v, i) => (
              <button
                key={i}
                aria-label={"Period " + (i + 1) + " " + v}
                style={{ height: (100 * v) / Math.max(...nums[metric]) + "%" }}
                aria-pressed={day === i}
                onFocus={() => hover(i)}
                onMouseEnter={() => hover(i)}
                onClick={() => hover(i)}
              >
                {v}
              </button>
            ))}
          </div>
          Days {day * factor + 1}–{(day + 1) * factor} · {nums[metric][day]}{" "}
          {names[metric].toLowerCase()}
        </div>
        <div>
          <h4>Channel distribution</h4>
          {channels.map((c, i) => (
            <div key={c}>
              {c} · {[45, 27, 18, 10][i]}%
              <progress value={[45, 27, 18, 10][i]} max={100} />
            </div>
          ))}
          <h4>Lead funnel</h4>
          {total} enquiries → {qualified} qualified → {sold} won
          <h4>Campaign performance</h4>Open house · {48 * factor} clicks ·{" "}
          {9 * factor} leads
        </div>
      </div>
    </div>
  );
}
export default function Demos({
  channel,
  industry,
  choose,
  agent,
  select,
}: {
  channel: number;
  industry: number;
  choose: (i: number) => void;
  agent: number;
  select: (i: number) => void;
}) {
  const [issue, set] = useState(0),
    [after, change] = useState(0),
    a = agents[agent],
    d = industries[industry],
    reduce = useReducedMotion();
  return (
    <>
      <section className="tint">
        <h2>When enquiries pile up</h2>
        <Tabs labels={issues.map((a) => a[0])} id={issue} pick={set} />
        <div className="sample">
          <Tabs
            labels={["Before", "With automation"]}
            id={after}
            pick={change}
          />
          <h3>{issues[issue][1 + after]}</h3>
        </div>
      </section>
      <section id="builder">
        <h2>Build a conversation, step by step</h2>
        <p>Interactive workflow · Local simulation</p>
        <Builder />
      </section>
      <section id="knowledge" className="tint">
        <h2>Give your chatbot the right answers</h2>
        <Knowledge />
      </section>
      {[false, true].map((ind) => (
        <div key={String(ind)}>
          {ind && (
            <>
              <section id="inbox" className="tint">
                <h2>Every message in one inbox</h2>
                <p>
                  Sample workspace · Switch channels, assign leads or take over
                  from AI.
                </p>
                <Box key={channel} full initial={channel} />
              </section>
              <section id="crm">
                <h2>Know who to follow up with</h2>
                <p>Select a sample lead and adjust the six scoring factors.</p>
                <CRM />
              </section>
            </>
          )}
          <section
            id={ind ? "industries" : "agents"}
            className={ind ? "tint" : ""}
          >
            <h2>{ind ? "See it in your industry" : "Meet your AI agents"}</h2>
            <Tabs
              labels={(ind ? industries : agents).map((v) => v[0])}
              id={ind ? industry : agent}
              pick={ind ? choose : select}
            />
            <div className="panel split" key={ind ? industry : agent}>
              <div>
                <small>
                  {ind
                    ? "Sample CRM · " + d[5] + " · " + d[6]
                    : "AI " + a[0] + " agent"}
                </small>
                <h3>{ind ? d[3] : a[1]}</h3>
                {ind && <p>New enquiry → {d[4]} → Update CRM</p>}
                <b>Expected outcome · {ind ? d[5] : a[4]}</b>
              </div>
              <div className="sample">
                <div className="bubble">{ind ? d[1] : a[2]}</div>
                <div className="bubble green">{ind ? d[2] : a[3]}</div>
              </div>
            </div>
          </section>
        </div>
      ))}
      <section id="process">
        <h2>How it works</h2>
        <div className="steps">
          {[
            "Connect your channels",
            "Add business knowledge",
            "Configure AI agents",
            "Automate conversations",
            "Qualify and manage leads",
            "Track performance",
          ].map((s, i) => (
            <motion.div
              key={s}
              initial={reduce ? false : { y: 18, opacity: 0.25 }}
              whileInView={{ y: 0, opacity: 1 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.07 }}
            >
              <b>{i + 1}</b>
              {s}
            </motion.div>
          ))}
        </div>
      </section>
      <section id="analytics" className="tint">
        <h2>From enquiry to revenue</h2>
        <p>Illustrative campaign data · Select a metric to explore</p>
        <Analytics />
      </section>
    </>
  );
}
