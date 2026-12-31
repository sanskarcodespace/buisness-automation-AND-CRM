"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import type { Board } from "./lib/board";
import {
  allowed,
  roles,
  modules,
  answerTeam,
  type Person,
  type Directory,
  type Work,
} from "./lib/team-model";
import "./team.css";
const Performance = dynamic(() => import("./insights"));
type Action = Record<string, unknown>;
export default function Team({ b }: { b: Board }) {
  const org = b.org,
    router = useRouter();
  const [data, set] = useState<Directory>(),
    [tab, select] = useState("Members"),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [toast, note] = useState(""),
    [edit, change] = useState<Person>(),
    [search, find] = useState(""),
    [category, filter] = useState(""),
    [items, choose] = useState<Work[]>([]),
    [mode, route] = useState("load"),
    [squad, scope] = useState(""),
    [target, assign] = useState(""),
    [parent, reply] = useState<string | null>(null),
    [question, ask] = useState(""),
    [credentials, show] = useState<Directory["qa"]>(),
    [confirm, confirmAction] = useState<Action>();
  const revision = useRef(0),
    writing = useRef(false),
    channel = useRef<BroadcastChannel | null>(null);
  const send = useCallback(
    async (action: Action = { kind: "read" }) => {
      const write = action.kind !== "read";
      if (writing.current) return;
      const version = ++revision.current;
      if (write) {
        writing.current = true;
        wait(true);
        note("");
      }
      try {
        const res = await fetch("/api/identity/team", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...action, org }),
        });
        if (version !== revision.current) return;
        if (res.status === 403 && !write) {
          location.replace("/dashboard");
          return;
        }
        const out = await res.json();
        if (!res.ok) throw Error(out.error || "Unable to load members.");
        set({ ...out, qa: undefined });
        fail("");
        if (out.qa) show(out.qa);
        if (write) {
          channel.current?.postMessage("team");
          note("Saved");
          change(undefined);
          choose([]);
          reply(null);
          confirmAction(undefined);
          if (action.kind === "accept")
            router.push("/dashboard?workspace=" + action.target);
          if (action.kind === "transfer") location.reload();
        }
        return true;
      } catch (e) {
        fail(e instanceof Error ? e.message : "Please retry.");
      } finally {
        if (write) {
          writing.current = false;
          wait(false);
        }
      }
    },
    [org, router],
  );
  useEffect(() => {
    const bc =
      typeof BroadcastChannel === "function"
        ? new BroadcastChannel("team-" + org)
        : null;
    const sync = () => {
      if (!document.hidden) void send();
    };
    channel.current = bc;
    if (bc) bc.onmessage = () => void send();
    const timer = setInterval(sync, 4500);
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    const first = setTimeout(() => {
      if (
        process.env.NODE_ENV === "development" &&
        new URLSearchParams(location.search).get("qa") === "team-tests" &&
        b.role === "OWNER"
      )
        select("QA lab");
      void send();
    }, 0);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      bc?.close();
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [org, send, b.role]);
  const retry = error && (
    <p role="alert">
      {error}{" "}
      <button type="button" className="dbtn" onClick={() => void send()}>
        Retry
      </button>
    </p>
  );
  if (!data) return retry || <p className="dskeleton">Opening team…</p>;
  const { members, work, units, invites, incoming, posts, audit } = data;
  const me = members.find((m) => m.uid === b.uid)!;
  const owner = me.role === "OWNER",
    admin = owner || me.role === "ADMIN",
    manager = admin || me.role === "MANAGER",
    manage = admin && !me.denied.includes("Team");
  const name = (uid: string | null) =>
    members.find((p) => p.uid === uid)?.name || "Unassigned";
  const stamp = (s: string | null) =>
    s
      ? new Date(s).toLocaleString("en-IN", {
          timeZone: b.profile.zone,
          dateStyle: "medium",
          timeStyle: "short",
        })
      : "No activity yet";
  const options = (values: readonly string[]) =>
    values.map((x) => (
      <option key={x} value={x}>
        {x}
      </option>
    ));
  const groups = (type: string) =>
    options(units.filter((u) => u.type === type).map((u) => u.name));
  const ranks = roles.slice(owner ? 1 : 2);
  const match = (s: string) => s.toLowerCase().includes(search.toLowerCase());
  const tabs = [
    "Members",
    ...(admin ? ["Invitations", "Groups"] : []),
    ...(manager && !me.denied.includes("Team") ? ["Distribution"] : []),
    "Discussion",
    ...(manager ? ["Performance"] : []),
    ...(admin ? ["Audit"] : []),
    ...(process.env.NODE_ENV === "development" && owner ? ["QA lab"] : []),
  ];
  const visible = work.filter(
    (w) =>
      (!category || w.kind === category) && match(w.name + " " + name(w.owner)),
  );
  const field = (
    <input
      placeholder="Search…"
      aria-label="Search team records"
      value={search}
      onChange={(e) => find(e.target.value)}
    />
  );
  const post = (p: Directory["posts"][number]) => (
    <article key={p.id}>
      <strong>{name(p.uid)}</strong> <small>{stamp(p.created)}</small>
      <p>
        {p.mentions.map((id) => (
          <b key={id}>@{name(id)} </b>
        ))}
        {p.body}
      </p>
    </article>
  );
  return (
    <section className="team11">
      <div className="tbar">
        <h2>
          {members.filter((m) => m.active).length} active ·{" "}
          {
            members.filter(
              (m) => m.active && m.available && m.role !== "VIEWER",
            ).length
          }{" "}
          available to route
        </h2>
        <button
          className="dbtn"
          disabled={busy}
          onClick={() =>
            void send({ kind: "availability", available: !me.available })
          }
        >
          {me.available ? "Set myself away" : "Set myself available"}
        </button>
      </div>
      <nav className="tbar">
        {tabs.map((x) => (
          <button
            className="dbtn"
            key={x}
            aria-pressed={x === tab}
            onClick={() => {
              select(x);
              find("");
              filter("");
              change(undefined);
              confirmAction(undefined);
              note("");
            }}
          >
            {x}
          </button>
        ))}
      </nav>
      {retry}
      <small role="status">{busy ? "Saving…" : toast}</small>
      {incoming.map((x) => (
        <div className="dp tbar" key={x.org}>
          Invitation · {x.name} · {x.role}
          <button
            className="dbtn dsolid"
            onClick={() => void send({ kind: "accept", target: x.org })}
          >
            Accept invitation
          </button>
        </div>
      ))}
      {confirm && (
        <div className="dp tbar" role="alert">
          Confirm {String(confirm.kind)} ·{" "}
          {confirm.kind === "transfer"
            ? "Make " + name(String(confirm.target)) + " owner and become admin"
            : String(confirm.email || confirm.name || "selected work")}
          ?{" "}
          <button className="dbtn" onClick={() => confirmAction(undefined)}>
            Cancel
          </button>
          <button
            disabled={busy}
            className="dbtn dsolid"
            onClick={() => void send(confirm)}
          >
            Confirm
          </button>
        </div>
      )}
      {tab === "Members" && (
        <>
          <div className="tbar">
            {field}
            <select
              aria-label="Filter team"
              value={category}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">All teams</option>
              {groups("squad")}
            </select>
          </div>
          {edit && manage && (
            <form
              className="dp"
              onSubmit={(e) => {
                e.preventDefault();
                void send({ ...edit, kind: "edit", target: edit.uid });
              }}
            >
              <h3>{edit.email}</h3>
              <div className="tbar">
                <label>
                  Display name
                  <input
                    maxLength={60}
                    value={edit.alias}
                    placeholder={edit.name}
                    onChange={(e) => change({ ...edit, alias: e.target.value })}
                  />
                </label>
                <label>
                  Role
                  <select
                    value={edit.role}
                    onChange={(e) =>
                      change({
                        ...edit,
                        role: e.target.value as Person["role"],
                      })
                    }
                  >
                    {options(
                      ranks.filter(
                        (r) =>
                          owner ||
                          roles.indexOf(r) >=
                            roles.indexOf(
                              members.find((m) => m.uid === edit.uid)!.role,
                            ),
                      ),
                    )}
                  </select>
                </label>
                {(["department", "squad"] as const).map((k) => (
                  <label key={k}>
                    {k === "squad" ? "Team" : "Department"}
                    <select
                      value={edit[k]}
                      onChange={(e) => change({ ...edit, [k]: e.target.value })}
                    >
                      <option value="">None</option>
                      {groups(k)}
                    </select>
                  </label>
                ))}
                {(["active", "available"] as const).map((k) => (
                  <label key={k}>
                    <input
                      type="checkbox"
                      checked={edit[k]}
                      onChange={(e) =>
                        change({ ...edit, [k]: e.target.checked })
                      }
                    />{" "}
                    {k}
                  </label>
                ))}
              </div>
              <h3>Module permissions</h3>
              <small>
                Checked modules allow changes within role limits. Only owners
                can adjust these restrictions. Studio includes the builder and
                knowledge base.
              </small>
              <div className="tmatrix">
                {modules.map((m) => (
                  <label key={m}>
                    <input
                      type="checkbox"
                      disabled={!owner || !allowed(edit.role, m)}
                      checked={
                        allowed(edit.role, m) && !edit.denied.includes(m)
                      }
                      onChange={(e) =>
                        change({
                          ...edit,
                          denied: e.target.checked
                            ? edit.denied.filter((v) => v !== m)
                            : [...edit.denied, m],
                        })
                      }
                    />{" "}
                    {m}
                  </label>
                ))}
              </div>
              <div className="tbar">
                <button className="dbtn dsolid" disabled={busy}>
                  Save changes
                </button>
                <button
                  type="button"
                  className="dbtn"
                  onClick={() => change(undefined)}
                >
                  Cancel
                </button>
                {owner && edit.active && (
                  <button
                    type="button"
                    className="dbtn"
                    onClick={() =>
                      confirmAction({
                        kind: "transfer",
                        target: edit.uid,
                        confirm: true,
                      })
                    }
                  >
                    Transfer ownership
                  </button>
                )}
              </div>
            </form>
          )}
          <div className="dp">
            {members
              .filter(
                (p) =>
                  (!category || p.squad === category) &&
                  match(
                    [p.name, p.department, p.squad, p.role, p.email].join(" "),
                  ),
              )
              .map((p) => (
                <div className="tperson" key={p.uid}>
                  <div>
                    <strong>{p.name}</strong>
                    <small>
                      {p.email} · {p.role}
                    </small>
                  </div>
                  <span>
                    {[p.department, p.squad].filter(Boolean).join(" / ") ||
                      "No group"}
                  </span>
                  <div>
                    {!p.active
                      ? "Inactive"
                      : p.available
                        ? "Available"
                        : "Away"}{" "}
                    {manager && "· " + p.load + " open"}
                    <small>{stamp(p.visited)}</small>
                  </div>
                  {manage &&
                    p.role !== "OWNER" &&
                    p.uid !== b.uid &&
                    (owner || p.role !== "ADMIN") && (
                      <button
                        className="dbtn"
                        onClick={() => {
                          change(p);
                          window.scrollTo({ top: 0 });
                        }}
                      >
                        Edit
                      </button>
                    )}
                </div>
              ))}
          </div>
          <div className="dp">
            <h3>Astra · local team insights</h3>
            <input
              aria-label="Team question"
              value={question}
              placeholder="Who is available?"
              onChange={(e) => ask(e.target.value)}
            />
            <p>{answerTeam(question || "available", members, manager)}</p>
          </div>
        </>
      )}
      {tab === "Invitations" && admin && (
        <div className="dp">
          <h3>Simulated invitations · valid for seven days</h3>
          <small>
            No email is sent. Sign in with the invited address after onboarding
            and open Team Members.
          </small>
          {manage && (
            <form
              className="tbar"
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                void send({
                  kind: "invite",
                  ...Object.fromEntries(new FormData(form)),
                }).then((ok) => {
                  if (ok) form.reset();
                });
              }}
            >
              <input
                required
                name="email"
                type="email"
                placeholder="Member email"
                aria-label="Member email"
              />
              <select
                name="role"
                aria-label="Invitation role"
                defaultValue="AGENT"
              >
                {options(ranks)}
              </select>
              <button className="dbtn dsolid" disabled={busy}>
                Invite
              </button>
            </form>
          )}
          {!invites.length && <p>No invitations yet.</p>}
          {invites.map((i) => (
            <article className="tbar" key={i.email}>
              {i.email} · {i.role} · {i.status} · {stamp(i.expires)}
              {manage &&
                i.status === "Pending" &&
                (owner || i.role !== "ADMIN") && (
                  <button
                    className="dbtn"
                    onClick={() =>
                      confirmAction({ kind: "revoke", email: i.email })
                    }
                  >
                    Revoke
                  </button>
                )}
            </article>
          ))}
        </div>
      )}
      {tab === "Groups" && admin && (
        <div className="dp">
          {manage && (
            <form
              className="tbar"
              onSubmit={(e) => {
                e.preventDefault();
                const f = e.currentTarget;
                void send({
                  kind: "unit",
                  ...Object.fromEntries(new FormData(f)),
                }).then((ok) => {
                  if (ok) f.reset();
                });
              }}
            >
              <select name="type" aria-label="Group type">
                <option value="department">Department</option>
                <option value="squad">Team</option>
              </select>
              <input
                name="name"
                required
                placeholder="Group name"
                maxLength={60}
              />
              <button className="dbtn dsolid">Add group</button>
            </form>
          )}
          {units.map((u) => (
            <article key={u.type + u.name} className="tbar">
              {u.type === "squad" ? "Team" : "Department"} · {u.name} ·{" "}
              {members.filter((p) => p[u.type] === u.name).length} assigned{" "}
              {manage && (
                <button
                  className="dbtn"
                  onClick={() =>
                    confirmAction({ kind: "unit", ...u, remove: true })
                  }
                >
                  Remove
                </button>
              )}
            </article>
          ))}
        </div>
      )}
      {tab === "Distribution" && manager && (
        <div className="dp">
          <h3>Open work · {work.length}</h3>
          <small>
            One open lead, conversation or task counts as one unit. Automatic
            routing skips away, restricted and inactive members.
          </small>
          <div className="tbar">
            {field}
            <select
              aria-label="Work type"
              value={category}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">All work</option>
              {options(["CRM", "Inbox", "Tasks"])}
            </select>
            <select
              aria-label="Destination team"
              value={squad}
              onChange={(e) => scope(e.target.value)}
            >
              <option value="">All teams</option>
              {groups("squad")}
            </select>
            <select
              aria-label="Routing"
              value={mode}
              onChange={(e) => route(e.target.value)}
            >
              <option value="load">Lowest workload</option>
              <option value="round">Round-robin</option>
              <option value="manual">Manual</option>
            </select>
            {mode === "manual" && (
              <select
                aria-label="Assign to"
                value={target}
                onChange={(e) => assign(e.target.value)}
              >
                <option value="">Choose member</option>
                {members
                  .filter(
                    (p) =>
                      p.active &&
                      p.available &&
                      p.role !== "VIEWER" &&
                      (!squad || p.squad === squad),
                  )
                  .map((p) => (
                    <option key={p.uid} value={p.uid}>
                      {p.name} · {p.load}
                    </option>
                  ))}
              </select>
            )}
            <button
              className="dbtn"
              onClick={() => choose(items.length ? [] : visible.slice(0, 100))}
            >
              {items.length ? "Clear" : "Select up to 100"}
            </button>
            <button
              className="dbtn dsolid"
              disabled={!items.length || busy || (mode === "manual" && !target)}
              onClick={() =>
                confirmAction({ kind: "route", items, mode, squad, target })
              }
            >
              Assign {items.length}
            </button>
          </div>
          {!visible.length && <p>No open work matches.</p>}
          {visible.map((w) => (
            <article key={w.kind + w.id}>
              <label>
                <input
                  type="checkbox"
                  checked={items.some(
                    (i) => i.id === w.id && i.kind === w.kind,
                  )}
                  onChange={(e) =>
                    choose(
                      e.target.checked
                        ? [...items, w].slice(0, 100)
                        : items.filter(
                            (i) => i.id !== w.id || i.kind !== w.kind,
                          ),
                    )
                  }
                />{" "}
                {w.kind} · {w.name} · {name(w.owner)}
              </label>
            </article>
          ))}
        </div>
      )}
      {tab === "Discussion" && (
        <div className="dp">
          <h3>Private workspace notes</h3>
          <small>
            Visible to active workspace members only. Never sent to customers.
          </small>
          {allowed(me.role, "Discussion") &&
            !me.denied.includes("Discussion") && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = e.currentTarget,
                    fd = new FormData(f);
                  void send({
                    kind: "post",
                    body: fd.get("body"),
                    parent,
                    mentions: fd.getAll("mentions"),
                  }).then((ok) => {
                    if (ok) f.reset();
                  });
                }}
              >
                {parent && (
                  <button
                    type="button"
                    className="dbtn"
                    onClick={() => reply(null)}
                  >
                    Replying to{" "}
                    {name(posts.find((p) => p.id === parent)?.uid || null)} ·
                    Cancel
                  </button>
                )}
                <textarea
                  required
                  name="body"
                  maxLength={2000}
                  placeholder="Write an internal note…"
                />
                <div className="tbar">
                  {members
                    .filter((p) => p.active && p.uid !== b.uid)
                    .map((m) => (
                      <label key={m.uid}>
                        <input name="mentions" value={m.uid} type="checkbox" />{" "}
                        @{m.name}
                      </label>
                    ))}
                  <button className="dbtn dsolid" disabled={busy}>
                    {parent ? "Post reply" : "Post note"}
                  </button>
                </div>
              </form>
            )}
          {posts
            .filter((p) => !p.parent)
            .map((p) => (
              <div key={p.id}>
                {post(p)}
                <div className="treplies">
                  {posts
                    .filter((x) => x.parent === p.id)
                    .reverse()
                    .map(post)}
                </div>
                {me.role !== "VIEWER" && !me.denied.includes("Discussion") && (
                  <button
                    className="dbtn"
                    onClick={() => {
                      reply(p.id);
                      window.scrollTo({ top: 0 });
                    }}
                  >
                    Reply
                  </button>
                )}
              </div>
            ))}
        </div>
      )}
      {tab === "Performance" && manager && (
        <>
          <p>
            Current assignee · group by Agent or Team. Open workload appears in
            Members.
          </p>
          <Performance
            org={org}
            zone={b.profile.zone}
            performance
            reportsPage={false}
          />
        </>
      )}
      {tab === "Audit" && admin && (
        <div className="dp">
          <div className="tbar">
            {field}
            <select
              aria-label="Actor"
              value={category}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">Everyone</option>
              {members.map((p) => (
                <option key={p.uid} value={p.uid}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          {audit
            .filter(
              (x) =>
                (!category || x.uid === category) &&
                match(x.event + " " + name(x.uid)),
            )
            .map((x) => (
              <article key={x.id}>
                <small>
                  {stamp(x.created)} · {name(x.uid)}
                </small>
                {x.event}
              </article>
            ))}
        </div>
      )}
      {process.env.NODE_ENV === "development" && tab === "QA lab" && owner && (
        <div className="dp">
          <h3>Isolated multi-user QA</h3>
          <p>
            Creates five verified local users in Team lab. Only its owner also
            has access to Isolation lab. Open separate browser profiles to test.
            Passwords appear once.
          </p>
          <button
            className="dbtn dsolid"
            disabled={busy || !!credentials}
            onClick={() => void send({ kind: "qa" })}
          >
            Create QA accounts
          </button>
          {credentials?.map((x) => (
            <article key={x.email}>
              {x.role} · {x.email} <code>{x.password}</code>
            </article>
          ))}
          {credentials && (
            <button className="dbtn" onClick={() => show(undefined)}>
              Hide credentials
            </button>
          )}
        </div>
      )}
    </section>
  );
}
