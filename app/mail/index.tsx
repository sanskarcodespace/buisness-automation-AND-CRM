"use client";
import { useState, useEffect, useRef } from "react";
import {
  ArrowLeft,
  ClipboardList,
  Inbox,
  Paperclip,
  Search,
  Send,
  SlidersHorizontal,
  UserRound,
  RefreshCw,
  Globe,
  Mail,
  MessageCircle,
  Camera,
  Bookmark,
  Plus,
  X,
} from "lucide-react";
import { post } from "../lib/bot-model";
import {
  channels,
  priorities,
  statuses,
  downloadFile,
  encodeFile,
  extensions,
  type Detail,
  type Customer,
  type Mailbox,
  type Upload,
  type Snippet,
} from "../lib/mail-model";
import type { Board } from "../lib/board";
import { simulation, empty, type Command, type Query } from "./simulation";
import "./mail.css";
const path = "/api/identity/inbox";
import { messageTime } from "../lib/mail-model";
type Props = {
  b: Board;
  open: (id: string) => void;
  badge: (n: number) => void;
  start: string;
  simulate: boolean;
};
function Channel({ name }: { name: string }) {
  const Icon =
    name === "Website"
      ? Globe
      : name === "Email"
        ? Mail
        : name === "Instagram"
          ? Camera
          : MessageCircle;
  return <Icon size={14} aria-hidden />;
}
export default function MailboxView({
  b,
  open,
  badge,
  start,
  simulate,
}: Props) {
  const [channel, switchTo] = useState(simulate ? "Simulation" : "Website"),
    [sim] = useState(simulation),
    [q, update] = useState(empty),
    [filters, expand] = useState(false),
    [id, select] = useState(start),
    [box, set] = useState<Mailbox>(),
    [rev, reload] = useState(0),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [refreshing, loading] = useState(false);
  const local = channel !== "Website",
    org = b.org;
  const data = local ? sim.list(channel, id, q) : box,
    t = data?.selected?.id === id ? data.selected : null;
  const lock = useRef(false);
  const pane = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const viewport = window.visualViewport,
      el = pane.current;
    if (!id || !viewport || !el) return;
    const size = () => {
      el.style.setProperty("--chat-height", viewport.height + "px");
      el.style.setProperty("--chat-top", viewport.offsetTop + "px");
    };
    size();
    viewport.addEventListener("resize", size);
    viewport.addEventListener("scroll", size);
    return () => {
      viewport.removeEventListener("resize", size);
      viewport.removeEventListener("scroll", size);
    };
  }, [id]);
  function filter(v: Partial<Query>) {
    update({ ...q, page: 0, ...v });
  }
  function change(c: string) {
    switchTo(c);
    update(empty);
    select("");
    fail("");
    reload((r) => r + 1);
  }
  useEffect(() => {
    if (local) return;
    let active = true,
      running = false;
    const load = async () => {
      if (running || !active || document.hidden) return;
      running = true;
      try {
        const result = await post<Mailbox>(path, {
          org,
          change: { kind: "list", id, ...q },
        });
        if (!active) return;
        set(result);
        badge(result.unread);
        if (q.page && !result.rows.length) update({ ...q, page: q.page - 1 });
        if (result.selected?.unread && document.hasFocus()) {
          await post(path, {
            org,
            change: { kind: "seen", id, inbound: result.selected.inbound },
          });
          if (active) {
            badge(Math.max(0, result.unread - result.selected.unread));
            set({
              ...result,
              unread: Math.max(0, result.unread - result.selected.unread),
              selected: { ...result.selected, unread: 0 },
              rows: result.rows.map((v) =>
                v.id === id ? { ...v, unread: 0 } : v,
              ),
            });
          }
        }
      } catch (e) {
        if (active) fail((e as Error).message);
      } finally {
        running = false;
        if (active) loading(false);
      }
    };
    const timer = setTimeout(load, q.search || q.label ? 230 : 0),
      poll = setInterval(load, 3000);
    window.addEventListener("focus", load);
    return () => {
      active = false;
      clearTimeout(timer);
      clearInterval(poll);
      window.removeEventListener("focus", load);
    };
  }, [q, org, id, rev, local, badge]);
  async function act(command: Command) {
    if (lock.current) return false;
    lock.current = true;
    wait(true);
    fail("");
    try {
      const a = { id, ...command };
      if (local) sim.apply(a, b.uid);
      else await post(path, { org, change: a });
      if (
        a.kind === "seen" ||
        (a.kind === "assign" && b.role === "AGENT" && a.assignee !== b.uid)
      )
        select("");
      reload((n) => n + 1);
      return true;
    } catch (e) {
      fail((e as Error).message);
      return false;
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  async function download(file: string) {
    try {
      const f = local
        ? sim.files.get(file)
        : await post<Upload>(path, { org, change: { kind: "file", file } });
      if (f) downloadFile(f);
    } catch (e) {
      fail((e as Error).message);
    }
  }
  return (
    <div ref={pane} className={"om" + (id ? " om-open" : "")}>
      <div className="om-tabs">
        {["Website", "Simulation", ...channels.slice(1)].map((c) => (
          <button
            key={c}
            aria-pressed={channel === c}
            onClick={() => change(c)}
          >
            <Channel name={c} />
            {c === "Simulation" ? "All simulations" : c}
            {c !== "Website" && c !== "Simulation" && <small>Sim</small>}
          </button>
        ))}
      </div>
      {local && (
        <div className="om-warning">
          Simulation only · No external connection. Replies, files and changes
          stay in this inbox until you leave.
        </div>
      )}
      {error && (
        <div role="alert" className="derror">
          {error}{" "}
          <button
            onClick={() => {
              fail("");
              reload((n) => n + 1);
            }}
          >
            Retry
          </button>
        </div>
      )}
      <div className="om-layout">
        <aside className="om-list">
          <div className="om-head">
            <strong>{local ? "Simulated" : "Website"} chats</strong>
            <span className="om-chip">{data?.unread ?? 0} unread</span>
            <button
              title="Refresh"
              aria-label="Refresh conversations"
              onClick={() => {
                loading(!local);
                reload((n) => n + 1);
              }}
            >
              <RefreshCw size={15} />
            </button>
          </div>
          <div className="om-tools">
            <label>
              <Search size={15} />
              <input
                placeholder="Search conversations"
                aria-label="Search conversations"
                value={q.search}
                onChange={(e) => filter({ search: e.target.value })}
              />
            </label>
            <button
              aria-label="Filters"
              aria-expanded={filters}
              aria-pressed={filters}
              onClick={() => expand(!filters)}
            >
              <SlidersHorizontal size={16} />
            </button>
          </div>
          <div className="om-row om-quick">
            <button
              aria-pressed={JSON.stringify(q) === JSON.stringify(empty)}
              onClick={() => update(empty)}
            >
              All
            </button>
            <button
              aria-pressed={q.unread}
              onClick={() => filter({ unread: !q.unread })}
            >
              Unread
            </button>
            <button
              aria-pressed={q.owner === b.uid}
              onClick={() => filter({ owner: q.owner === b.uid ? "" : b.uid })}
            >
              Mine
            </button>
            <button
              aria-pressed={q.state === "Waiting"}
              onClick={() => filter({ state: q.state ? "" : "Waiting" })}
            >
              Waiting
            </button>
          </div>
          {filters && (
            <div className="om-filters">
              <select
                aria-label="Filter by assignee"
                value={q.owner}
                onChange={(e) => filter({ owner: e.target.value })}
              >
                <option value="">All members</option>
                <option value="none">Unassigned</option>
                {b.members.map((v) => (
                  <option key={v.uid} value={v.uid}>
                    {v.name}
                  </option>
                ))}
              </select>
              {(["status", "priority", "state"] as const).map((k) => (
                <select
                  aria-label={"Filter " + k}
                  key={k}
                  value={q[k]}
                  onChange={(e) => filter({ [k]: e.target.value })}
                >
                  <option value="">
                    {k === "state"
                      ? "All handlers"
                      : k === "status"
                        ? "All statuses"
                        : "All priorities"}
                  </option>
                  {(k === "status"
                    ? statuses
                    : k === "priority"
                      ? priorities
                      : ["Team", "Waiting", "Bot"]
                  ).map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              ))}
              <input
                aria-label="Filter label"
                placeholder="Filter labels"
                value={q.label}
                onChange={(e) => filter({ label: e.target.value })}
              />
            </div>
          )}
          <div className="om-scroll">
            {!data || refreshing ? (
              <div className="dskeleton">Loading chats…</div>
            ) : !data.rows.length ? (
              <p>
                {data.total
                  ? "No matches."
                  : "No conversations here. Check your filters or start a website chat."}
              </p>
            ) : (
              data.rows.map((v) => (
                <button
                  className="om-thread"
                  key={v.id}
                  aria-pressed={id === v.id}
                  onClick={() => {
                    if (local)
                      sim.apply(
                        { kind: "seen", id: v.id, inbound: v.inbound },
                        b.uid,
                      );
                    select(v.id);
                    fail("");
                  }}
                >
                  <span className="om-row">
                    <strong>{v.name}</strong>
                    {v.unread > 0 && <span className="om-dot">{v.unread}</span>}
                    <small>{messageTime(v.modified, b.profile.zone)}</small>
                  </span>
                  <span className="om-last">{v.last}</span>
                  <span className="om-row">
                    <Channel name={v.channel} />
                    <small>
                      {v.channel} ·{" "}
                      {v.state === "Waiting" ? "Waiting for team" : v.status}
                    </small>
                    {v.priority !== "Normal" && (
                      <small className="om-hot">{v.priority}</small>
                    )}
                    {v.labels.slice(0, 2).map((s) => (
                      <small className="om-chip" key={s}>
                        {s}
                      </small>
                    ))}
                  </span>
                </button>
              ))
            )}
          </div>
          {(q.page > 0 || (data?.total || 0) > 40) && (
            <div className="om-row">
              <button
                disabled={!q.page}
                onClick={() => filter({ page: q.page - 1 })}
              >
                Previous
              </button>
              {q.page + 1}
              <button
                disabled={(q.page + 1) * 40 >= (data?.total || 0)}
                onClick={() => filter({ page: q.page + 1 })}
              >
                Next
              </button>
            </div>
          )}
        </aside>
        {t ? (
          <Conversation
            key={t.id}
            {...{ t, b, act, download, busy, local, open }}
            snippets={data!.snippets}
            close={() => select("")}
          />
        ) : (
          <div className="om-empty">
            <Inbox size={32} />
            <strong>
              {id ? "Opening conversation…" : "Select a conversation"}
            </strong>
            <p>
              {id
                ? "If unavailable, return to the conversation list."
                : "Read messages, review customer details and coordinate replies here."}
            </p>
            {id && <button onClick={() => select("")}>Back to chats</button>}
          </div>
        )}
      </div>
    </div>
  );
}
type Controls = {
  t: Detail;
  b: Board;
  act: (a: Command) => Promise<boolean>;
  busy: boolean;
  local: boolean;
  open: (id: string) => void;
};

function Conversation(
  props: Controls & {
    close: () => void;
    snippets: Snippet[];
    download: (id: string) => void;
  },
) {
  const { t, b, act, busy, local, close, snippets, download } = props;
  const [info, toggle] = useState(false),
    [note, mode] = useState(false),
    [draft, type] = useState(""),
    [memo, write] = useState(""),
    [file, attach] = useState<Upload>(),
    [error, fail] = useState(""),
    [saved, library] = useState(false);
  const [agents,agentsList]=useState<{name:string;id:string}[]>()
  const [agent,chooseAgent]=useState("")
  const [question,ask]=useState("")
  const [testing,test]=useState(false)
  async function simulateAgent(){
    test(true)
    fail("")
    try {
      if(!agents) agentsList(await post("/api/identity/agents",{org:b.org,change:{kind:"simulators"}}))
      else {
        const turn=await post<import("../lib/agent-model").Turn>("/api/identity/agents",{org:b.org,change:{kind:"simulate",id:agent,text:question,channel:t.channel}})
        if(t.state==="Bot"&&t.status!=="Resolved")await act({kind:"agent",turn})
        ask("")
      }
    }catch(e){fail((e as Error).message)}finally{test(false)}
  }
  const log = useRef<HTMLDivElement>(null),
    can = b.role !== "VIEWER",
    contact = t.customer;
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [t.messages.length, t.notes.length]);
  const author = (key: string) =>
    b.members.find((v) => v.uid === key)?.name || "Team";
  return (
    <div className={"om-convo" + (info ? " om-detail" : "")}>
      <div className="om-chat">
        <div className="om-head">
          <button aria-label="Back to chats" onClick={close}>
            <ArrowLeft size={16} />
          </button>
          <div className="om-grow">
            <strong>{t.name}</strong>
            <small>
              {t.botName} ·{" "}
              {t.state === "Waiting"
                ? "Handoff requested"
                : t.state === "Team"
                  ? "Team handling"
                  : "AI · local rules"}{" "}
              · {t.status}
            </small>
          </div>
          <button
            aria-label="Customer and conversation details"
            title="Customer details"
            aria-pressed={info}
            onClick={() => toggle(!info)}
          >
            <UserRound size={16} /> Details
          </button>
        </div>
        <div className="om-bar om-row">
          {local&&t.state==="Bot"&&t.status!=="Resolved"&&["OWNER","ADMIN","MANAGER"].includes(b.role)&&!b.profile.restricted?.includes("Studio")&&
          <details><summary>Test AI agent</summary>
          {agents?.length===0?<small>Publish an agent first.</small>:<>
          {agents&&<><select aria-label="Published agent" value={agent} onChange={e=>chooseAgent(e.target.value)}><option value="">Choose agent</option>{agents.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select>
          <input maxLength={500} placeholder="Simulated visitor message" value={question} onChange={e=>ask(e.target.value)}/></>}
          <button disabled={busy||testing||!!agents&&(!agent||!question.trim())} onClick={simulateAgent}>{agents?"Simulate":"Load published agents"}</button></>}
          </details>}
          <small>
            {t.assignee ? author(t.assignee) : "Unassigned"} · {t.priority}
          </small>
          {can && (
            <button
              disabled={busy}
              onClick={() =>
                act({ kind: t.state === "Team" ? "resume" : "take" })
              }
            >
              {t.state === "Team" ? "Return to AI" : "Take over"}
            </button>
          )}
          {can && (
            <button
              disabled={busy}
              onClick={() =>
                act({
                  kind: "status",
                  value: t.status === "Resolved" ? "Open" : "Resolved",
                })
              }
            >
              {t.status === "Resolved" ? "Reopen" : "Resolve"}
            </button>
          )}
          <button
            title="Mark unread"
            disabled={busy || !t.inbound}
            onClick={() =>
              act({ kind: "seen", inbound: Math.max(0, t.inbound - 1) })
            }
          >
            Mark unread
          </button>
        </div>
        <div className="om-log" ref={log} role="log" aria-label="Messages">
          {t.messages.map((m, i) => (
            <div key={i} className={"om-msg " + m.role}>
              <small>
                {m.role === "Visitor"
                  ? t.name
                  : m.role === "Bot"
                    ? "Assistant"
                    : m.role}
                {m.at ? " · " + messageTime(m.at, b.profile.zone) : ""}
              </small>
              <div>
                {m.body}
                {m.cite && <small>{m.cite}</small>}
                {m.file && (
                  <button onClick={() => download(m.file!.id)}>
                    <Paperclip size={14} />
                    {m.file.name} ↓
                  </button>
                )}
              </div>
            </div>
          ))}
          {t.notes.length > 0 && (
            <details className="om-notes" open={note}>
              <summary>Internal notes · {t.notes.length}</summary>
              {t.notes.map((v, i) => (
                <div key={i}>
                  <small>
                    {author(v.author)} · {messageTime(v.at, b.profile.zone)}
                  </small>
                  <p>{v.text}</p>
                </div>
              ))}
            </details>
          )}
        </div>
        {can ? (
          <form
            className={"om-compose" + (note ? " internal" : "")}
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              if (note) {
                if (
                  memo.trim() &&
                  (await act({ kind: "note", text: memo.trim() }))
                )
                  write("");
              } else if (
                (draft.trim() || file) &&
                (await act({ kind: "reply", text: draft.trim(), file }))
              ) {
                type("");
                attach(undefined);
                library(false);
              }
            }}
          >
            <div className="om-row">
              <button
                type="button"
                aria-pressed={!note}
                onClick={() => mode(false)}
              >
                Reply
              </button>
              <button
                type="button"
                aria-pressed={note}
                onClick={() => mode(true)}
              >
                <ClipboardList size={14} />
                Internal note
              </button>
              {!note && (
                <button
                  type="button"
                  aria-label="Saved replies"
                  title="Saved replies"
                  aria-pressed={saved}
                  onClick={() => library(!saved)}
                >
                  <Bookmark size={16} />
                </button>
              )}
              {!note && (
                <label
                  className="om-file"
                  title="Attach PDF, TXT, PNG or JPEG up to 500 KB"
                >
                  <Paperclip size={16} />
                  <input
                    aria-label="Attach file"
                    type="file"
                    accept={extensions}
                    disabled={busy}
                    onChange={async (e) => {
                      const v = e.target.files?.[0];
                      e.target.value = "";
                      if (!v) return;
                      try {
                        attach(await encodeFile(v));
                        fail("");
                      } catch (e) {
                        fail((e as Error).message);
                      }
                    }}
                  />
                </label>
              )}
            </div>
            {!note && saved && (
              <div className="om-saved">
                <strong>My saved replies</strong>
                {snippets.map((v) => (
                  <div className="om-row" key={v.id}>
                    <button
                      type="button"
                      title={v.body}
                      onClick={() => {
                        type(v.body);
                        library(false);
                      }}
                    >
                      {v.title}
                    </button>
                    <button
                      type="button"
                      aria-label={"Delete " + v.title}
                      onClick={() => {
                        if (confirm("Delete saved reply?"))
                          act({ kind: "removeSnippet", id: v.id });
                      }}
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  disabled={!draft.trim() || busy}
                  onClick={() => {
                    const title = prompt("Name this saved reply")?.trim();
                    if (
                      title &&
                      (!snippets.some((v) => v.title === title) ||
                        confirm("Replace this saved reply?"))
                    )
                      act({ kind: "snippet", title, text: draft });
                  }}
                >
                  <Plus size={14} />
                  Save current draft
                </button>
              </div>
            )}
            {!note && file && (
              <button type="button" onClick={() => attach(undefined)}>
                {file.name}
                <X size={14} />
              </button>
            )}
            {error && <small role="alert">{error}</small>}
            <textarea
              required={note || !file}
              aria-label={note ? "Internal note" : "Reply"}
              disabled={busy}
              maxLength={1200}
              rows={2}
              value={note ? memo : draft}
              onChange={(e) => (note ? write : type)(e.target.value)}
              placeholder={note ? "Private to your team…" : "Write a reply…"}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey))
                  e.currentTarget.form?.requestSubmit();
              }}
            />
            <div className="om-row">
              <small>
                {local
                  ? "Simulation only"
                  : note
                    ? "Hidden from visitor"
                    : "Replies switch to team handling"}
              </small>
              <button
                className="om-send"
                disabled={
                  busy || (note ? !memo.trim() : !draft.trim() && !file)
                }
              >
                <Send size={14} />
                {note ? "Add note" : local ? "Simulate" : "Send"}
              </button>
            </div>
          </form>
        ) : (
          <p>Read-only access</p>
        )}
      </div>
      {info && (
        <aside className="om-profile">
          <div className="om-head">
            <strong>Customer details</strong>
            <button aria-label="Close details" onClick={() => toggle(false)}>
              <X size={16} />
            </button>
          </div>
          <div className="om-stack">
            <strong>{t.name}</strong>
            {contact ? (
              <>
                <small>
                  {[contact.company, contact.email, contact.phone]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
                <span>{contact.stage}</span>
                <button onClick={() => props.open(contact.id)}>
                  Open CRM profile ↗
                </button>
              </>
            ) : (
              <small>
                {local ? "Simulated visitor" : "No visible linked contact"}
              </small>
            )}
            {!local && can && <LinkContact {...props} />}
            <label>
              Assigned to
              <select
                disabled={!can || busy || (b.role === "AGENT" && !!t.assignee)}
                value={t.assignee || ""}
                onChange={(e) =>
                  act({ kind: "assign", assignee: e.target.value || null })
                }
              >
                <option value="">Unassigned</option>
                {b.members
                  .filter(
                    (m) =>
                      m.canReply !== false &&
                      (b.role !== "AGENT" || m.uid === b.uid),
                  )
                  .map((m) => (
                    <option key={m.uid} value={m.uid}>
                      {m.name}
                    </option>
                  ))}
              </select>
            </label>
            {(["priority", "status"] as const).map((k) => (
              <label key={k}>
                {k === "status" ? "Status" : "Priority"}
                <select
                  disabled={!can || busy}
                  value={t[k]}
                  onChange={(e) => act({ kind: k, value: e.target.value })}
                >
                  {(k === "priority" ? priorities : statuses).map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            ))}
            <strong>Labels</strong>
            <div className="om-row">
              {t.labels.map((s) => (
                <button
                  key={s}
                  disabled={!can || busy}
                  onClick={() =>
                    act({
                      kind: "labels",
                      value: t.labels.filter((v) => v !== s),
                    })
                  }
                >
                  {s} {can && <X size={12} />}
                </button>
              ))}
            </div>
            {can && (
              <form
                className="om-row"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget,
                    v = String(new FormData(form).get("label")).trim();
                  if (
                    v &&
                    (await act({
                      kind: "labels",
                      value: [...new Set([...t.labels, v])],
                    }))
                  )
                    form.reset();
                }}
              >
                <input
                  placeholder="New label"
                  aria-label="New label"
                  name="label"
                  required
                  maxLength={32}
                />
                <button disabled={busy} aria-label="Add label">
                  <Plus size={15} />
                </button>
              </form>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
function LinkContact({ t, b, act, busy }: Controls) {
  const [search, type] = useState(""),
    [rows, set] = useState<Customer[]>([]),
    [error, fail] = useState("");
  useEffect(() => {
    if (!search.trim()) return;
    let active = true;
    const timer = setTimeout(
      () =>
        post<{ contacts: Customer[] }>(path, {
          org: b.org,
          change: { kind: "contacts", search },
        })
          .then((v) => {
            if (active) {
              set(v.contacts);
              fail(v.contacts.length ? "" : "No matching contacts");
            }
          })
          .catch((e) => {
            if (active) fail(e.message);
          }),
      250,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, b.org]);
  if (t.customer)
    return (
      <button
        disabled={busy}
        onClick={() => {
          if (confirm("Unlink the CRM profile from this conversation?"))
            act({ kind: "link", contact: null });
        }}
      >
        Unlink contact
      </button>
    );
  return (
    <>
      <input
        placeholder="Find CRM contact"
        aria-label="Find CRM contact"
        value={search}
        onChange={(e) => {
          set([]);
          type(e.target.value);
          fail("");
        }}
      />
      {error && <small>{error}</small>}
      {rows.map((v) => (
        <button
          key={v.id}
          disabled={busy}
          onClick={() => {
            if (confirm("Link this conversation to " + v.name + "?"))
              act({ kind: "link", contact: v.id });
          }}
        >
          {v.name} · {v.email}
        </button>
      ))}
    </>
  );
}
