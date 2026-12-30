import { useState } from "react";
import { channels, people } from "./data";
import {
  MessageCircleMore,
  Inbox,
  Users,
  Workflow,
  ChartNoAxesCombined,
  Search,
  Send,
  Clock3,
  Sparkles,
  CheckCheck,
  PanelRight,
  ArrowLeft,
} from "lucide-react";
export function Mark() {
  return (
    <span className="mark" aria-hidden>
      <i />
      <i />
      <i />
    </span>
  );
}
export function Channel({ i }: { i: number }) {
  return (
    <span role="img" aria-label={channels[i]} className={"ch c" + i}>
      {i === 0 ? (
        <svg viewBox="0 0 32 32" fill="white">
          <path
            d="M3 29l2-7a13 13 0 1 1 5 5zm3-3 4.5-1.3A10.5 10.5 0 1 0 7.4 22z"
            fillRule="evenodd"
          />
          <path d="M11 9q1-.6 2 2l1 2-1.6 2q1 3 5 4l2-2 4 2q0 5-6 3-7-3-9-9 0-3 2-4" />
        </svg>
      ) : i === 1 ? (
        <svg viewBox="0 0 32 32" fill="none" stroke="white" strokeWidth="2.6">
          <rect x="5" y="5" width="22" height="22" rx="7" />
          <circle cx="16" cy="16" r="5.3" />
          <circle cx="23" cy="9.5" r=".5" />
        </svg>
      ) : i === 2 ? (
        <svg viewBox="0 0 32 32">
          <path fill="white" d="M4 21l9-11 6 4 9-4-9 11-6-4z" />
        </svg>
      ) : (
        <MessageCircleMore />
      )}
    </span>
  );
}
export function Avatar({ i }: { i: number }) {
  return (
    <span className={"avatar a" + i}>
      {people[i][0].split(" ").map((s) => s[0])}
      <Channel i={i} />
    </span>
  );
}
export function Box({
  full = false,
  initial = -1,
}: {
  full?: boolean;
  initial?: number;
}) {
  const [id, pick] = useState(Math.max(0, initial)),
    [filter, set] = useState(initial),
    [q, search] = useState(""),
    [profile, toggle] = useState(false),
    [list, show] = useState(false),
    [state, update] = useState(() =>
      people.map((p, i) => ({
        unread: i !== initial && (i === 1 || i === 3),
        human: false,
        owner: String(p[8]),
        messages: [] as string[],
      })),
    );
  const p = people[id],
    s = state[id],
    patch = (x: Partial<typeof s>, idx = id) =>
      update((old) => old.map((o, i) => (i === idx ? { ...o, ...x } : o)));
  const items = people
    .map((p, i) => ({ p, i }))
    .filter(
      ({ p, i }) =>
        (filter < 0 || i === filter) &&
        [...p, ...state[i].messages]
          .join(" ")
          .toLowerCase()
          .includes(q.toLowerCase()),
    );
  return (
    <div
      className={"box " + (profile ? "profile " : "") + (list ? "listing" : "")}
    >
      <aside>
        <Mark />
        {[Inbox, Users, Workflow, ChartNoAxesCombined].map((Icon, i) => (
          <a
            aria-label={["Inbox", "CRM", "Builder", "Analytics"][i]}
            key={i}
            href={"#" + ["inbox", "crm", "builder", "analytics"][i]}
          >
            <Icon size={20} />
          </a>
        ))}
      </aside>
      <div className="threads">
        <div className="bar">
          <strong>Inbox</strong>
          <span className="tag">
            {state.filter((o) => o.unread).length} unread
          </span>
          <button
            aria-label="Search inbox"
            onClick={() =>
              document.getElementById(full ? "query" : "find")?.focus()
            }
          >
            <Search size={17} />
          </button>
        </div>
        <div className="search">
          <Search size={15} />
          <input
            id={full ? "query" : "find"}
            placeholder="Search conversations"
            aria-label="Search conversations"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </div>
        {full && (
          <div className="row filters">
            {["All", ...channels].map((c, i) => (
              <button
                key={c}
                aria-pressed={filter === i - 1}
                aria-label={c}
                onClick={() => {
                  set(i - 1);
                  search("");
                  if (i) {
                    pick(i - 1);
                    patch({ unread: false }, i - 1);
                  }
                }}
              >
                {i ? <Channel i={i - 1} /> : "All"}
              </button>
            ))}
          </div>
        )}
        {items.map(({ p, i }) => (
          <button
            key={i}
            className={"thread " + (i === id ? "active" : "")}
            onClick={() => {
              pick(i);
              patch({ unread: false }, i);
              show(false);
              toggle(false);
            }}
          >
            <Avatar i={i} />
            <span>
              <small>{["10:32", "10:28", "10:15", "09:56"][i]}</small>
              <b>{p[0]}</b>
              {state[i].unread && <i aria-label="Unread" />}
              <em>{state[i].messages.at(-1) || p[3]}</em>
            </span>
          </button>
        ))}
        {!items.length && <p>No matches</p>}
      </div>
      <div className="room">
        <div className="bar">
          <button
            className="mobile"
            aria-label="Conversation list"
            onClick={() => show(true)}
          >
            <ArrowLeft />
          </button>
          <Avatar i={id} />
          <div>
            <b>{p[0]}</b>
            <small className="online">● Online</small>
          </div>
          <button className="tag" onClick={() => patch({ human: !s.human })}>
            <Sparkles size={14} />
            {s.human ? "Human" : "AI active"}
          </button>
          <button
            aria-label="Customer profile"
            className="compact"
            onClick={() => toggle(true)}
          >
            <PanelRight size={18} />
          </button>
        </div>
        <div className="messages" key={id}>
          <div className="today">Today</div>
          <div>
            {p[1]}
            <small>10:30 AM</small>
          </div>
          <div className="reply">
            <b>
              <Sparkles size={13} /> Astra AI
            </b>
            Of course! {p[2]}
            <small>
              10:31 AM <CheckCheck size={14} />
            </small>
          </div>
          <div>
            {p[3]}
            <small>10:32 AM</small>
          </div>
          {s.messages.map((m, i) => (
            <div className="reply" key={i}>
              {m}
              <small>Sent locally</small>
            </div>
          ))}
        </div>
        <form
          key={p[0]}
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget,
              m = String(new FormData(f).get("text")).trim();
            if (m) {
              patch({ messages: [...s.messages, m], unread: false });
              f.reset();
              requestAnimationFrame(() => {
                const a = f.previousElementSibling!;
                a.scrollTop = a.scrollHeight;
              });
            }
          }}
        >
          <input
            required
            name="text"
            aria-label="Sample message"
            maxLength={300}
            placeholder="Type a message…"
          />
          <button aria-label="Send sample">
            <Send size={16} />
          </button>
        </form>
      </div>
      <div className="contact">
        <div className="bar">
          <button
            className="compact"
            onClick={() => toggle(false)}
            aria-label="Close profile"
          >
            <ArrowLeft />
          </button>
          <b>Contact details</b>
          <PanelRight size={17} />
        </div>
        <Avatar i={id} />
        <strong>{p[0]}</strong>
        <span className="tag">{channels[id]}</span>
        <div className="details">
          <div>
            Lead score <b>{p[9]} / 100</b>
          </div>
          <progress value={p[9]} max="100" />
          <div>
            Status <b>{p[6]}</b>
          </div>
          <div>
            Requirement <b>{p[4]}</b>
          </div>
          <div>
            Deal value <b>{p[5]}</b>
          </div>
          <label>
            Assigned to{" "}
            <select
              value={s.owner}
              onChange={(e) => patch({ owner: e.target.value })}
            >
              {["Meera", "Kabir", "Aditi"].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <span className="tag">
            <Clock3 size={14} /> Auto follow-up · {p[7]}
          </span>
          {full && (
            <>
              <p>
                History · Enquiry received via {channels[id]} → {p[6]} ·{" "}
                {s.messages.length} team replies
              </p>
              <button
                className="outline"
                onClick={() => patch({ unread: !s.unread })}
              >
                Mark {s.unread ? "read" : "unread"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
