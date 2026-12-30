"use client";
import { useState } from "react";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { type Context, download, request } from "./client";
import {
  basic,
  estate,
  encodeCSV,
  parseCSV,
  factors,
  limits,
  type Filters,
  columns,
  type Field,
} from "../lib/crm-model";
export function Settings({ ctx, close }: { ctx: Context; close: () => void }) {
  const { config, stages } = ctx.result;
  const [list, set] = useState(stages),
    [weights, change] = useState(config.weights),
    [field, add] = useState("");
  const total = weights.reduce((n, w) => n + w, 0);
  const removed = stages.some((s) => !list.find((x) => x.id === s.id));
  return (
    <fieldset className="dform" disabled={ctx.busy}>
      <h3>Pipeline stages</h3>
      <small>
        Default stages can be renamed and reordered. Won and Lost retain their
        reporting rules.
      </small>
      {list.map((st, i) => (
        <div className="df" key={st.id}>
          <input
            aria-label={"Stage " + (i + 1)}
            style={{ width: "45%" }}
            value={st.name}
            onChange={(e) =>
              set(
                list.map((x) =>
                  x === st ? { ...x, name: e.target.value } : x,
                ),
              )
            }
          />
          {[-1, 1].map((n) => (
            <button
              key={n}
              title={n === 1 ? "Move down" : "Move up"}
              disabled={!list[i + n]}
              onClick={() => {
                const l = [...list];
                l.splice(i, 1);
                l.splice(i + n, 0, st);
                set(l);
              }}
            >
              {n === 1 ? <ArrowDown size={16} /> : <ArrowUp size={16} />}
            </button>
          ))}
          {st.id.length === 36 && (
            <button
              title="Remove unused stage"
              onClick={() => set(list.filter((x) => x !== st))}
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      ))}
      <button
        className="dbtn"
        disabled={list.length >= 25}
        onClick={() =>
          set([
            ...list,
            { id: crypto.randomUUID(), name: "", position: list.length },
          ])
        }
      >
        Add stage
      </button>
      <button
        className="dbtn dsolid"
        onClick={() => {
          if (
            !removed ||
            confirm(
              "Delete the removed custom stages? Linked stages cannot be removed.",
            )
          )
            ctx.run(
              {
                kind: "settings",
                version: config.version,
                stages: list,
                confirm: removed,
              },
              "Stages saved",
              close,
            );
        }}
      >
        Save stages
      </button>
      <h3>Rule weights · {total}/100</h3>
      {weights.map((w, i) => (
        <label className="cline" key={i}>
          {factors[i]}
          <input
            style={{ width: 75 }}
            type="number"
            min={0}
            max={100}
            value={w}
            onChange={(e) =>
              change(weights.map((n, j) => (i === j ? +e.target.value : n)))
            }
          />
        </label>
      ))}
      <button className="dbtn" onClick={() => change(limits)}>
        Use default weights
      </button>
      <button
        className="dbtn dsolid"
        disabled={total !== 100}
        onClick={() => {
          if (confirm("Recalculate scores for every lead?"))
            ctx.run(
              { kind: "settings", version: config.version, weights },
              "Scores recalculated",
              close,
            );
        }}
      >
        Save and recalculate
      </button>
      <h3>Custom fields</h3>
      <small>
        {ctx.result.fields.join(" · ") || "No workspace fields yet"}
      </small>
      <input
        value={field}
        onChange={(e) => add(e.target.value)}
        placeholder="New field name"
        aria-label="Field name"
      />
      <button
        className="dbtn"
        disabled={!field.trim()}
        onClick={() =>
          ctx.run(
            {
              kind: "settings",
              version: config.version,
              fields: [field.trim()],
            },
            "Field added",
            close,
          )
        }
      >
        Add field
      </button>
      <button
        className="dbtn"
        onClick={() =>
          ctx.run(
            { kind: "settings", version: config.version, fields: estate },
            "Template enabled",
            close,
          )
        }
      >
        Enable real estate template for all contacts
      </button>
    </fieldset>
  );
}
export function FilterForm({
  ctx,
  f,
  set,
  close,
}: {
  ctx: Context;
  f: Filters;
  set: (f: Filters) => void;
  close: () => void;
}) {
  const [draft, edit] = useState(f),
    [title, name] = useState("");
  function apply() {
    set(draft);
    close();
  }
  return (
    <div className="dform">
      <label>
        Combine conditions
        <select
          value={draft.join}
          onChange={(e) =>
            edit({ ...draft, join: e.target.value as Filters["join"] })
          }
        >
          <option>AND</option>
          <option>OR</option>
        </select>
      </label>
      {draft.rules.map((r, i) => {
        const patch = (d: Partial<typeof r>) =>
          edit({
            ...draft,
            rules: draft.rules.map((v, j) => (i === j ? { ...v, ...d } : v)),
          });
        return (
          <div className="cblock" key={i}>
            <div className="df">
              <select
                aria-label="Field"
                value={r.field}
                onChange={(e) =>
                  patch({ field: e.target.value as Field, value: "" })
                }
              >
                {Object.entries(columns).map(([k, n]) => (
                  <option key={k} value={k}>
                    {n}
                  </option>
                ))}
              </select>
              <select
                aria-label="Operator"
                value={r.op}
                onChange={(e) => patch({ op: e.target.value as typeof r.op })}
              >
                {["contains", "is", "≥", "≤"].map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
              <button
                title="Remove condition"
                onClick={() =>
                  edit({
                    ...draft,
                    rules: draft.rules.filter((_, j) => j !== i),
                  })
                }
              >
                <Trash2 size={17} />
              </button>
            </div>
            <input
              aria-label="Filter value"
              type={
                ["created", "modified", "nextDate"].includes(r.field)
                  ? "date"
                  : ["wins", "losses", "score", "amount"].includes(r.field)
                    ? "number"
                    : "text"
              }
              placeholder={r.field === "owner" ? "Name or Unassigned" : "Value"}
              value={r.value}
              onChange={(e) => patch({ value: e.target.value })}
            />
          </div>
        );
      })}
      <button
        className="dbtn"
        disabled={draft.rules.length >= 12}
        onClick={() =>
          edit({
            ...draft,
            rules: [...draft.rules, { field: "score", op: "≥", value: "75" }],
          })
        }
      >
        Add condition
      </button>
      <button className="dbtn dsolid" onClick={apply}>
        Apply filters
      </button>
      <label>
        View name
        <input value={title} onChange={(e) => name(e.target.value)} />
      </label>
      <button
        className="dbtn"
        disabled={!title.trim() || !ctx.write}
        onClick={() =>
          ctx.run(
            { kind: "view", filter: draft, name: title },
            "View saved",
            apply,
          )
        }
      >
        Save as view
      </button>
      {ctx.result.views.map((v) => (
        <div className="cline" key={v.name}>
          <button
            onClick={() => {
              set(v.data);
              close();
            }}
          >
            {v.name}
          </button>
          {ctx.write && (
            <button
              aria-label={"Delete " + v.name}
              onClick={() => {
                if (confirm("Remove saved view?"))
                  ctx.run(
                    { kind: "view", name: v.name, remove: true },
                    "View removed",
                  );
              }}
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
type Report = { accepted: number; errors: { row: number; reason: string }[] };
export function Importer({
  ctx,
  close,
  onImported,
}: {
  ctx: Context;
  close: () => void;
  onImported: () => void;
}) {
  const [data, set] = useState<string[][]>([]),
    [map, link] = useState<Record<string, string>>({}),
    [report, result] = useState<Report>(),
    [done, finish] = useState(false),
    [busy, wait] = useState(false);
  const labels = { ...basic, tags: "Tags" };
  const rows = data.slice(1).map((row) =>
    Object.fromEntries(
      Object.entries(map)
        .filter(([, n]) => n !== "")
        .map(([k, n]) => [
          k,
          k === "tags"
            ? (row[+n] || "")
                .split(/[,;]/)
                .map((t) => t.trim())
                .filter(Boolean)
            : row[+n] || "",
        ]),
    ),
  );
  async function check(commit: boolean) {
    wait(true);
    ctx.error("");
    try {
      const info = await request<Report>(ctx.b.org, {
        kind: commit ? "import" : "preview",
        rows,
      });
      result(info);
      finish(commit);
      if (commit) onImported();
    } catch (e) {
      ctx.error((e as Error).message);
    } finally {
      wait(false);
    }
  }
  if (done && report)
    return (
      <>
        <h3>
          {report.accepted} imported · {report.errors.length} skipped
        </h3>
        {errors(report)}
        <button className="dbtn" onClick={close}>
          View contacts
        </button>
      </>
    );
  function errors(r: Report) {
    return (
      r.errors.length > 0 && (
        <>
          <button
            className="dbtn"
            onClick={() =>
              download(
                "relay-errors.csv",
                encodeCSV([
                  ["Row", "Issue", ...data[0]],
                  ...r.errors.map((e) => [e.row, e.reason, ...data[e.row - 1]]),
                ]),
              )
            }
          >
            Download error report
          </button>
          {r.errors.map((e) => (
            <small key={e.row}>
              Row {e.row} · {e.reason}
            </small>
          ))}
        </>
      )
    );
  }
  return (
    <fieldset className="dform" disabled={busy}>
      <small>
        CSV with column headers · Up to 100 contacts and 150 KB per batch.
        Imported leads start unassigned with unknown consent.
      </small>
      <input
        aria-label="Choose CSV"
        type="file"
        accept=".csv,text/csv"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          result(undefined);
          set([]);
          ctx.error("");
          try {
            if (file.size > 150000) throw Error("CSV exceeds 150 KB.");
            const d = parseCSV(await file.text());
            if (d.length < 2 || d.length > 101 || d[0].length > 60)
              throw Error(
                "Choose 1–100 records with a header and up to 60 columns.",
              );
            set(d);
            link(
              Object.fromEntries(
                Object.entries(labels).map(([k, v]) => {
                  const n = d[0].findIndex((h) =>
                    [k, v.toLowerCase()].includes(h.toLowerCase()),
                  );
                  return [k, n < 0 ? "" : String(n)];
                }),
              ),
            );
          } catch (e) {
            ctx.error((e as Error).message);
          }
        }}
      />
      {!!rows.length && (
        <>
          <h3>Map columns</h3>
          {Object.entries(labels).map(([k, v]) => (
            <label key={k}>
              {v}
              <select
                value={map[k]}
                onChange={(e) => {
                  link({ ...map, [k]: e.target.value });
                  result(undefined);
                }}
              >
                <option value="">Skip</option>
                {data[0].map((h, i) => (
                  <option key={i} value={i}>
                    {h}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <h3>Preview · {rows.length} records</h3>
          {rows.slice(0, 4).map((row, i) => (
            <p key={i}>{Object.values(row).join(" · ")}</p>
          ))}
          {!report ? (
            <button
              className="dbtn dsolid"
              disabled={!map.name}
              onClick={() => check(false)}
            >
              Validate rows
            </button>
          ) : (
            <>
              <b>
                {report.accepted} valid · {report.errors.length} skipped
              </b>
              {errors(report)}
              <button
                disabled={!report.accepted}
                className="dbtn dsolid"
                onClick={() => check(true)}
              >
                Confirm import of valid rows
              </button>
            </>
          )}
        </>
      )}
      <h3>Recent imports</h3>
      {ctx.result.imports.map((v, i) => (
        <small key={i}>
          {new Date(v.created).toLocaleDateString("en-IN", {
            timeZone: ctx.b.profile.zone,
          })}{" "}
          · {v.accepted} imported · {v.rejected} skipped
        </small>
      ))}
    </fieldset>
  );
}
