"use client";
import { useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Circle,
  ArrowUpRight as Jump,
} from "lucide-react";
import { type Conversation, dayLabel, stages } from "../lib/board-model";
import {
  type Analysis,
  definitions,
  labels,
  money,
  channels,
} from "./analytics";
export const checkLabels = [
  "Personal profile completed",
  "Business profile completed",
  "Workspace created",
  "First task created",
  "Messaging channel connected",
  "Knowledge base added",
  "First automation created",
  "Team member invited",
];
export function Checklist({
  checks,
  pick,
}: {
  checks: boolean[];
  pick: (i: number) => void;
}) {
  const n = checks.filter(Boolean).length;
  return (
    <div className="dp">
      <div className="df">
        <h3>Business setup</h3>
        <div className="dsp" />
        <b>{n} of 8</b>
      </div>
      <progress max={8} value={n} />
      <div className="dchecks">
        {checks.map((ok, i) => (
          <button className={ok ? "dok" : ""} key={i} onClick={() => pick(i)}>
            {ok ? <CheckCircle2 size={17} /> : <Circle size={17} />}
            {checkLabels[i]}
            {!ok && <Jump size={13} />}
          </button>
        ))}
      </div>
    </div>
  );
}
export function Metrics({
  stats,currency,
  detail,
}: {
  stats: Analysis;currency?:string;
  detail: (i: number) => void;
}) {
  return (
    <div className="dkpis">
      {labels.map((label, i) => {
        const n = stats.now[i],
          o = stats.old[i],
          points = stats.series.map((p) => p.v[i]),
          max = Math.max(...points, 1);
        const line = points
          .map((v, x) =>
            [
              (x * 92) / Math.max(1, points.length - 1),
              29 - (v * 25) / max,
            ].join(","),
          )
          .join(" ");
        const trend = o ? Math.round((Math.abs(n - o) / o) * 1000) / 10 : null;
        return (
          <button
            className="dp"
            key={label}
            title={definitions[i] + " · Previous period: " + o}
            onClick={() => detail(i)}
          >
            <span>{label}</span>
            <strong>
              {i === 7
                ? money(n,currency)
                : n.toLocaleString("en-IN") +
                  (i === 4 ? "%" : i === 5 ? "s" : "")}
            </strong>
            <span className="df">
              <small
                className={
                  o && n !== o ? (n > o !== (i === 5) ? "dok" : "dred") : ""
                }
              >
                {trend === null ? (
                  "No baseline"
                ) : (
                  <>
                    {n > o ? (
                      <ArrowUpRight size={14} />
                    ) : n < o ? (
                      <ArrowDownRight size={14} />
                    ) : null}
                    {trend}% vs prior
                  </>
                )}
              </small>
              <svg viewBox="0 0 92 32" aria-hidden="true">
                <polyline
                  points={line}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          </button>
        );
      })}
    </div>
  );
}
export function Inbox({
  rows,
  open,
}: {
  rows: Conversation[];
  open: (v: Conversation) => void;
}) {
  const [filter, set] = useState("All channels"),
    [count, more] = useState(5);
  const visible = rows.filter(
    (v) =>
      filter === "All channels" ||
      v.channel === filter ||
      (filter === "Unread" && !v.read) ||
      filter === (v.ai ? "AI" : "Human"),
  );
  return (
    <div className="dp">
      <div className="df">
        <h3>Recent conversations</h3>
        <div className="dsp" />
        <select
          aria-label="Conversation filter"
          value={filter}
          onChange={(e) => {
            set(e.target.value);
            more(5);
          }}
        >
          {["All channels", "Unread", "AI", "Human", ...channels].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      {visible.slice(0, count).map((v) => (
        <button key={v.id} className="dline" onClick={() => open(v)}>
          <span className="dava">
            {v.name
              .split(" ")
              .map((w) => w[0])
              .join("")}
          </span>
          <span className="dclip">
            {!v.read && <i aria-label="Unread">● </i>}
            {v.name}
            <small>{v.message}</small>
          </span>
          <small>
            {v.channel} · {v.ai ? "AI" : "Human"}
            <br />
            {dayLabel(v.date)} · {v.hour}:00
          </small>
        </button>
      ))}
      {visible.length > count && (
        <button className="dbtn" onClick={() => more(count + 10)}>
          Show more
        </button>
      )}
      {!visible.length && (
        <div className="dz">No conversations match this view</div>
      )}
    </div>
  );
}
export function Pipeline({ rows }: { rows: Conversation[] }) {
  const leads = rows.filter((r) => r.stage >= 0);
  return (
    <div className="dp">
      <div className="df">
        <h3>CRM pipeline</h3>
        <div className="dsp" />
        <small>{leads.length} {leads.length===1?"lead":"leads"}</small>
      </div>
      {stages.map((s, i) => {
        const group = rows.filter((v) => v.stage === i),
          pct = (group.length * 100) / (leads.length || 1);
        return (
          <div className="dpipe" key={s} title={pct.toFixed(1) + "% of leads"}>
            <span>{s}</span>
            <progress max={100} value={pct} />
            <b>{group.length}</b>
            <small>{money(group.reduce((n, r) => n + r.value, 0))}</small>
          </div>
        );
      })}
    </div>
  );
}
