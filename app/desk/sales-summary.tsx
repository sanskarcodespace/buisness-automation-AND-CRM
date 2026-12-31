import type { Board } from "../lib/board";
import type { Snapshot } from "../lib/crm-model";
import { money } from "./analytics";
import { localDay } from "../lib/board-model";
type Props = { b: Board; rows: Snapshot[]; open: (id: string) => void };
export function PipelineSummary({
  rows,currency,
  go,
}: {
  rows: Snapshot[];currency?:string;
  go: () => void;
}) {
  const names = Array.from(new Set(rows.map((r) => r.stageName)));
  const total = rows.reduce((n, r) => n + r.count, 0);
  return (
    <div className="dp">
      <div className="df">
        <h3>CRM pipeline</h3>
        <div className="dsp" />
        <button className="dbtn" onClick={go}>
          View pipeline
        </button>
      </div>
      <small>
        Open deal value · {money(rows.reduce((n, r) => n + r.opened, 0),currency)}
      </small>
      {!total && <div className="dz">No leads created in this period</div>}
      {names.map((name) => {
        const group = rows.filter((r) => r.stageName === name),
          n = group.reduce((s, r) => s + r.count, 0);
        return (
          <div className="dpipe" key={name}>
            <span>{name}</span>
            <progress value={n} max={total} />
            <b>{n}</b>
            <small>{money(group.reduce((s, r) => s + r.amount, 0),currency)}</small>
          </div>
        );
      })}
    </div>
  );
}
export function SalesSummary({ b, rows, open }: Props) {
  const sources = Array.from(new Set(rows.map((r) => r.source)));
  const now =
    localDay(b.profile.zone) +
    "T" +
    new Date().toLocaleTimeString("en-GB", {
      timeZone: b.profile.zone,
      hour: "2-digit",
      minute: "2-digit",
    });
  return (
    <div className="dpair">
      <div className="dp">
        <h3>Lead sources</h3>
        <small>Active contacts by creation date · one lead per person</small>
        {!sources.length && <div className="dz">No lead sources yet</div>}
        {sources.map((name) => (
          <div className="dline" key={name}>
            {name}
            <b>
              {rows
                .filter((r) => r.source === name)
                .reduce((n, r) => n + r.count, 0)}
            </b>
          </div>
        ))}
      </div>
      <div className="dp">
        <h3>Representative performance</h3>
        <small>Assigned · converted · won revenue</small>
        {[...b.members, { uid: null, name: "Unassigned" }].map((m) => {
          const group = rows.filter((r) => r.owner === m.uid);
          return (
            <div key={m.uid ?? "none"} className="dline">
              <span>{m.name}</span>
              <b>
                {group.reduce((n, r) => n + r.count, 0)} ·{" "}
                {group.reduce((n, r) => n + r.wins, 0)} ·{" "}
                {money(group.reduce((n, r) => n + r.won, 0),b.profile.currency)}
              </b>
            </div>
          );
        })}
      </div>
      <div className="dp">
        <h3>Recent CRM activity</h3>
        {!b.crm.recent.length && <div className="dz">No activity yet</div>}
        {b.crm.recent.map((v, i) => (
          <button className="dline" key={i} onClick={() => open(v.id)}>
            <span>
              {v.name}
              <small>{v.body}</small>
            </span>
            <small>
              {new Date(v.created).toLocaleDateString("en-IN", {
                timeZone: b.profile.zone,
              })}
            </small>
          </button>
        ))}
      </div>
      <div className="dp">
        <h3>Upcoming follow-ups</h3>
        <small>{b.profile.zone} · all open dates</small>
        {!b.crm.upcoming.length && (
          <div className="dz">No scheduled follow-ups</div>
        )}
        {b.crm.upcoming.map((v, i) => (
          <button className="dline" key={i} onClick={() => open(v.id)}>
            {v.name}
            <span className={v.due + "T" + v.time < now ? "dred" : ""}>
              {v.due} · {v.time}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
