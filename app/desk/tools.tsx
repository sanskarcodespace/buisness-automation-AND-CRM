"use client";
import { billingIntent, billingAnswer } from "../lib/plans";
import { identityFetch } from "../lib/session-sync";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, X, Search, CornerDownLeft } from "lucide-react";
import type { Board } from "../lib/board";
import { standard, types } from "../lib/board-model";
import { request } from "../crm/client";
import type { Result } from "../lib/crm-model";
import { initial } from "../lib/crm-model";
import type { Actions } from "./tasks";

export function Drawer({
  title,
  close,
  children,
  center = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  center?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={center ? "dmodal dcenter" : "dmodal"}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="dinside">
        <div className="df">
          <h2>{title}</h2>
          <div className="dsp" />
          <button aria-label="Close" onClick={close}>
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Preferences({ b, send, busy }: Actions) {
  const { prefs: p } = b;
  function save(diff: Partial<typeof p>) {
    return send({ kind: "layout", layout: { ...p, ...diff } });
  }
  return (
    <fieldset disabled={busy} className="dform">
      <h3>Appearance</h3>
      <label className="df">
        <input
          type="checkbox"
          checked={p.dark}
          onChange={() => save({ dark: !p.dark })}
        />{" "}
        Dark mode
      </label>
      <label className="df">
        <input
          type="checkbox"
          checked={p.compact}
          onChange={() => save({ compact: !p.compact })}
        />{" "}
        Compact density
      </label>
      <h3>Overview widgets</h3>
      {p.order.map((w, i) => (
        <div className="df" key={w}>
          <label className="df">
            <input
              type="checkbox"
              checked={!p.hidden.includes(w)}
              onChange={() =>
                save({
                  hidden: p.hidden.includes(w)
                    ? p.hidden.filter((x) => x !== w)
                    : [...p.hidden, w],
                })
              }
            />
            {w}
          </label>
          <div className="dsp" />
          {[-1, 1].map((n) => (
            <button
              key={n}
              aria-label={"Move " + w + (n < 0 ? " up" : " down")}
              disabled={!p.order[i + n]}
              onClick={() => {
                const order = [...p.order];
                order.splice(i, 1);
                order.splice(i + n, 0, w);
                save({ order });
              }}
            >
              {n < 0 ? <ArrowUp size={17} /> : <ArrowDown size={17} />}
            </button>
          ))}
        </div>
      ))}
      <button
        className="dbtn"
        onClick={() => save({ order: standard.order, hidden: [] })}
      >
        Reset layout
      </button>
      <h3>Notification preferences</h3>
      {types.map((t) => (
        <label className="df" key={t}>
          <input
            type="checkbox"
            checked={b.enabled.includes(t)}
            onChange={() =>
              send({
                kind: "alerts",
                alerts: b.enabled.includes(t)
                  ? b.enabled.filter((x) => x !== t)
                  : [...b.enabled, t],
              })
            }
          />
          {t}
        </label>
      ))}
    </fieldset>
  );
}
export function Palette({
  org,
  contact,
  options,
  recent,
  remember,
}: {
  org: string;
  contact: (id: string) => void;
  options: { label: string; run: () => void }[];
  recent: string[];
  remember: (s: string) => void;
}) {
  const [q, set] = useState(""),
    [i, pick] = useState(0);
  const [hits, load] = useState<Result["rows"]>([]);
  useEffect(() => {
    const abort = new AbortController();
    const timer = setTimeout(() => {
      if (org && q.trim())
        request<Result>(
          org,
          { kind: "list", filter: { ...initial, search: q }, size: 8 },
          abort.signal,
        )
          .then((r) => load(r.rows))
          .catch(() => {
            if (!abort.signal.aborted) load([]);
          });
    }, 200);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [q, org]);
  const list = [
    ...hits.map((r) => ({
      label: "Contact · " + r.data.name + " " + r.data.email,
      run: () => contact(r.id),
    })),
    ...options
      .filter((o) => o.label.toLowerCase().includes(q.toLowerCase()))
      .slice(0, 40),
  ];
  function run(j: number) {
    if (q.trim()) remember(q.trim());
    list[j]?.run();
  }
  return (
    <div
      className="dform"
      onKeyDown={(e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          const j =
            (i + (e.key === "ArrowDown" ? 1 : -1) + list.length) %
            (list.length || 1);
          pick(j);
          document
            .getElementById("result-" + j)
            ?.scrollIntoView({ block: "nearest" });
        }
      }}
    >
      <div className="df">
        <Search size={18} />
        <input
          autoFocus
          aria-label="Search workspace"
          placeholder="Find a task, member or page…"
          value={q}
          maxLength={100}
          onChange={(e) => {
            load([]);
            set(e.target.value);
            pick(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && list[i]) run(i);
          }}
        />
      </div>
      {!q && recent.length > 0 && (
        <div className="df">
          <small>Recent</small>
          {recent.map((r) => (
            <button
              className="dbtn"
              key={r}
              onClick={() => {
                set(r);
                pick(0);
              }}
            >
              {r}
            </button>
          ))}
        </div>
      )}
      {!list.length && <small>No results in this workspace</small>}
      <div>
        {list.map((o, j) => (
          <button
            id={"result-" + j}
            key={j}
            className={"dline " + (j === i ? "dactive" : "")}
            onClick={() => run(j)}
          >
            {o.label}
            {j === i && <CornerDownLeft size={14} />}
          </button>
        ))}
      </div>
    </div>
  );
}
const prompts = [
  "Show my overdue tasks",
  "How many tasks are completed?",
  "Show workspace setup progress",
  "Show today's scheduled tasks",
];
export function AstraPanel({
  b,
  history,
  ask,
}: {
  b: Board;
  history: string[][];
  ask: (item: string[]) => void;
}) {
  const [q, set] = useState("");
  async function respond(q: string) {
    const t = q.toLowerCase();
    if(b.uid!=="demo"&&billingIntent.test(t)){
      set("")
      try{
        const response=await identityFetch("/api/identity/billing",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({org:b.org,kind:"read"})})
        if(!response.ok)throw Error()
        ask([q,billingAnswer(t,await response.json(),b.profile.zone,b.profile.locale)])
      }catch{ask([q,"Billing unavailable. Please retry."])}
      return
    }
    if(b.uid!=="demo"&&/setting|password|security|authenticator|api key|branding|पासवर्ड|सेटिंग|सुरक्षा|सूचना|notification preference|2fa/.test(t)){
      const admin=["OWNER","ADMIN"].includes(b.role)
      const section=/password|security|authenticator|पासवर्ड|सुरक्षा|2fa/.test(t)?"Security":/notification|सूचना/.test(t)?"Notifications":/api key/.test(t)?"Developer":/branding/.test(t)?"Business":"Personal"
      const blocked=["Developer","Business"].includes(section)&&(!admin||b.profile.restricted?.includes(section==="Developer"?"Integrations":"Preferences"))
      const hindi=/[ऀ-ॿ]/.test(t)||b.profile.locale==="Hindi",mix=/kaise|kaha|kya|karo|badal|karu/.test(t)||b.profile.locale==="Hinglish"
      const tip=blocked?hindi?"अपने एडमिन से संपर्क करें।":mix?"Admin se sampark karein.":"Ask a workspace administrator for access.":hindi?"सेटिंग में "+section+" खोलें और बदलाव की पुष्टि करें।":mix?"Settings mein "+section+" kholen aur change confirm karein.":"Open Settings → "+section+" and confirm your changes there."
      ask([q,tip]);set("");return
    }
    if(b.uid!=="demo"&&/team|members|available|workload|busy|काम|व्यस्त|सदस्य|टीम|उपलब्ध|खाली|kaam/.test(t)){
      set("")
      try{
        const response=await identityFetch("/api/identity/team",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({org:b.org,kind:"read"})})
        if(!response.ok)throw Error()
        const {answerTeam}=await import("../lib/team-model")
        ask([q,answerTeam(t,(await response.json()).members,["OWNER","ADMIN","MANAGER"].includes(b.role))])
      }catch{ask([q,"Team unavailable. Please retry."])}
      return
    }
    if (
      b.uid !== "demo" &&
      /lead|follow.?up|deal|closing|revenue|customer|interested|property/.test(
        t,
      )
    ) {
      set("");
      try {
        const v = await request<{ answer: string }>(b.org, {
          kind: "ask",
          question: q,
        });
        ask([q, v.answer]);
      } catch {
        ask([q, "CRM unavailable. Please retry."]);
      }
      return;
    }
    const rows = b.tasks.filter((r) =>
      t.includes("overdue")
        ? r.assignee === b.uid && !r.done && r.due && r.due < b.today
        : r.due === b.today,
    );
    const completed = b.tasks.filter((r) => r.done).length;
    const answer = /setup|progress/.test(t)
      ? b.checks.filter(Boolean).length + " of 8 setup steps complete."
      : /complet|finished/.test(t)
        ? `${completed} completed ${completed === 1 ? "task" : "tasks"} in this workspace.`
        : /overdue|today|schedule/.test(t)
          ? rows
              .map((r) => r.title + " · " + r.due + (r.done ? " ✓" : ""))
              .join("\n") || "No matching tasks."
          : "I can check tasks and workspace setup. Try one of the suggested questions.";
    ask([q, answer]);
    set("");
  }
  return (
    <div className="dform">
      <small>
        Local answers · {b.profile.business} · {b.profile.zone}
      </small>
      <form
        className="df"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim()) respond(q);
        }}
      >
        <input
          aria-label="Ask Astra"
          value={q}
          maxLength={240}
          placeholder="Ask about your tasks…"
          onChange={(e) => set(e.target.value)}
        />
        <button className="dbtn dsolid">Ask</button>
      </form>
      {(b.uid === "demo"
        ? prompts
        : [
            ...prompts,
            "What is my plan and remaining quota?",
            "Show my hot leads",
            "Which leads require follow-up today?",
            "Show total won revenue",
          ]
      ).map((s) => (
        <button className="dbtn" key={s} onClick={() => respond(s)}>
          {s}
        </button>
      ))}
      <div aria-live="polite">
        {history.map(([a, v], i) => (
          <div className="dp" key={i}>
            <b>{a}</b>
            <p style={{ whiteSpace: "pre-line" }}>{v}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
