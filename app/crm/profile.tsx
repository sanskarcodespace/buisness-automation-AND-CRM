"use client";
import { useState } from "react";
import Image from "next/image";
import { Plus, ArrowLeft } from "lucide-react";
import {
  basic,
  blank,
  estate,
  factors,
  score,
  tier,
  statuses,
  actionFor,
  type Profile,
  type Person,
  type Deal,
  type Follow,
} from "../lib/crm-model";
import { type Context, reference } from "./client";
import { money } from "../desk/analytics";
import { localDay } from "../lib/board-model";
export function Rep({
  ctx,
  value,
  set,
  optional = false,
}: {
  ctx: Context;
  value: string;
  set: (id: string) => void;
  optional?: boolean;
}) {
  return (
    <label>
      Representative
      <select
        value={value}
        disabled={!ctx.manager}
        onChange={(e) => set(e.target.value)}
      >
        {optional && <option value="">Unassigned</option>}
        {ctx.b.members.map((m) => (
          <option key={m.uid} value={m.uid}>
            {m.name}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Rating({ n }: { n: number }) {
  return (
    <span className={"ctier " + tier(n)}>
      {tier(n)} · {n}
    </span>
  );
}
type Props = {
  ctx: Context;
  person?: Profile;
  done: (id: string) => void;
  back: () => void;
};
export function Editor({ ctx, person: p, done, back }: Props) {
  const [d, set] = useState(p?.data ?? blank),
    [owner, assign] = useState(p ? (p.owner ?? "") : ctx.b.uid),
    [stage, move] = useState(p?.stage ?? "new"),
    [status, statusSet] = useState(p?.status ?? "Open"),
    [tags, tag] = useState(d.tags.join(", ")),
    [rates, rate] = useState(p?.factors ?? [0, 0, 0, 0, 0, 0]),
    [photo, pic] = useState(p?.photo ?? ""),
    [template, choose] = useState(false),
    [note, add] = useState(""),
    [allow, duplicate] = useState(false),
    [loading, load] = useState(false);
  const weights = ctx.result.config.weights;
  const fields = [
    ...new Set([
      ...ctx.result.fields,
      ...Object.keys(d.custom),
      ...(template ? estate : []),
    ]),
  ];
  async function upload(file: File) {
    load(true);
    try {
      if (
        file.size > 5000000 ||
        !["image/jpeg", "image/png", "image/webp"].includes(file.type)
      )
        throw Error();
      const img = await createImageBitmap(file),
        canvas = document.createElement("canvas");
      canvas.width = canvas.height = 192;
      const n = Math.min(img.width, img.height);
      canvas
        .getContext("2d")!
        .drawImage(
          img,
          (img.width - n) / 2,
          (img.height - n) / 2,
          n,
          n,
          0,
          0,
          192,
          192,
        );
      img.close();
      pic(canvas.toDataURL("image/webp", 0.82));
    } catch {
      ctx.error("Select a JPEG, PNG or WebP image up to 5 MB.");
    } finally {
      load(false);
    }
  }
  return (
    <form
      className="dform"
      onSubmit={(e) => {
        e.preventDefault();
        if (allow && !confirm("Keep this duplicate as a separate contact?"))
          return;
        if (
          d.custom["Maximum budget"] &&
          +d.custom["Minimum budget"] > +d.custom["Maximum budget"]
        )
          return ctx.error("Maximum budget must cover minimum budget.");
        ctx.run(
          {
            kind: "save",
            ...(p ? reference(p) : {}),
            data: {
              ...d,
              tags: [
                ...new Set(
                  tags
                    .split(",")
                    .map((x) => x.trim())
                    .filter(Boolean),
                ),
              ],
            },
            owner: owner || null,
            status,
            stage,
            note,
            photo,
            factors: rates,
            confirmDuplicate: allow,
          },
          "Contact saved",
          (v) => done(v.id!),
        );
      }}
    >
      <fieldset disabled={ctx.busy || loading}>
        {photo && (
          <button type="button" onClick={() => pic("")}>
            <Image
              src={photo}
              unoptimized
              width={45}
              height={45}
              alt="Profile"
            />
            Remove photo
          </button>
        )}
        <label>
          Profile picture
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) upload(file);
            }}
          />
        </label>
        {Object.entries(basic).map(([k, v]) => (
          <label key={k}>
            {v}
            <input
              required={k === "name"}
              type={k === "email" ? "email" : "text"}
              maxLength={160}
              value={d[k as keyof typeof basic]}
              onChange={(e) => set({ ...d, [k]: e.target.value })}
            />
          </label>
        ))}
        <Rep ctx={ctx} optional value={owner} set={assign} />
        <label>
          Lead status
          <select
            value={status}
            onChange={(e) => statusSet(e.target.value as typeof status)}
          >
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Pipeline stage
          <select value={stage} onChange={(e) => move(e.target.value)}>
            {ctx.result.stages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Tags · comma separated
          <input value={tags} onChange={(e) => tag(e.target.value)} />
        </label>
        <label>
          Communication preference
          <select
            value={d.preference}
            onChange={(e) =>
              set({ ...d, preference: e.target.value as typeof d.preference })
            }
          >
            {["No preference", "Email", "WhatsApp", "Do not contact"].map(
              (s) => (
                <option key={s}>{s}</option>
              ),
            )}
          </select>
        </label>
        <label>
          Marketing consent
          <select
            value={d.consent}
            onChange={(e) =>
              set({ ...d, consent: e.target.value as typeof d.consent })
            }
          >
            {["Unknown", "Granted", "Declined"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Note
          <textarea
            maxLength={3000}
            value={note}
            onChange={(e) => add(e.target.value)}
          />
        </label>
        <details className="cblock">
          <summary>Custom fields · Real estate</summary>
          <button type="button" className="dbtn" onClick={() => choose(true)}>
            Use real estate template
          </button>
          {fields.map((k) => (
            <label key={k}>
              {k}
              <input
                type={
                  k === "Site visit date"
                    ? "date"
                    : k.endsWith(" budget")
                      ? "number"
                      : "text"
                }
                min={0}
                value={d.custom[k] ?? ""}
                onChange={(e) =>
                  set({ ...d, custom: { ...d.custom, [k]: e.target.value } })
                }
              />
            </label>
          ))}
        </details>
        <details className="cblock">
          <summary>Rule-based scoring · {score(rates, weights)}/100</summary>
          <small>
            Rate each signal from 0 to 100%. Its weight determines the points
            awarded.
          </small>
          {factors.map((f, i) => (
            <label key={f}>
              {f} · {rates[i]}% · {weights[i]} points possible
              <input
                type="range"
                min={0}
                max={100}
                value={rates[i]}
                onChange={(e) =>
                  rate(rates.map((r, j) => (i === j ? +e.target.value : r)))
                }
              />
            </label>
          ))}
        </details>
        {ctx.manager && (
          <label className="df">
            <input
              type="checkbox"
              checked={allow}
              onChange={(e) => duplicate(e.target.checked)}
            />
            Keep a known duplicate for review
          </label>
        )}
        <div className="df">
          <button className="dbtn" type="button" onClick={back}>
            Cancel
          </button>
          <button className="dbtn dsolid">
            {loading ? "Loading photo…" : "Save contact"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
export function DealForm({
  ctx,
  p,
  d,
  finish,
}: {
  ctx: Context;
  p: Person;
  d?: Deal;
  finish: () => void;
}) {
  const [v, set] = useState({
    name: d?.name ?? "",
    stage: d?.stage ?? p.stage,
    amount: d?.amount ?? 0,
    closing: d?.closing ?? "",
    probability: d?.probability ?? 50,
    reason: d?.reason ?? "",
    owner: d?.owner ?? p.owner ?? ctx.b.uid,
  });
  return (
    <form
      className="dform"
      onSubmit={(e) => {
        e.preventDefault();
        ctx.run(
          {
            kind: "deal",
            ...reference(p),
            deal: v,
            dealId: d?.id,
            dealVersion: d?.version,
          },
          "Deal saved",
          finish,
        );
      }}
    >
      <label>
        Deal name
        <input
          value={v.name}
          required
          onChange={(e) => set({ ...v, name: e.target.value })}
        />
      </label>
      <label>
        Value · INR
        <input
          type="number"
          min={0}
          required
          value={v.amount}
          onChange={(e) => set({ ...v, amount: +e.target.value })}
        />
      </label>
      <Rep ctx={ctx} value={v.owner} set={(owner) => set({ ...v, owner })} />
      <label>
        Stage
        <select
          value={v.stage}
          onChange={(e) => set({ ...v, stage: e.target.value })}
        >
          {ctx.result.stages.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Expected close
        <input
          type="date"
          value={v.closing}
          onChange={(e) => set({ ...v, closing: e.target.value })}
        />
      </label>
      {v.stage === "lost" ? (
        <label>
          Lost reason
          <textarea
            required
            value={v.reason}
            onChange={(e) => set({ ...v, reason: e.target.value })}
          />
        </label>
      ) : (
        v.stage !== "won" && (
          <label>
            Win probability (%)
            <input
              type="number"
              min={0}
              max={100}
              value={v.probability}
              onChange={(e) => set({ ...v, probability: +e.target.value })}
            />
          </label>
        )
      )}
      <button className="dbtn dsolid" disabled={ctx.busy}>
        Save deal
      </button>
    </form>
  );
}
export function Customer({
  ctx,
  person: p,
  done,
  back,
}: Props & { person: Profile }) {
  const [mode, set] = useState(""),
    [deal, pick] = useState<Deal>(),
    [f, select] = useState<Follow>();
  const { b, write, manager, admin, rep } = ctx;
  const refresh = () => {
    set("");
    done(p.id);
  };
  const date = (v: string) =>
    new Date(v).toLocaleString("en-IN", { timeZone: b.profile.zone });
  const now =
    localDay(b.profile.zone) +
    "T" +
    new Date().toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: b.profile.zone,
    });
  const tasks = b.tasks.filter((t) => t.contact === p.id);
  const action = (m: string) => (
    <button
      className="dbtn"
      onClick={() => {
        select(undefined);
        pick(undefined);
        set(m);
      }}
    >
      <Plus size={14} />
      {m}
    </button>
  );
  const [owner, assign] = useState(p.owner ?? b.uid);
  if (mode)
    return (
      <>
        <button className="dbtn" onClick={() => set("")}>
          <ArrowLeft size={15} />
          Back to {p.data.name}
        </button>
        <h3>{mode}</h3>
        {mode === "Edit" ? (
          <Editor ctx={ctx} person={p} done={refresh} back={() => set("")} />
        ) : mode === "Deal" ? (
          <DealForm ctx={ctx} p={p} d={deal} finish={refresh} />
        ) : (
          <form
            className="dform"
            onSubmit={(e) => {
              e.preventDefault();
              const v = Object.fromEntries(new FormData(e.currentTarget));
              ctx.run(
                mode === "Note"
                  ? { kind: "note", ...reference(p), text: v.description }
                  : {
                      kind: mode === "Task" ? "task" : "follow",
                      ...reference(p),
                      taskId: f?.task,
                      taskVersion: f?.version,
                      task: {
                        title: v.title || "Follow up · " + p.data.name,
                        description: v.description,
                        due: v.due,
                        time: v.time || "09:00",
                        assignee: owner,
                        reminder: Number(v.reminder ?? -1),
                        state: v.state || "Open",
                      },
                    },
                mode + " saved",
                refresh,
              );
            }}
          >
            {mode === "Task" && (
              <label>
                Title
                <input name="title" required maxLength={100} />
              </label>
            )}
            {mode !== "Note" && (
              <>
                <Rep ctx={ctx} value={owner} set={assign} />
                <label>
                  Due date · {b.profile.zone}
                  <input
                    required
                    type="date"
                    name="due"
                    defaultValue={f?.due ?? b.today}
                  />
                </label>
              </>
            )}
            {mode === "Follow-up" && (
              <>
                <label>
                  Time
                  <input
                    type="time"
                    required
                    name="time"
                    defaultValue={f?.time ?? "09:00"}
                  />
                </label>
                <label>
                  In-app reminder
                  <select name="reminder" defaultValue={f?.reminder ?? 15}>
                    {[-1, 0, 15, 60, 1440].map((x) => (
                      <option key={x} value={x}>
                        {x === -1
                          ? "None"
                          : x === 0
                            ? "At scheduled time"
                            : x + " minutes before"}
                      </option>
                    ))}
                  </select>
                </label>
                {f && (
                  <label>
                    Action
                    <select name="state" defaultValue="Open">
                      <option>Open</option>
                      <option>Complete</option>
                      <option>Cancel</option>
                    </select>
                  </label>
                )}
              </>
            )}
            <label>
              Notes
              <textarea
                name="description"
                maxLength={3000}
                required={mode === "Note"}
                defaultValue={f?.description}
              />
            </label>
            <button className="dbtn dsolid" disabled={ctx.busy}>
              Save {mode.toLowerCase()}
            </button>
          </form>
        )}
      </>
    );
  return (
    <>
      <div className="df">
        {p.photo && (
          <Image unoptimized alt="" src={p.photo} width={52} height={52} />
        )}
        <h2>{p.data.name}</h2>
        <Rating n={p.score} />
      </div>
      <small>
        {rep(p.owner)} · {p.stageName} · {money(p.amount)} in deals
      </small>
      {write && (
        <div className="df">
          <button className="dbtn dsolid" onClick={() => set("Edit")}>
            Edit
          </button>
          {action("Task")}
          {action("Follow-up")}
          {action("Note")}
          {action("Deal")}
        </div>
      )}
      {p.duplicates.map((r) => (
        <div className="dp" key={r.id}>
          <b>Possible duplicate · {r.data.name}</b>
          <p>
            {r.data.email} {r.data.phone}
          </p>
          {admin && (
            <button
              className="dbtn"
              onClick={() => {
                if (
                  confirm(
                    "Keep " +
                      p.data.name +
                      " as primary? Notes, tasks, deals and history will transfer. Conflicting fields retain the primary value. This cannot be undone.",
                  )
                )
                  ctx.run(
                    {
                      kind: "merge",
                      ...reference(p),
                      secondary: reference(r),
                      confirm: true,
                    },
                    "Contacts merged",
                    refresh,
                  );
              }}
            >
              Merge into this contact
            </button>
          )}
        </div>
      ))}
      <details open className="cblock">
        <summary>Customer information</summary>
        {Object.entries({
          ...Object.fromEntries(
            Object.entries(basic).map(([k, l]) => [
              l,
              p.data[k as keyof typeof basic],
            ]),
          ),
          Status: p.status,
          Tags: p.data.tags.join(", "),
          Preference: p.data.preference,
          Consent: p.data.consent,
          ...p.data.custom,
          Created: date(p.created),
          Modified: date(p.modified),
        }).map(([k, v]) => (
          <div className="cline" key={k}>
            <small>{k}</small>
            {String(v || "—")}
          </div>
        ))}
      </details>
      <details className="cblock">
        <summary>Rule-based score · {p.score}/100</summary>
        <p>{actionFor(p.score)}</p>
        {factors.map((n, i) => (
          <div className="cline" key={n}>
            {n}
            <b>
              {
                +((p.factors[i] * ctx.result.config.weights[i]) / 100).toFixed(
                  2,
                )
              }{" "}
              / {ctx.result.config.weights[i]}
            </b>
          </div>
        ))}
        <b>Score history</b>
        {p.history.map((r, i) => (
          <p key={i}>
            {date(r.created)} · {r.score}/100
          </p>
        ))}
      </details>
      <div className="cblock">
        <b>Deals · {p.deals.length}</b>
        {p.deals.map((d) => (
          <button
            key={d.id}
            className="dline"
            disabled={!write || (!manager && d.owner !== b.uid)}
            onClick={() => {
              pick(d);
              set("Deal");
            }}
          >
            <span>
              {d.name} · {money(d.amount)}
              <small>
                {rep(d.owner)} · {d.closing} · {d.probability}% {d.reason}
              </small>
            </span>
            {ctx.result.stages.find((s) => s.id === d.stage)?.name}
          </button>
        ))}
      </div>
      <div className="cblock">
        <b>Follow-ups · {b.profile.zone}</b>
        {p.follow.map((x) => (
          <button
            className="dline"
            key={x.task}
            disabled={!write || (!manager && x.assignee !== b.uid)}
            onClick={() => {
              select(x);
              assign(x.assignee);
              set("Follow-up");
            }}
          >
            <span>
              {x.due} · {x.time}
              <small>
                {rep(x.assignee)} · {x.description}
              </small>
            </span>
            {x.cancelled
              ? "Cancelled"
              : x.done
                ? "Completed"
                : x.due + "T" + x.time < now
                  ? "Overdue"
                  : "Upcoming"}
          </button>
        ))}
      </div>
      <div className="cblock">
        <b>Linked tasks · {tasks.length}</b>
        {tasks.map((t) => (
          <div key={t.id} className="cline">
            {t.title}
            <small>{t.done ? "Completed" : t.due}</small>
          </div>
        ))}
      </div>
      <div className="cblock">
        <b>Notes · {p.notes.length}</b>
        {p.notes.map((n, i) => (
          <p key={i}>
            {n.body} · {date(n.created)}
          </p>
        ))}
      </div>
      <div className="cblock">
        <b>Communication history</b>
        {p.communications.map((v, i) => (
          <p key={i}>
            {v.channel} · {v.message} ·{" "}
            {v.date?.length > 10 ? date(v.date) : v.date}
          </p>
        ))}
        <small>
          Reply to website chats in Unified Inbox. Other channels are
          simulations.
        </small>
      </div>
      <h3>Activity timeline</h3>
      {p.events.map((v, i) => (
        <div className="ctimeline" key={i}>
          {v.body}
          <small>
            {v.actor} · {date(v.created)}
          </small>
        </div>
      ))}
      {write && (
        <button
          className="dbtn"
          onClick={() => {
            if (p.archived || confirm("Archive this contact?"))
              ctx.run(
                {
                  kind: "bulk",
                  operation: p.archived ? "restore" : "archive",
                  items: [reference(p)],
                },
                p.archived ? "Contact restored" : "Contact archived",
                back,
              );
          }}
        >
          {p.archived ? "Restore" : "Archive"} contact
        </button>
      )}
    </>
  );
}
