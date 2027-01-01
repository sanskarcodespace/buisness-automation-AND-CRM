"use client";
import { settingsTime } from "./lib/settings-time";
import {identityFetch, switchWorkspace} from "./lib/session-sync";
import Link from "next/link";
import Image from "next/image";

import { useState, useMemo, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import {
  PanelLeft,
  ChevronDown,
  Bell,
  Search,
  Moon,
  Sun,
  SlidersHorizontal,
  Plus,
  LayoutDashboard,
  Inbox as Mail,
  Contact,
  Columns3,
  ListChecks,
  CalendarDays,
  Bot,
  Workflow,
  BookOpen,
  GitBranch,
  Megaphone,
  ChartNoAxesCombined,
  FileText,
  Sparkles,
  Blocks,
  Users,
  CreditCard,
  Settings,
  X,
  ArrowLeft,
  RefreshCw,
  LogOut,
} from "lucide-react";
import { Logo } from "./account";
import { Mark } from "./inbox";
import { post, message } from "./identity-client";
import type { Board, Change } from "./lib/board";
import {
  dayLabel,
  shift,
  localDay,
  type Task,
  type Conversation,
  widgetRows,
} from "./lib/board-model";
import {
  labels,
  definitions,
  samples,
  demoTasks,
  analyze,
} from "./desk/analytics";
import { Checklist, Metrics, Inbox, Pipeline } from "./desk/widgets";
import { CalendarView, TaskForm, Tasks, fresh } from "./desk/tasks";
import { Preferences, Palette, AstraPanel, Drawer } from "./desk/tools";
import "./desk/dashboard.css";
import { PipelineSummary, SalesSummary } from "./desk/sales-summary";
const Connections = dynamic(() => import("./flows/connections"), {
  ssr: false,
});
const Billing = dynamic(()=>import("./billing"),{loading:()=> <p className="dskeleton">Loading billing…</p>});
const Center = dynamic(()=>import("./settings"),{loading:()=> <p className="dskeleton">Loading settings…</p>});
const Team = dynamic(()=>import("./team"),{loading:()=> <p className="dskeleton">Loading team…</p>});
const Insights = dynamic(()=>import("./insights"),{loading:()=> <p className="dskeleton">Loading insights…</p>});
const Campaigns = dynamic(()=>import("./campaigns"),{loading:()=> <p className="dskeleton">Loading campaigns…</p>});
const Flows = dynamic(() => import("./flows"), {
  ssr: false,
  loading: () => <div className="dp dskeleton">Opening workflows…</div>,
});
const Unified = dynamic(() => import("./mail"), {
  ssr: false,
  loading: () => <div className="dp dskeleton">Opening inbox…</div>,
});
const Providers = dynamic(()=>import("./providers"),{ssr:false})
const Agents = dynamic(()=>import("./agents"),{ssr:false,loading:()=> <div className="dp dskeleton">Loading agents…</div>})
const Studio = dynamic(() => import("./studio"), {
  ssr: false,
  loading: () => <div className="dp dskeleton">Loading studio…</div>,
});
const Crm = dynamic(() => import("./crm"), {
  ssr: false,
  loading: () => <div className="dp dskeleton">Loading CRM…</div>,
});
const Plots = dynamic(() => import("./desk/plots"), {
  ssr: false,
  loading: () => <div className="dp dskeleton">Loading charts…</div>,
});
const groups = [
  [
    "Workspace",
    [
      "Overview",
      "Unified Inbox",
      "Contacts",
      "CRM Pipeline",
      "Tasks",
      "Calendar",
    ],
  ],
  [
    "AI and automation",
    [
      "AI Agents",
      "Chatbot Builder",
      "Knowledge Base",
      "Workflows",
      "Campaigns",
    ],
  ],
  ["Intelligence", ["Analytics", "Reports", "Astra Assistant"]],
  ["Management", ["Integrations", "AI Providers", "Team Members", "Billing", "Settings"]],
] as const;
const pages = groups.flatMap((g) => [...g[1]] as string[]);
const icons = [
  LayoutDashboard,
  Mail,
  Contact,
  Columns3,
  ListChecks,
  CalendarDays,
  Bot,
  GitBranch,
  BookOpen,
  Workflow,
  Megaphone,
  ChartNoAxesCombined,
  FileText,
  Sparkles,
  Blocks,
  Bot,
  Users,
  CreditCard,
  Settings,
];
const upcoming: Record<string, string> = {
  "AI Agents": "Configure assistants and their areas of responsibility.",
  "Chatbot Builder": "Design branching conversations and handovers.",
  "Knowledge Base": "Add verified content for your assistants.",
  Workflows: "Trigger actions from customer events.",
  Campaigns: "Plan targeted outreach and measure engagement.",
  Reports: "Save and export workspace reports.",
  Integrations:
    "Connect messaging channels. Onboarding selections are preferences only.",
  "Team Members": "Invite teammates and manage roles.",
  Billing: "Manage plans, invoices and payment methods.",
};
const ranges = [
  "Today",
  "Yesterday",
  "Last 7 days",
  "Last 30 days",
  "Last 90 days",
  "Custom range",
];
function demoBoard(data: Board): Board {
  return {
    ...data,
    crm: { cohorts: [], recent: [], upcoming: [] },
    uid: "demo",
    name: "Meera Rao",
    photo: "",
    role: "OWNER",
    profile: { ...data.profile, logo: "", business: "Haven Homes" },
    checks: [true, true, true, true, false, false, false, false],
    members: [
      { uid: "demo", name: "Meera Rao" },
      { uid: "demo2", name: "Dev Shah" },
    ],
    tasks: demoTasks(data.today),
    records: samples(data.today),
    notes: [],
  };
}
export function Shell({
  data,
  email,settingsTab,
  start: initialPage = "Overview",
  simulate = false,
  handoff,
}: {
  data: Board;
  email: string;settingsTab?:string;
  start?: string;
  simulate?: boolean;
  handoff?: string;
}) {

  useEffect(()=>{
    try{
      const path=sessionStorage.getItem("relay.plan")
      if(path&&/^\/dashboard\?view=billing&plan=(Free|Starter|Professional|Enterprise)&cycle=(Annual|Monthly)$/.test(path)){
        sessionStorage.removeItem("relay.plan")
        if(location.pathname+location.search!==path)location.replace(path)
      }
    }catch{/* Storage may be unavailable. */}
  },[])
  const [section,openSection]=useState(({security:"Security","security-tests":"Security lab",notifications:"Notifications",developer:"Developer",workspaces:"Workspaces",data:"Data"} as Record<string,string>)[settingsTab??""]??"Personal")
  const [customer, target] = useState("");
  const [live, save] = useState(data),
    [sample, setDemo] = useState<Board | null>(null),
    [page, setPage] = useState(initialPage),
    [panel, show] = useState(""),
    [mobile, menu] = useState(false),
    [fold, collapse] = useState<string[]>([]),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [focus, select] = useState<Task | null>(null),
    [thread, inspect] = useState<Conversation | null>(null),
    [metric, detail] = useState(0),
    [recent, remember] = useState<string[]>([]),
    [chat, ask] = useState<string[][]>([]),
    [range, period] = useState(3),
    [custom, dates] = useState([shift(data.today, -29), data.today]);
  const b = sample ?? live,
    demo = !!sample,
    p = b.prefs,
    today = b.today;
  const [inboxUnread, badge] = useState(0),
    [conversation, jumpTo] = useState("");
  useEffect(() => {
    if (demo || page === "Unified Inbox") return;
    let active = true;
    async function check() {
      if (document.hidden) return;
      try {
        const r = await identityFetch("/api/identity/inbox", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ org: b.org, change: { kind: "badge" } }),
        });
        if (r.ok) {
          const result = await r.json();
          if (active) badge(result.unread);
        }
      } catch {}
    }
    check();
    const timer = setInterval(check, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [demo, b.org, page]);
  const pending = useRef(false);
  const refreshQueued = useRef(false);
  const boardRevision = useRef(0);
  useEffect(() => {
    if (demo) return;
    const control = new AbortController();
    let reading = false;
    async function sync() {
      if (reading || document.hidden || pending.current) return;
      const revision = boardRevision.current;
      reading = true;
      try {
        const res = await identityFetch("/api/identity/notifications", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ org: b.org }),
          signal: control.signal,
        });
        if(res.status===403){location.replace("/dashboard");return}
        if (!res.ok) return;
        const { notes } = await res.json();
        if (control.signal.aborted || revision !== boardRevision.current)
          return;
        save((prev) =>
          prev.org !== b.org ||
          JSON.stringify(prev.notes) === JSON.stringify(notes)
            ? prev
            : { ...prev, notes },
        );
      } catch {
        // Keep the last known state until connectivity returns.
      } finally {
        reading = false;
      }
    }
    const timer = setInterval(sync, 4000);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);
    void sync();
    return () => {
      control.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", sync);
    };
  }, [demo, b.org]);
  const current = b.list.find((w) => w.id === b.org)!;
  const end = range === 5 ? custom[1] : shift(today, range === 1 ? -1 : 0),
    start = range === 5 ? custom[0] : shift(end, 1 - [1, 1, 7, 30, 90][range]);
  const valid =
    !!start &&
    !!end &&
    start <= end &&
    start >= "1900-01-01" &&
    end <= "9999-12-31" &&
    Date.parse(end) - Date.parse(start) < 366 * 86400000;
  const stats = useMemo(
    () =>
      analyze(
        b.records,
        valid ? start : today,
        valid ? end : today,
        demo ? undefined : b.crm.cohorts,
      ),
    [b.records, start, end, today, valid, b.crm.cohorts, demo],
  );
  const notificationTime = useMemo(() => settingsTime(b.profile,"personal"), [b.profile]);
  const unread = b.notes.filter((n) => !n.seen).length;
  function close() {
    show("");
    fail("");
  }
  function open(t: Task) {
    select(t);
    show("Task");
  }
  function go(name: string) {
    menu(false);
    close();
    if (name === "Astra Assistant" || (demo && name === "Settings")) {
      show(name);
      return;
    }
    target("");
    if ((page === "Unified Inbox" || page==="Team Members") && !demo) void send({ kind: "refresh" });
    jumpTo("");
    setPage(name);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  function switchDemo() {
    close();
    menu(false);
    setDemo(demo ? null : demoBoard(live));
    remember([]);
    ask([]);
    select(null);
    inspect(null);
    target("");
    setPage("Overview");
  }
  async function send(change: Change) {
    if (pending.current) {
      if (change.kind === "refresh") refreshQueued.current = true;
      return false;
    }
    fail("");
    if (sample) {
      const d = { ...sample };
      if (change.kind === "layout") d.prefs = change.layout;
      if (change.kind === "alerts") d.enabled = change.alerts;
      if (change.kind === "create")
        d.tasks = [
          { ...change.task, id: crypto.randomUUID(), version: 0 },
          ...d.tasks,
        ];
      if (change.kind === "update")
        d.tasks = d.tasks.map((t) =>
          t.id === change.id ? { ...t, ...change.task } : t,
        );
      if (change.kind === "delete")
        d.tasks = d.tasks.filter((t) => t.id !== change.id);
      setDemo(d);
      return true;
    }
    boardRevision.current++;
    pending.current = true;
    wait(true);
    try {
      const r = await identityFetch("/api/identity/board", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ org: b.org, change }),
      });
      if (r.status === 401) {
        location.replace("/login");
        return false;
      }
      const result = await r.json();
      if (!r.ok) throw new Error(result.error || "Could not save changes.");
      save(result);
      return true;
    } catch (e) {
      fail(message(e));
      return false;
    } finally {
      pending.current = false;
      wait(false);
      if (refreshQueued.current) {
        refreshQueued.current = false;
        void send({ kind: "refresh" });
      }
    }
  }
  async function exit(all: boolean) {
    try {
      await post(all ? "logout-all" : "logout");
      location.replace("/login");
    } catch (e) {
      fail(message(e));
    }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        !document.querySelector(".crm dialog[open]") &&
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "k"
      ) {
        e.preventDefault();
        menu(false);
        show((old) =>
          old === "Task" ? old : old === "Search" ? "" : "Search",
        );
      }
      if (e.key === "Escape") menu(false);
    }
    window.addEventListener("keydown", key);
    const timer = setInterval(() => {
      if (
        !document.hidden &&
        localDay(live.profile.zone) !== live.today &&
        !panel &&
        !pending.current &&
        !sample
      )
        location.reload();
    }, 60000);
    return () => {
      clearInterval(timer);
      window.removeEventListener("keydown", key);
    };
  }, [live.today, live.profile.zone, sample, panel]);
  const actions = { b, busy, send, open, demo };
  const create = () => open(fresh(b));
  const options = [
    ...(b.role === "VIEWER" ? [] : [{ label: "Create task", run: create }]),
    { label: demo ? "Exit demo" : "Explore Demo Data", run: switchDemo },
    ...pages.map((name) => ({ label: name, run: () => go(name) })),
    ...b.tasks.map((t) => ({ label: "Task · " + t.title, run: () => open(t) })),
    ...b.members.map((m) => ({
      label: "Member · " + m.name,
      run: () => go("Team Members"),
    })),
    ...b.records.map((v) => ({
      label: v.name + " · " + v.message,
      run: () => {
        inspect(v);
        show("Conversation");
      },
    })),
  ];
  function viewContact(id: string) {
    go("Contacts");
    target(id);
  }
  const widgets = {
    Metrics: (
      <Metrics currency={b.profile.currency}
        stats={stats}
        detail={(i) => {
          detail(i);
          show("Metric");
        }}
      />
    ),
    Setup: (
      <Checklist
        checks={b.checks}
        pick={(i) =>
          i === 3
            ? go("Tasks")
            : i < 3
              ? show("Profile")
              : go(
                  [
                    "Integrations",
                    "Knowledge Base",
                    "Workflows",
                    "Team Members",
                  ][i - 4],
                )
        }
      />
    ),
    Activity: <Plots stats={stats} extra={false} />,
    Tasks: <Tasks {...actions} short />,
    Inbox: (
      <Inbox
        rows={
          demo
            ? stats.rows
            : [
                ...b.website.filter((v) => v.date >= start && v.date <= end),
                ...stats.rows,
              ]
        }
        open={(v) => {
          if (!demo && b.website.some((t) => t.id === v.id)) {
            go("Unified Inbox");
            jumpTo(v.id);
            return;
          }
          inspect(v);
          show("Conversation");
        }}
      />
    ),
    Pipeline: demo ? (
      <Pipeline rows={stats.rows} />
    ) : (
      <PipelineSummary currency={b.profile.currency} rows={stats.cohort} go={() => go("CRM Pipeline")} />
    ),
    Insights: (
      <>
        <Plots stats={stats} extra />
        {!demo && <SalesSummary b={b} rows={stats.cohort} open={viewContact} />}
      </>
    ),
  };
  const overview = page === "Overview",
    filtered =
      overview ||
      (demo && page === "CRM Pipeline") ||
      (page === "Analytics" && (demo || ["AGENT","VIEWER"].includes(b.role))) ||
      (demo && page === "Unified Inbox");
  const alert = error && (
    <div role="alert" className="derror">
      {error} <button onClick={() => location.reload()}>Reload latest</button>
    </div>
  );
  const nav = (
    <>
      <div className="dbrand">
        {p.mini && !mobile ? (
          <Link href="/" aria-label="Relay">
            <Mark />
          </Link>
        ) : (
          <Logo />
        )}
        <button
          className="dphone"
          aria-label="Close menu"
          onClick={() => menu(false)}
        >
          <X size={18} />
        </button>
      </div>
      {groups.map(([group, items]) => (
        <div key={group}>
          <button
            className="dgroup"
            aria-expanded={!fold.includes(group)}
            onClick={() =>
              collapse(
                fold.includes(group)
                  ? fold.filter((x) => x !== group)
                  : [...fold, group],
              )
            }
          >
            {group}
            <ChevronDown size={13} />
          </button>
          {(!fold.includes(group) || (p.mini && !mobile)) &&
            items.map((name) => {
              const Icon = icons[pages.indexOf(name)],
                n =
                  name === "Tasks"
                    ? b.tasks.filter((t) => !t.done).length
                    : name === "Unified Inbox"
                      ? demo
                        ? stats.rows.filter((r) => !r.read).length
                        : inboxUnread
                      : 0;
              return (
                <button
                  key={name}
                  title={name}
                  aria-label={name}
                  aria-current={name === page ? "page" : undefined}
                  className="dnav"
                  onClick={() => go(name)}
                >
                  <Icon size={17} />
                  <span>{name}</span>
                  {!!n && <small>{n}</small>}
                </button>
              );
            })}
        </div>
      ))}
      <button
        className="dnav"
        disabled={busy}
        title={demo ? "Exit demo" : "Explore Demo Data"}
        onClick={switchDemo}
      >
        <Blocks size={18} />
        <span>{demo ? "Exit demo" : "Explore Demo Data"}</span>
      </button>
    </>
  );
  return (
    <main
      className={
        "desk" +
        (p.dark ? " ddark" : "") +
        (p.compact ? " ddense" : "") +
        (p.mini ? " dmini" : "") +
        (mobile ? " dopen" : "")
      }
    >
      {mobile && (
        <button
          className="dscrim"
          aria-label="Dismiss navigation"
          onClick={() => menu(false)}
        />
      )}
      <aside className="dside" aria-label="Workspace navigation">
        {nav}
      </aside>
      <div className="dbody">
        <div className="dtop">
          <button
            className="dwide"
            aria-label="Toggle sidebar"
            aria-expanded={!p.mini}
            onClick={() =>
              send({ kind: "layout", layout: { ...p, mini: !p.mini } })
            }
          >
            <PanelLeft size={19} />
          </button>
          <button
            className="dphone"
            aria-label="Open navigation"
            onClick={() => menu(true)}
          >
            <PanelLeft size={19} />
          </button>
          <span
            className="dava"
            style={{ background: b.profile.color, color: "white" }}
          >
            {b.profile.logo ? (
              <Image
                unoptimized
                width={34}
                height={34}
                alt="Business logo"
                src={b.profile.logo}
              />
            ) : (
              b.profile.business[0]
            )}
          </span>
          <select
            aria-label="Workspace"
            disabled={demo}
            value={b.org}
            onChange={(e) =>
              void switchWorkspace(e.target.value).catch(e=>fail(message(e)))
            }
          >
            {demo ? (
              <option value={b.org}>Demo workspace</option>
            ) : (
              b.list.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))
            )}
          </select>
          <div className="dsp" />
          <button
            className="dfind"
            aria-label="Search workspace"
            onClick={() => show("Search")}
          >
            <Search size={16} />
            <span>Search</span>
            <kbd>⌘ K</kbd>
          </button>
          <button
            className="dwide"
            title="Toggle theme"
            onClick={() =>
              send({ kind: "layout", layout: { ...p, dark: !p.dark } })
            }
          >
            {p.dark ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button
            className="dphone dastraMobile"
            aria-label="Ask Astra"
            title="Ask Astra"
            onClick={() => show("Astra Assistant")}
          >
            <Sparkles size={19} aria-hidden="true" />
          </button>
          <button
            title="Notifications"
            className="dbell"
            onClick={() => show("Notifications")}
          >
            <Bell size={19} />
            {!!unread && <sup>{unread}</sup>}
          </button>
          <button
            aria-label="Profile"
            className="dava"
            onClick={() => show("Profile")}
          >
            {b.photo ? (
              <Image unoptimized width={34} height={34} alt="" src={b.photo} />
            ) : (
              b.name[0]
            )}
          </button>
        </div>
        {demo && (
          <div className="dsample">
            Demo data · Changes are temporary{" "}
            <button disabled={busy} onClick={switchDemo}>
              Exit demo
            </button>
          </div>
        )}
        <div className="dcontent">
          {!panel && alert}
          <div className="df dhead">
            <div>
              <small>
                {dayLabel(today, {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </small>
              <h1>{overview ? "Welcome, " + b.name.split(" ")[0] : page}</h1>
              <div className="df">
                <b>{b.profile.business}</b>
                <small>· {b.role.toLowerCase()}</small>
                {!demo&&b.profile.openNow!=null&&<small>{b.profile.openNow?"Open now":"Outside business hours"}</small>}
                <small className="dstatus">● {demo ? "Demo" : "Active"}</small>
              </div>
            </div>
            <div className="dsp" />
            {filtered && (
              <select
                aria-label="Date range"
                value={range}
                onChange={(e) => period(+e.target.value)}
              >
                {ranges.map((s, i) => (
                  <option key={s} value={i}>
                    {s}
                  </option>
                ))}
              </select>
            )}
            <button
              className="dbtn"
              title="Refresh workspace"
              disabled={busy || demo}
              onClick={() => send({ kind: "refresh" })}
            >
              <RefreshCw size={16} />
            </button>
            <button
              className="dbtn"
              title="Customise dashboard"
              onClick={() => show("Settings")}
            >
              <SlidersHorizontal size={16} />
            </button>
            {b.role !== "VIEWER" && (
              <button className="dbtn dsolid" onClick={create}>
                <Plus size={16} />
                New task
              </button>
            )}
          </div>
          {filtered && range === 5 && (
            <div className="df">
              <label>
                From{" "}
                <input
                  type="date"
                  value={custom[0]}
                  onChange={(e) => dates([e.target.value, custom[1]])}
                />
              </label>
              <label>
                To{" "}
                <input
                  type="date"
                  value={custom[1]}
                  onChange={(e) => dates([custom[0], e.target.value])}
                />
              </label>
              {!valid && (
                <span role="alert">
                  Choose an ordered range of up to 366 days.
                </span>
              )}
            </div>
          )}
          {filtered && valid && (
            <div className="df dcompare">
              <small>
                Compared with {stats.from} – {stats.to}
              </small>
              <div className="dsp" />
              {!demo && (
                <button disabled={busy} onClick={switchDemo}>
                  Explore Demo Data <ChevronDown size={14} />
                </button>
              )}
            </div>
          )}
          {filtered && !valid ? null : overview ? (
            <div className="dgrid">
              {widgetRows(p).map(({ name: w, half }) => (
                <div className={half ? "dhalf" : "dfull"} key={w}>
                  {widgets[w]}
                </div>
              ))}
              {p.hidden.length === p.order.length && (
                <button className="dbtn" onClick={() => show("Settings")}>
                  Show widgets
                </button>
              )}
            </div>
          ) : page==="AI Providers"&&!demo?<Providers key={b.org} b={b}/>:page==="AI Agents"&&!demo?<Agents key={b.org} b={b} lab={settingsTab==="agent-tests"}/>:page==="Billing"&&!demo?<Billing key={b.org} b={b} lab={settingsTab==="billing-tests"}/>:page==="Settings"&&!demo?(<Center key={b.org+section} actions={actions} initial={section} go={go}/>):page==="Team Members"&&!demo?(
            <Team key={b.org} b={b}/>
          ) : page === "Tasks" ? (
            <Tasks {...actions} />
          ) : page === "Calendar" ? (
            <CalendarView {...actions} />
          ) : page === "Integrations" && !demo ? (
            <Connections b={b} key={b.org} />
          ) : page==="Campaigns"&&!demo?(<Campaigns key={b.org} org={b.org} role={b.role} zone={b.profile.zone}/>): page === "Workflows" && !demo ? (
            <Flows key={b.org} b={b} />
          ) : page === "Unified Inbox" ? (
            demo ? (
              widgets.Inbox
            ) : (
              <Unified
                key={b.org}
                b={b}
                open={viewContact}
                badge={badge}
                simulate={simulate && !conversation}
                start={conversation}
              />
            )
          ) : !demo &&
            (page === "Chatbot Builder" || page === "Knowledge Base") ? (
            <Studio
              handoff={page === initialPage ? handoff : undefined}
              key={b.org + page}
              b={b}
              send={send}
              knowledge={page === "Knowledge Base"}
            />
          ) : !demo && (page === "Contacts" || page === "CRM Pipeline") ? (
            <Crm
              key={page + customer}
              {...actions}
              pipeline={page === "CRM Pipeline"}
              initialId={customer}
            />
          ) : page === "Contacts" ? (
            <div className="dp">
              Demo contacts are isolated.{" "}
              <button className="dbtn" onClick={switchDemo}>
                Exit demo to manage contacts
              </button>
            </div>
          ) : page === "CRM Pipeline" ? (
            widgets.Pipeline
          ) : (page==="Analytics"||page==="Reports")&&!demo&&["OWNER","ADMIN","MANAGER"].includes(b.role)?(<Insights key={b.org} org={b.org} zone={b.profile.zone} reportsPage={page==="Reports"}/>) : page==="Reports"?(<p className="dp">Reports require a manager, admin or owner in a workspace outside demo mode.</p>
          ) : page === "Analytics" ? (
            <>
              {widgets.Metrics}
              {widgets.Activity}
              {widgets.Insights}
            </>
          ) : (
            <div className="dp dsoon">
              <small className="dstatus">Upcoming feature</small>
              <h2>{page}</h2>
              <p>{upcoming[page]}</p>
              {page === "Team Members" &&
                b.members.map((m) => (
                  <div className="dline" key={m.uid}>
                    {m.name}
                  </div>
                ))}
              <button className="dbtn" onClick={() => go("Overview")}>
                <ArrowLeft size={16} />
                Overview
              </button>
            </div>
          )}
        </div>
      </div>
      <button
        className="dask"
        aria-label="Ask Astra"
        onClick={() => show("Astra Assistant")}
      >
        <Sparkles size={19} /> Astra
      </button>
      {panel && (
        <Drawer
          key={panel}
          title={
            panel === "Task" && !focus?.id
              ? "Create task"
              : panel === "Metric"
                ? labels[metric]
                : panel
          }
          center={panel === "Search"}
          close={close}
        >
          {alert}
          {demo && <small>Demo data · Sample workspace</small>}
          {panel === "Task" && focus && (
            <TaskForm {...actions} initial={focus} close={close} />
          )}
          {panel === "Settings" && <Preferences {...actions} />}
          {panel === "Search" && (
            <Palette
              org={demo ? "" : b.org}
              contact={viewContact}
              options={options}
              recent={recent}
              remember={(s) =>
                remember([s, ...recent.filter((v) => v !== s)].slice(0, 5))
              }
            />
          )}
          {panel === "Astra Assistant" && (
            <AstraPanel
              b={b}
              history={chat}
              ask={(item) => ask([item, ...chat].slice(0, 40))}
            />
          )}
          {panel === "Metric" && (
            <>
              <p>{definitions[metric]}</p>
              <div className="dp">
                <h3>
                  {stats.now[metric]} · {ranges[range]}
                </h3>
                <p>
                  {start} – {end}
                </p>
              </div>
              <div className="dp">
                <h3>{stats.old[metric]} · Previous period</h3>
                <p>
                  {stats.from} – {stats.to}
                </p>
              </div>
              <button className="dbtn" onClick={() => go("Analytics")}>
                View analytics
              </button>
            </>
          )}
          {panel === "Conversation" && thread && (
            <>
              <h3>{thread.name}</h3>
              <small>
                {thread.channel} · {thread.ai ? "AI" : "Human"} ·{" "}
                {thread.read ? "Read" : "Unread"} · {thread.date} {thread.hour}
                :00
              </small>
              <p className="dp">{thread.message}</p>
              <small>Conversation preview · Messaging is upcoming</small>
            </>
          )}
          {panel === "Profile" && (
            <>
              <h3>{b.name}</h3>
              {!demo && <p>{email}</p>}
              <p>
                {demo ? "Demo" : current.name} · {b.role} · Setup complete
              </p>
              <button className="dbtn" onClick={() => show("Settings")}>
                Dashboard preferences
              </button>
              {!demo&&<button className="dbtn" onClick={()=>{openSection("Personal");go("Settings")}}>Account settings</button>}
              <button className="dbtn" onClick={() => exit(false)}>
                <LogOut size={16} />
                Sign out
              </button>
              <button className="dbtn" onClick={() => exit(true)}>
                Sign out everywhere
              </button>
            </>
          )}
          {panel === "Notifications" && (
            <>
              <div className="df">
                <button
                  className="dbtn"
                  disabled={!unread || busy}
                  onClick={() => send({ kind: "read", seen: true })}
                >
                  Mark all as read
                </button>
                <button className="dbtn" onClick={() => {if(demo)show("Settings");else {openSection("Notifications");go("Settings")}}}>
                  Preferences
                </button>
              </div>
              {!b.notes.length && <p>No notifications</p>}
              {b.notes.map((n) => (
                <button
                  disabled={busy}
                  key={n.key}
                  title={n.seen ? "Mark unread" : "Mark read"}
                  className="dline"
                  onClick={() =>
                    send({ kind: "read", seen: !n.seen, key: n.key })
                  }
                >
                  <span>
                    {!n.seen && <i>● </i>}
                    {n.body}
                    <small>
                      {notificationTime(n.stamp)}
                    </small>
                  </span>
                </button>
              ))}
            </>
          )}
        </Drawer>
      )}
    </main>
  );
}
