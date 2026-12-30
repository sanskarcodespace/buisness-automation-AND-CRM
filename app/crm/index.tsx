"use client";
import { useEffect, useState, useRef } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  SlidersHorizontal,
  Download,
  Upload,
  Settings2,
  Search,
  GripVertical,
  Columns3,
} from "lucide-react";
import {
  columns,
  initial,
  basic,
  encodeCSV,
  type Person,
  type Field,
  type Filters,
  type Profile,
  type Deal,
  type Result,
} from "../lib/crm-model";
import {
  type Context,
  type Input,
  request,
  reference,
  download,
} from "./client";
import { Customer, Editor, Rating, DealForm, Rep } from "./profile";
import { Importer, FilterForm, Settings } from "./options";
import { Drawer } from "../desk/tools";
import { money } from "../desk/analytics";
import type { Actions } from "../desk/tasks";
import "./crm.css";
const keys = Object.keys(columns) as Field[];
const columnSizes: Partial<Record<Field, number>> = {
  name: 218,
  company: 138,
  email: 220,
  phone: 150,
  score: 112,
  stage: 156,
  owner: 164,
  amount: 144,
  nextDate: 132,
};
const defaults: Field[] = [
  "name",
  "company",
  "score",
  "stage",
  "owner",
  "amount",
  "nextDate",
];
function value(r: Person, k: Field, ctx: Pick<Context, "rep" | "b">) {
  if (k === "owner") return ctx.rep(r.owner);
  if (k === "stage") return r.stageName;
  if (k === "tags") return r.data.tags.join(", ");
  if (k === "created" || k === "modified")
    return new Date(r[k]).toLocaleDateString("en-IN", {
      timeZone: ctx.b.profile.zone,
    });
  if (k === "amount") return money(r.amount);
  return k in r.data
    ? String(r.data[k as keyof typeof r.data])
    : String(r[k as keyof Person] ?? "");
}
type Props = Actions & { pipeline: boolean; initialId: string };
export default function Crm({ b, send, pipeline, initialId }: Props) {
  const [filter, update] = useState<Filters>(initial),
    [page, jump] = useState(0),
    [size, resize] = useState(25),
    [result, load] = useState<Result>(),
    [busy, wait] = useState(false),
    [loading, loadingSet] = useState(true),
    [error, fail] = useState(""),
    [toast, notify] = useState(""),
    [rev, refresh] = useState(0),
    [modal, show] = useState(initialId ? "Contact" : ""),
    [id, select] = useState(initialId),
    [person, focus] = useState<Profile>(),
    [sel, choose] = useState<Person[]>([]),
    [list, toggle] = useState(false),
    [leads, kind] = useState(false),
    [cols, visible] = useState(defaults),
    [widths, width] = useState<Partial<Record<Field, number>>>({}),
    [arg, input] = useState(""),
    [deal, pick] = useState<Deal>(),
    [picker, search] = useState(""),
    [matches, match] = useState<Person[]>([]);
  const columnWidth = (key: Field) => widths[key] ?? columnSizes[key] ?? 142;
  const saving = useRef(false);
  const write = b.role !== "VIEWER",
    manager = write && b.role !== "AGENT",
    admin = ["OWNER", "ADMIN"].includes(b.role);
  const rep = (key: string | null) =>
    b.members.find((m) => m.uid === key)?.name ?? "Unassigned";
  const org = b.org;
  function reload() {
    refresh((v) => v + 1);
    choose([]);
  }
  function change(v: Filters) {
    update({ ...v });
    jump(0);
    choose([]);
    loadingSet(true);
  }
  function close() {
    show("");
    focus(undefined);
    select("");
    fail("");
    input("");
    search("");
    pick(undefined);
  }
  function open(key: string, m = "Contact") {
    focus(undefined);
    select(key);
    show(m);
    fail("");
  }
  useEffect(() => {
    const control = new AbortController(),
      signal = control.signal;
    const timer = setTimeout(() => {
      request<Result>(
        org,
        { kind: "list", filter, page, size, pipeline },
        signal,
      )
        .then((r) => {
          if (!signal.aborted) {
            load(r);
            loadingSet(false);
            if (
              page > 0 &&
              page * size >= (pipeline && !leads ? r.dealCount : r.count)
            )
              jump(0);
          }
        })
        .catch((e) => {
          if (!signal.aborted) {
            fail(e.message);
            loadingSet(false);
          }
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      control.abort();
    };
  }, [org, filter, page, size, rev, pipeline, leads]);
  useEffect(() => {
    if (!id) return;
    const c = new AbortController();
    request<Profile>(org, { kind: "profile", id }, c.signal)
      .then((p) => {
        if (!c.signal.aborted) focus(p);
      })
      .catch((e) => {
        if (!c.signal.aborted) fail(e.message);
      });
    return () => c.abort();
  }, [org, id, rev]);
  useEffect(() => {
    if (modal !== "Choose contact") return;
    const c = new AbortController();
    const timer = setTimeout(
      () =>
        request<Result>(
          org,
          { kind: "list", filter: { ...initial, search: picker }, size: 15 },
          c.signal,
        )
          .then((v) => match(v.rows))
          .catch((e) => {
            if (!c.signal.aborted) fail(e.message);
          }),
      220,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [modal, org, picker]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => notify(""), 3500);
    return () => clearTimeout(t);
  }, [toast]);
  async function run(
    change: Input,
    text: string,
    after?: (v: { id?: string }) => void,
  ) {
    if (saving.current) return false;
    saving.current = true;
    wait(true);
    fail("");
    try {
      const r = await request<{ id?: string }>(org, change);
      notify(text);
      after?.(r);
      reload();
      await send({ kind: "refresh" });
      return true;
    } catch (e) {
      fail((e as Error).message);
      return false;
    } finally {
      wait(false);
      saving.current = false;
    }
  }
  const notice = error && (
    <div className="derror" role="alert">
      {error}{" "}
      <button
        onClick={() => {
          fail("");
          reload();
        }}
      >
        Retry loading
      </button>
    </div>
  );
  if (!result)
    return (
      <div className="dp">
        {notice || <div className="dskeleton">Loading CRM…</div>}
      </div>
    );
  const ctx: Context = {
    b,
    result,
    write,
    manager,
    admin,
    busy,
    rep,
    run,
    error: fail,
  };
  const { rows, deals, stages } = result;
  const count = pipeline && !leads ? result.dealCount : result.count;
  const cards: (Deal | Person)[] = leads ? rows : deals;
  function sort(k: Field, append: boolean) {
    const prior = filter.sort.find((s) => s.field === k);
    change({
      ...filter,
      sort: [
        ...(append ? filter.sort.filter((s) => s.field !== k).slice(0, 5) : []),
        { field: k, desc: !prior ? false : !prior.desc },
      ],
    });
  }
  async function exportAll() {
    wait(true);
    fail("");
    try {
      const all: Person[] = [];
      for (let i = 0; i === 0 || all.length < result!.count; i++) {
        const batch = await request<Result>(org, {
          kind: "export",
          filter,
          page: i,
          size: 100,
        });
        if (!batch.rows.length) break;
        all.push(...batch.rows);
      }
      const fields = [
        ...new Set(all.flatMap((x) => Object.keys(x.data.custom))),
      ];
      download(
        "relay-contacts.csv",
        encodeCSV([
          [
            ...Object.values(basic),
            "Tags",
            "Owner",
            "Score",
            "Stage",
            "Status",
            "Deal value",
            "Consent",
            "Preference",
            ...fields,
          ],
          ...all.map((r) => [
            ...Object.keys(basic).map((k) => r.data[k as keyof typeof basic]),
            r.data.tags.join(";"),
            rep(r.owner),
            r.score,
            r.stageName,
            r.status,
            r.amount,
            r.data.consent,
            r.data.preference,
            ...fields.map((k) => r.data.custom[k]),
          ]),
        ]),
      );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function move(row: Deal | Person, stage: string) {
    if (!result || row.stage === stage || busy) return;
    const isDeal = "contact" in row;
    const reason =
      stage === "lost" && isDeal ? prompt("Why was this deal lost?") : "";
    if (stage === "lost" && isDeal && !reason?.trim()) return;
    const old = result;
    load({
      ...result,
      rows: result.rows.map((x) =>
        !isDeal && x.id === row.id ? { ...x, stage } : x,
      ),
      deals: result.deals.map((x) =>
        isDeal && x.id === row.id ? { ...x, stage } : x,
      ),
    });
    try {
      const p = isDeal
        ? await request<Profile>(org, { kind: "profile", id: row.contact })
        : row;
      if (
        !(await run(
          isDeal
            ? {
                kind: "deal",
                ...reference(p),
                dealId: row.id,
                dealVersion: row.version,
                deal: { ...row, reason, stage },
              }
            : { kind: "save", ...row, stage },
          "Stage updated",
        ))
      )
        load(old);
    } catch (e) {
      load(old);
      fail((e as Error).message);
    }
  }
  function card(row: Person | Deal) {
    const d = "contact" in row;
    const edit = write && (!d || manager || row.owner === b.uid);
    return (
      <div
        key={row.id}
        className="ccard"
        draggable={edit && !busy}
        onDragStart={(e) => e.dataTransfer.setData("text/plain", row.id)}
      >
        <button
          onClick={() => {
            if (d && edit) {
              pick(row);
              open(row.contact, "Deal");
            } else open(d ? row.contact : row.id);
          }}
        >
          <span>
            {edit && <GripVertical size={14} />} {d ? row.name : row.data.name}
          </span>
          <small>
            {d ? row.customer : row.data.company} · {rep(row.owner)}
          </small>
          <b>{money(row.amount)}</b>
          {d ? (
            <small>
              {row.probability}% · {row.closing || "No close date"} {row.reason}
            </small>
          ) : (
            <Rating n={row.score} />
          )}
        </button>
        <select
          disabled={!edit || busy}
          aria-label={"Change stage for " + (d ? row.name : row.data.name)}
          value={row.stage}
          onChange={(e) => move(row, e.target.value)}
        >
          {stages.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
    );
  }
  const bulk = (operation: string, value?: string | null) =>
    run(
      { kind: "bulk", operation, value, items: sel.map(reference) },
      "Selection updated",
      close,
    );
  return (
    <div className="crm">
      <div className="df ctoolbar">
        <label className="csearch">
          <Search size={16} />
          <input
            aria-label="Search CRM"
            placeholder={pipeline ? "Find deals or people" : "Search contacts…"}
            value={filter.search}
            onChange={(e) => change({ ...filter, search: e.target.value })}
          />
        </label>
        {pipeline ? (
          <>
            <select
              aria-label="Card type"
              value={leads ? "Leads" : "Deals"}
              onChange={(e) => {
                kind(e.target.value === "Leads");
                jump(0);
              }}
            >
              <option>Deals</option>
              <option>Leads</option>
            </select>
            <button className="dbtn" onClick={() => toggle(!list)}>
              {list ? "Kanban" : "List view"}
            </button>
          </>
        ) : (
          <>
            <button className="dbtn" onClick={() => show("Filters and views")}>
              <SlidersHorizontal size={15} />
              Filters · {filter.rules.length}
            </button>
            <select
              aria-label="Contact view"
              value={filter.archived ? "Archived" : "Active"}
              onChange={(e) =>
                change({ ...filter, archived: e.target.value === "Archived" })
              }
            >
              <option>Active</option>
              <option>Archived</option>
            </select>
            <button
              className="dbtn"
              title="Choose columns"
              onClick={() => show("Columns")}
            >
              <Columns3 size={16} />
            </button>
            <button
              disabled={busy || !count}
              className="dbtn"
              onClick={exportAll}
            >
              <Download size={15} />
              Export
            </button>
            {manager && (
              <button className="dbtn" onClick={() => show("CSV import")}>
                <Upload size={15} />
                Import
              </button>
            )}
          </>
        )}
        <div className="dsp" />
        {admin && (
          <button
            title="CRM settings"
            className="dbtn"
            onClick={() => show("CRM settings")}
          >
            <Settings2 size={16} />
          </button>
        )}
        {write && (
          <button
            className="dbtn dsolid"
            onClick={() =>
              show(pipeline && !leads ? "Choose contact" : "New contact")
            }
          >
            <Plus size={16} />
            {pipeline && !leads ? "New deal" : "New contact"}
          </button>
        )}
      </div>
      {!pipeline && (
        <div className="df cviews">
          <button onClick={() => change(initial)}>All contacts</button>
          <button
            onClick={() =>
              change({
                ...initial,
                rules: [{ field: "score", op: "≥", value: "75" }],
              })
            }
          >
            Hot leads
          </button>
          <button
            onClick={() =>
              change({
                ...initial,
                rules: [{ field: "owner", op: "is", value: "Unassigned" }],
              })
            }
          >
            Unassigned queue
          </button>
          {result.views.map((v) => (
            <button key={v.name} onClick={() => change(v.data)}>
              {v.name}
            </button>
          ))}
        </div>
      )}
      {!pipeline && (
        <details className="dp">
          <summary>Representative workload · active leads</summary>
          {[...b.members, { uid: null, name: "Unassigned" }].map((m) => (
            <div className="dline" key={m.uid ?? "unassigned"}>
              <b>{m.name}</b>
              <small>
                {b.crm.cohorts
                  .filter((r) => r.owner === m.uid)
                  .reduce((n, r) => n + r.count, 0)}{" "}
                leads ·{" "}
                {m.uid
                  ? b.tasks.filter((t) => t.assignee === m.uid && !t.done)
                      .length
                  : 0}{" "}
                open tasks
              </small>
            </div>
          ))}
        </details>
      )}
      {!modal && notice}
      {toast && (
        <div className="ctoast" role="status">
          {toast}
        </div>
      )}
      {!pipeline && write && sel.length > 0 && (
        <div className="df cbulk">
          <b>{sel.length} selected</b>
          {manager && (
            <>
              <button className="dbtn" onClick={() => show("Assign contacts")}>
                Assign
              </button>
              <button
                className="dbtn"
                onClick={() => {
                  if (
                    confirm(
                      "Distribute selection across eligible workspace members?",
                    )
                  )
                    bulk("round");
                }}
              >
                Round robin
              </button>
            </>
          )}
          <button className="dbtn" onClick={() => show("Add tag")}>
            Tag
          </button>
          <button
            className="dbtn"
            onClick={() => {
              if (filter.archived || confirm("Archive selected contacts?"))
                bulk(filter.archived ? "restore" : "archive");
            }}
          >
            {filter.archived ? "Restore" : "Archive"}
          </button>
        </div>
      )}
      {loading ? (
        <div className="dskeleton">Loading results…</div>
      ) : !count ? (
        <div className="dp dz">
          <h3>
            {pipeline && !leads
              ? "No deals in this view"
              : "No matching contacts"}
          </h3>
          <p>
            {filter.search || filter.rules.length
              ? "Try another search or filter."
              : pipeline
                ? "Select Leads to organise contacts or add a deal."
                : "Add your first contact or import a CSV to get started."}
          </p>
        </div>
      ) : pipeline ? (
        <>
          {!list && (
            <small>
              Stage totals for the current page · Drag cards or select a stage
            </small>
          )}
          {list ? (
            <div className="clist">{cards.map(card)}</div>
          ) : (
            <div className="ckanban" aria-label="Sales stages" tabIndex={0}>
              {stages.map((st) => {
                const group = cards.filter((c) => c.stage === st.id);
                return (
                  <div
                    className="clane"
                    key={st.id}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const key = e.dataTransfer.getData("text/plain");
                      const row = cards.find((c) => c.id === key);
                      if (row && write && (manager || row.owner === b.uid))
                        move(row, st.id);
                    }}
                  >
                    <div className="cline">
                      <b>{st.name}</b>
                      <small>{group.length}</small>
                    </div>
                    <small>
                      {money(group.reduce((n, r) => n + r.amount, 0))}
                    </small>
                    {group.map(card)}
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div
          className="ctable"
          role="region"
          aria-label="Contacts, scroll horizontally for more columns"
          tabIndex={0}
        >
          <table
            style={{
              width: cols.reduce(
                (sum, k) => sum + columnWidth(k),
                write ? 44 : 0,
              ),
            }}
          >
            <colgroup>
              {write && <col style={{ width: 44 }} />}
              {cols.map((k) => (
                <col key={k} style={{ width: columnWidth(k) }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                {write && (
                  <th>
                    <input
                      aria-label="Select page"
                      type="checkbox"
                      checked={rows.length === sel.length}
                      onChange={(e) => choose(e.target.checked ? rows : [])}
                    />
                  </th>
                )}
                {cols.map((k) => {
                  const n = filter.sort.findIndex((s) => s.field === k);
                  return (
                    <th key={k} scope="col">
                      <button
                        title="Shift-click to add a sort column"
                        onClick={(e) => sort(k, e.shiftKey)}
                      >
                        {columns[k]}{" "}
                        {n >= 0
                          ? (filter.sort[n].desc ? "↓" : "↑") + (n + 1)
                          : ""}
                      </button>
                      <span
                        className="cresize"
                        onPointerDown={(e) => {
                          e.currentTarget.setPointerCapture(e.pointerId);
                          e.currentTarget.dataset.base = String(
                            e.currentTarget.parentElement!.offsetWidth -
                              e.clientX,
                          );
                        }}
                        onPointerMove={(e) => {
                          if (e.currentTarget.hasPointerCapture(e.pointerId))
                            width({
                              ...widths,
                              [k]: Math.min(
                                500,
                                Math.max(
                                  110,
                                  Number(e.currentTarget.dataset.base) +
                                    e.clientX,
                                ),
                              ),
                            });
                        }}
                      />
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} onClick={() => open(r.id)}>
                  {write && (
                    <td onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={"Select " + r.data.name}
                        checked={sel.some((s) => s.id === r.id)}
                        onChange={(e) =>
                          choose(
                            e.target.checked
                              ? [...sel, r]
                              : sel.filter((s) => s.id !== r.id),
                          )
                        }
                      />
                    </td>
                  )}
                  {cols.map((k) => (
                    <td key={k} title={value(r, k, { rep, b })}>
                      {k === "name" ? (
                        <button onClick={() => open(r.id)}>
                          <span className="dava">{r.data.name[0]}</span>
                          <span>
                            {r.data.name}
                            <small>{r.data.email || r.data.phone}</small>
                          </span>
                        </button>
                      ) : k === "score" ? (
                        <Rating n={r.score} />
                      ) : (
                        value(r, k, { rep, b }) || "—"
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="df">
        <small>
          {count} {count===1?"record":"records"} · Page {page + 1} of{" "}
          {Math.max(1, Math.ceil(count / size))}
        </small>
        <div className="dsp" />
        <select
          aria-label="Page size"
          value={size}
          onChange={(e) => {
            resize(+e.target.value);
            jump(0);
            choose([]);
          }}
        >
          {[10, 25, 50, 100].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <button
          aria-label="Previous page"
          disabled={page === 0}
          onClick={() => {
            jump(page - 1);
            choose([]);
          }}
        >
          <ChevronLeft size={18} />
        </button>
        <button
          aria-label="Next page"
          disabled={(page + 1) * size >= count}
          onClick={() => {
            jump(page + 1);
            choose([]);
          }}
        >
          <ChevronRight size={18} />
        </button>
      </div>
      {modal && (
        <Drawer title={modal} close={close} key={modal}>
          {notice}
          {modal === "New contact" && (
            <Editor ctx={ctx} done={(key) => open(key)} back={close} />
          )}
          {modal === "Contact" &&
            (person ? (
              <Customer
                key={person.id + ":" + person.version}
                ctx={ctx}
                person={person}
                done={(key) => open(key)}
                back={close}
              />
            ) : (
              !error && <div className="dskeleton">Loading customer…</div>
            ))}
          {modal === "Deal" && person && (
            <DealForm ctx={ctx} p={person} d={deal} finish={close} />
          )}
          {modal === "Choose contact" && (
            <>
              <input
                placeholder="Search for a customer"
                aria-label="Choose customer"
                value={picker}
                onChange={(e) => search(e.target.value)}
              />
              {matches.map((x) => (
                <button
                  key={x.id}
                  className="dline"
                  onClick={() => open(x.id, "Deal")}
                >
                  {x.data.name}
                  <small>{x.data.email}</small>
                </button>
              ))}
              <button className="dbtn" onClick={() => show("New contact")}>
                New contact
              </button>
            </>
          )}
          {modal === "Filters and views" && (
            <FilterForm ctx={ctx} f={filter} set={change} close={close} />
          )}
          {modal === "CRM settings" && <Settings ctx={ctx} close={close} />}
          {modal === "CSV import" && (
            <Importer
              ctx={ctx}
              close={close}
              onImported={() => {
                reload();
                void send({ kind: "refresh" });
              }}
            />
          )}
          {modal === "Columns" &&
            keys.map((k) => (
              <div className="df" key={k}>
                <label className="df">
                  <input
                    type="checkbox"
                    checked={cols.includes(k)}
                    disabled={k === "name"}
                    onChange={() =>
                      visible(
                        cols.includes(k)
                          ? cols.filter((c) => c !== k)
                          : [...cols, k],
                      )
                    }
                  />
                  {columns[k]}
                </label>
                <input
                  type="range"
                  min={110}
                  max={500}
                  aria-label={columns[k] + " width"}
                  value={columnWidth(k)}
                  onChange={(e) => width({ ...widths, [k]: +e.target.value })}
                />
              </div>
            ))}
          {modal === "Assign contacts" && (
            <>
              <Rep ctx={ctx} value={arg} set={input} optional />
              <button
                className="dbtn"
                disabled={busy}
                onClick={() => bulk("assign", arg || null)}
              >
                Apply assignment
              </button>
            </>
          )}
          {modal === "Add tag" && (
            <>
              <input
                aria-label="Tag name"
                value={arg}
                onChange={(e) => input(e.target.value)}
              />
              <button
                disabled={!arg.trim() || busy}
                className="dbtn"
                onClick={() => bulk("tag", arg)}
              >
                Apply tag
              </button>
            </>
          )}
        </Drawer>
      )}
    </div>
  );
}
