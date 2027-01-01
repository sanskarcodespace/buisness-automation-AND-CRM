"use client";
import { useState, useEffect, type FormEvent } from "react";
import Image from "next/image";
import {
  Bell,
  Building2,
  Blocks,
  Database,
  ShieldCheck,
  UserRound,
  Code2,
  Palette,
  FlaskConical,
} from "lucide-react";
import { settingsTime } from "./lib/settings-time";
import { Preferences } from "./desk/tools";
import type { Actions } from "./desk/tasks";
import { identityFetch, announce, switchWorkspace } from "./lib/session-sync";
import "./settings.css";
type Row = {
  id: string;
  key: string;
  uid: string;
  name: string;
  created: string;
  event: string;
  device: string;
  current: boolean;
  expires: string;
  expired: boolean;
  sid: string;
  category: string;
  body: string;
  seen: boolean;
  archived: boolean;
  accepted: number;
  rejected: number;
  scope: string;
  hint: string;
  revoked: string;
  used: string;
  state: string;
  version: number;
  enabled: boolean;
};
type Data = {
  person: Record<string, string>;
  business: Record<string, string> & { holidays?: string[]; days?: string[] };
  prefs: Record<string, string> & { muted?: string[] };
  factor: boolean;
  password: boolean;
  remaining: number;
  denied: string[];
  developer: boolean;
  lab: boolean;
  history: Row[];
  sessions: Row[];
  keys: Row[];
  hooks: Row[];
  deliveries: Row[];
  archived: Row[];
};
type Payload = Record<string, unknown>;
const sections = {
  Personal: UserRound,
  Appearance: Palette,
  Business: Building2,
  Workspaces: Blocks,
  Notifications: Bell,
  Security: ShieldCheck,
  Data: Database,
  Developer: Code2,
  "Security lab": FlaskConical,
};
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
async function request(org: string, kind: string, body: Payload = {}) {
  const r = await identityFetch("/api/identity/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, org, kind }),
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error || "Unable to update settings.");
  return result;
}
function Field({
  label,
  k,
  v = "",
  options,
  type = "text",
  required = false,
}: {
  label: string;
  k: string;
  v?: string;
  options?: string[];
  type?: string;
  required?: boolean;
}) {
  return (
    <label>
      {label}
      {options ? (
        <select name={k} defaultValue={v}>
          {options.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      ) : (
        <input
          name={k}
          type={type}
          defaultValue={v}
          required={required}
          autoComplete={
            type === "password"
              ? k === "next"
                ? "new-password"
                : "current-password"
              : "off"
          }
          maxLength={type === "password" ? 128 : k === "holidays" ? 4400 : 250}
        />
      )}
    </label>
  );
}
function Picture({ k, v }: { k: string; v: string }) {
  const [photo, set] = useState(v || ""),
    [error, fail] = useState("");
  return (
    <div className="spicture">
      {photo && (
        <Image
          src={photo}
          unoptimized
          alt="Current image"
          width={56}
          height={56}
        />
      )}
      <label>
        {k === "logo" ? "Business logo" : "Profile photo"}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
              if (
                file.size > 5000000 ||
                !/^image\/(png|jpeg|webp)$/.test(file.type)
              )
                throw Error();
              const bitmap = await createImageBitmap(file),
                c = document.createElement("canvas"),
                n = Math.min(bitmap.width, bitmap.height);
              c.width = c.height = 192;
              c.getContext("2d")!.drawImage(
                bitmap,
                (bitmap.width - n) / 2,
                (bitmap.height - n) / 2,
                n,
                n,
                0,
                0,
                192,
                192,
              );
              bitmap.close();
              set(c.toDataURL("image/webp", 0.84));
              fail("");
            } catch {
              fail("Choose a PNG, JPEG or WebP up to 5 MB.");
            }
          }}
        />
      </label>
      <input type="hidden" name={k} value={photo} />
      {photo && (
        <button type="button" className="dbtn" onClick={() => set("")}>
          Remove
        </button>
      )}
      {error}
    </div>
  );
}
function Zone({ value }: { value: string }) {
  return (
    <Field
      k="zone"
      label="Time zone"
      v={value}
      options={Array.from(
        new Set([
          value,
          "UTC",
          "Asia/Kolkata",
          ...Intl.supportedValuesOf("timeZone"),
        ]),
      )}
    />
  );
}
export default function SettingsCenter({
  actions,
  go,
  initial,
}: {
  actions: Actions;
  go: (s: string) => void;
  initial: string;
}) {
  const { b } = actions,
    org = b.org,
    owner = b.role === "OWNER";
  const [tab, select] = useState(initial),
    [data, save] = useState<Data>(),
    [error, fail] = useState(""),
    [notice, tell] = useState(""),
    [busy, wait] = useState(false),
    [once, reveal] = useState(""),
    [results, setResults] = useState<Record<string, string>>({}),
    [pending, enroll] = useState(false),
    [version, refresh] = useState(0);
  const [notes, fill] = useState<Row[]>([]),
    [checked, check] = useState<string[]>([]),
    [folder, archive] = useState(false),
    [category, filter] = useState("All");
  const [usage, measure] = useState<{ bytes: number; imports: Row[] }>();
  useEffect(() => {
    let active = true,
      seq = 0;
    async function load() {
      const id = ++seq;
      try {
        const info = await request(org, "read");
        if (!active || id !== seq) return;
        save(info);
        if (tab === "Data" && owner) {
          const out = await request(org, "data");
          if (active) measure(out);
        }
      } catch (e) {
        if (active) fail((e as Error).message);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [org, version, tab, owner]);
  useEffect(() => {
    if (tab !== "Notifications") return;
    let active = true,
      seq = 0;
    async function read() {
      const id = ++seq;
      try {
        const out = await request(org, "notifications");
        if (active && id === seq) fill(out.notes);
      } catch (e) {
        if (active) fail((e as Error).message);
      }
    }
    void read();
    const timer = setInterval(() => {
      if (!document.hidden) void read();
    }, 3000);
    window.addEventListener("focus", read);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", read);
    };
  }, [org, tab, version]);
  async function run(kind: string, body: Payload = {}, prompt = "") {
    if (busy || (prompt && !window.confirm(prompt))) return false;
    if (kind === "security-test")
      setResults((prev) => ({ ...prev, [String(body.scenario)]: "Running…" }));
    wait(true);
    fail("");
    tell("");
    reveal("");
    try {
      const out = await request(org, kind, { ...body, confirm: !!prompt });
      if (kind === "security-test") {
        setResults((prev) => ({
          ...prev,
          [String(body.scenario)]: "Passed · " + out.result,
        }));
        return true;
      }
      if (out.reload) {
        announce();
        if (kind === "alerts") {
          location.reload();
          return true;
        }
        location.replace(
          "/dashboard" +
            (process.env.NODE_ENV === "development" ? "?qa=settings" : ""),
        );
        return true;
      }
      if (out.backup) {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(
          new Blob([JSON.stringify(out.backup)], { type: "application/json" }),
        );
        link.download = "relay-" + org + ".json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 5000);
      }
      if (out.secret) enroll(true);
      if (kind === "enable" || kind === "disable") enroll(false);
      if (out.once || out.key || out.codes)
        reveal(
          out.once ||
            out.key ||
            [
              out.secret ? "Authenticator setup key · " + out.secret : "",
              "Recovery codes",
              ...out.codes,
            ].join("\n"),
        );
      if (kind === "bulk") {
        check([]);
        await actions.send({ kind: "refresh" });
      }
      if (kind === "revoke") announce();
      tell(
        kind === "validate"
          ? out.count + " records validated. Nothing was overwritten."
          : kind === "backup"
            ? "Backup downloaded."
            : "Saved successfully.",
      );
      refresh((v) => v + 1);
      return true;
    } catch (e) {
      if (kind === "security-test")
        setResults((prev) => ({
          ...prev,
          [String(body.scenario)]: "Failed · " + (e as Error).message,
        }));
      fail((e as Error).message);
      return false;
    } finally {
      wait(false);
    }
  }
  function submit(kind: string, prompt = "") {
    return async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = e.currentTarget,
        f = new FormData(form),
        values: Payload = Object.fromEntries(f);
      if (kind === "business") {
        values.days = f.getAll("days");
        values.available = f.has("available");
        values.holidays = String(values.holidays)
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean);
      }
      if (kind === "alerts") values.muted = f.getAll("muted");
      if (kind === "enable") values.saved = f.has("saved");
      if (
        (await run(
          kind,
          ["personal", "business", "alerts"].includes(kind)
            ? { data: values }
            : values,
          prompt,
        )) &&
        ["password", "enable", "codes", "disable", "prepare", "issue"].includes(
          kind,
        )
      )
        form.reset();
    };
  }
  const status = (
    <>
      {error && (
        <div className="derror" role="alert">
          {error}{" "}
          <button
            className="dbtn"
            onClick={() => {
              fail("");
              refresh((v) => v + 1);
            }}
          >
            Reload settings
          </button>
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
    </>
  );
  if (!data)
    return error ? status : <p className="dskeleton">Loading settings…</p>;
  const { person: p, prefs: r, business: d } = data,
    admin =
      (owner || b.role === "ADMIN") && !data.denied.includes("Preferences");
  const current = b.list.find((w) => w.id === org)!;
  const date = settingsTime(b.profile, "personal");
  const workspaceDate = settingsTime(b.profile, "workspace");
  const saveButton = (s = "Save changes") => (
    <button className="dbtn dsolid">{busy ? "Saving…" : s}</button>
  );
  const sensitive = (
    <>
      <Field k="password" label="Current password" type="password" required />
      {data.factor && (
        <Field k="code" label="Authenticator or recovery code" required />
      )}
    </>
  );
  const shown = notes.filter(
    (v) =>
      v.archived === folder && (category === "All" || category === v.category),
  );
  const categories = [
    "CRM",
    "Inbox",
    "Campaigns",
    "Workflows",
    "Team",
    "Tasks",
  ];
  return (
    <div className="scenter">
      <nav aria-label="Settings sections">
        {Object.entries(sections).map(([s, Icon]) => {
          if (
            (s === "Developer" && !data.developer) ||
            (s === "Data" && !owner) ||
            (s === "Security lab" && !data.lab) ||
            (s === "Business" && !admin)
          )
            return null;
          return (
            <button
              key={s}
              disabled={busy}
              aria-current={s === tab ? "page" : undefined}
              onClick={() => {
                select(s);
                reveal("");
                enroll(false);
                fail("");
                tell("");
                check([]);
              }}
            >
              <Icon size={17} />
              {s}
            </button>
          );
        })}
      </nav>
      <fieldset disabled={busy} key={tab}>
        <h2>{tab}</h2>
        {["Notifications", "Security"].includes(tab) && (
          <small>
            Personal time · {b.profile.personalZone || b.profile.zone}
          </small>
        )}
        {["Data", "Developer"].includes(tab) && (
          <small>Workspace time · {b.profile.zone}</small>
        )}
        {((tab === "Developer" && !data.developer) ||
          (tab === "Data" && !owner) ||
          (tab === "Security lab" && !data.lab)) && (
          <p>Unavailable for this account. Choose another section.</p>
        )}
        {status}
        {once && (
          <div className="sonce">
            <strong>Save privately now. Shown only once.</strong>
            <pre>{once}</pre>
            <button className="dbtn" onClick={() => reveal("")}>
              Dismiss
            </button>
          </div>
        )}
        {tab === "Personal" && (
          <form onSubmit={submit("personal")}>
            <h3>{p.email}</h3>
            <Picture k="photo" v={p.photo} />
            <Field label="Full name" k="fullName" v={p.fullName} required />
            <Field label="Job title" k="job" v={p.job} />
            <Field label="Contact number" k="phone" type="tel" v={p.phone} />
            <Field
              label="Preferred language"
              k="language"
              options={["English", "Hindi", "Hinglish"]}
              v={r.language}
            />
            <Zone value={r.zone || d.zone} />
            <p>
              Personal time is used for alerts and security activity. Shared
              schedules use workspace time.
            </p>
            {saveButton()}
          </form>
        )}
        {tab === "Appearance" && <Preferences {...actions} />}
        {tab === "Business" && admin && (
          <form onSubmit={submit("business")}>
            <Picture k="logo" v={d.logo} />
            {Object.entries({
              business: "Business name",
              industry: "Industry",
              address: "Address",
              phone: "Contact number",
              email: "Contact email",
              website: "Website",
              color: "Brand colour",
            }).map(([k, label]) => (
              <Field
                key={k}
                k={k}
                v={d[k]}
                label={label}
                required={k === "business"}
                type={
                  k === "color"
                    ? "color"
                    : k === "email"
                      ? "email"
                      : k === "website"
                        ? "url"
                        : "text"
                }
              />
            ))}
            <Zone value={d.zone} />
            <Field
              k="currency"
              label="Dashboard currency"
              options={["INR", "USD", "EUR", "GBP", "AED"]}
              v={d.currency}
            />
            <Field
              k="dateFormat"
              label="Date format"
              options={["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"]}
              v={d.dateFormat}
            />
            <p>
              Display preference only. No exchange rate conversion. INR reports
              retain their original units.
            </p>
            <h3>Business hours</h3>
            <div className="srow">
              {weekdays.map((day, i) => (
                <label key={day}>
                  <input
                    type="checkbox"
                    name="days"
                    value={day}
                    defaultChecked={d.days?.includes(day) ?? i < 5}
                  />
                  {day}
                </label>
              ))}
            </div>
            <Field k="opens" type="time" label="Opens" v={d.opens} />
            <Field k="closes" type="time" label="Closes" v={d.closes} />
            <Field
              k="holidays"
              label="Holidays · YYYY-MM-DD, comma separated"
              v={d.holidays?.join(", ")}
            />
            <label>
              <input
                name="available"
                type="checkbox"
                defaultChecked={Boolean(d.available ?? true)}
              />
              Available during working hours
            </label>
            {saveButton()}
          </form>
        )}
        {tab === "Workspaces" && (
          <>
            <section>
              <h3>Switch workspace</h3>
              {b.list.map((w) => (
                <button
                  key={w.id}
                  className="dbtn"
                  disabled={w.id === org}
                  onClick={() =>
                    void switchWorkspace(w.id).catch((e) => fail(e.message))
                  }
                >
                  {w.name}
                  {w.id === org ? " · current" : ""}
                </button>
              ))}
            </section>
            {admin && (
              <>
                <form onSubmit={submit("rename")}>
                  <Field
                    k="name"
                    label="Workspace name"
                    v={current.name}
                    required
                  />
                  {saveButton("Rename")}
                </form>
                <form onSubmit={submit("create")}>
                  <h3>Create a workspace</h3>
                  <Field k="name" label="Name" required />
                  <Field
                    k="slug"
                    label="Unique address · lowercase and hyphens"
                    required
                  />
                  <Zone value={d.zone} />
                  {saveButton("Create and switch")}
                </form>
              </>
            )}
            {owner && (
              <section>
                <h3>Ownership and lifecycle</h3>
                <p>
                  Choose an active member in Team Members to confirm ownership
                  transfer. Archiving suspends workspace access and scheduled
                  work.
                </p>
                <button className="dbtn" onClick={() => go("Team Members")}>
                  Manage ownership
                </button>
                <button
                  className="dbtn"
                  onClick={() =>
                    run(
                      "archive",
                      {},
                      "Archive " + current.name + " for all members?",
                    )
                  }
                >
                  Archive workspace
                </button>
              </section>
            )}
            {data.archived.map((w) => (
              <button
                key={w.id}
                className="dbtn"
                onClick={() =>
                  run(
                    "restore",
                    { target: w.id },
                    "Restore access to " + w.name + "?",
                  )
                }
              >
                Restore {w.name}
              </button>
            ))}
          </>
        )}
        {tab === "Notifications" && (
          <>
            <form onSubmit={submit("alerts")}>
              <h3>Mute new alerts</h3>
              <div className="srow">
                {categories.map((c) => (
                  <label key={c}>
                    <input
                      type="checkbox"
                      name="muted"
                      value={c}
                      defaultChecked={r.muted?.includes(c)}
                    />
                    {c}
                  </label>
                ))}
              </div>
              <Field k="from" label="Quiet hours from" type="time" v={r.from} />
              <Field k="until" label="Until" type="time" v={r.until} />
              <Field
                k="frequency"
                label="Delivery"
                v={r.frequency}
                options={["Instant", "Hourly"]}
              />
              {saveButton()}
            </form>
            <section>
              <h3>Notification centre</h3>
              <div className="srow">
                <select
                  aria-label="Category"
                  value={category}
                  onChange={(e) => {
                    filter(e.target.value);
                    check([]);
                  }}
                >
                  {["All", ...categories, "General"].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
                <button
                  className="dbtn"
                  onClick={() => {
                    archive(!folder);
                    check([]);
                  }}
                >
                  {folder ? "Show active" : "Show archive"}
                </button>
                <button
                  className="dbtn"
                  disabled={!shown.length}
                  onClick={() =>
                    check(
                      checked.length
                        ? []
                        : shown.slice(0, 500).map((v) => v.key),
                    )
                  }
                >
                  {checked.length ? "Clear" : "Select up to 500"}
                </button>
                {["read", "unread", folder ? "restore" : "archive"].map(
                  (set) => (
                    <button
                      key={set}
                      className="dbtn"
                      disabled={!checked.length}
                      onClick={() => run("bulk", { keys: checked, set })}
                    >
                      {set}
                    </button>
                  ),
                )}
              </div>
              {!shown.length && <p>No matching notifications.</p>}
              {shown.map((n) => (
                <label key={n.key} className="sitem">
                  <input
                    type="checkbox"
                    checked={checked.includes(n.key)}
                    onChange={() =>
                      check(
                        checked.includes(n.key)
                          ? checked.filter((k) => k !== n.key)
                          : [...checked, n.key],
                      )
                    }
                  />
                  {n.seen ? "" : "● "}
                  {n.body}
                  <small>
                    {n.category} · {date(n.created)}
                  </small>
                </label>
              ))}
            </section>
          </>
        )}
        {tab === "Security" && (
          <>
            {data.password ? (
              <>
                <form
                  onSubmit={submit(
                    "password",
                    "Change your password and sign out other devices?",
                  )}
                >
                  <h3>Change password</h3>
                  {sensitive}
                  <Field
                    label="New password · at least 12 characters"
                    k="next"
                    type="password"
                    required
                  />
                  {saveButton("Change password")}
                </form>
                <section>
                  <h3>Authenticator · {data.factor ? "Enabled" : "Off"}</h3>
                  <p>
                    {data.factor
                      ? data.remaining +
                        " unused recovery codes. Each code works once."
                      : "Use a TOTP app with a manual setup key. Save all recovery codes before confirming within 10 minutes."}
                  </p>
                </section>
                {!data.factor ? (
                  <form
                    onSubmit={submit(
                      pending ? "enable" : "prepare",
                      pending
                        ? "Enable two-factor sign-in and revoke other sessions?"
                        : "Generate a new private setup key?",
                    )}
                  >
                    {sensitive}
                    {pending && (
                      <>
                        <Field
                          k="code"
                          label="Six-digit authenticator code"
                          required
                        />
                        <label>
                          <input type="checkbox" required name="saved" />I saved
                          my recovery codes
                        </label>
                      </>
                    )}
                    {saveButton(
                      pending
                        ? "Enable two-factor authentication"
                        : "Set up authenticator",
                    )}
                  </form>
                ) : (
                  ["codes", "disable"].map((kind) => (
                    <form
                      key={kind}
                      onSubmit={submit(
                        kind,
                        kind === "codes"
                          ? "Invalidate all existing recovery codes and sign out other devices?"
                          : "Disable two-factor authentication and sign out other devices?",
                      )}
                    >
                      {sensitive}
                      {saveButton(
                        kind === "codes"
                          ? "Replace recovery codes"
                          : "Disable two-factor authentication",
                      )}
                    </form>
                  ))
                )}
              </>
            ) : (
              <p>
                Manage your password and second factor with your sign-in
                provider.
              </p>
            )}
            <section>
              <h3>Active sessions</h3>
              {data.sessions.map((s) => (
                <div key={s.sid} className="sitem">
                  {s.current ? "This device · " : ""}
                  {s.device || "Browser details unavailable"}
                  <small>
                    {date(s.created)} — {date(s.expires)}
                  </small>
                  {!s.current && (
                    <button
                      className="dbtn"
                      onClick={() =>
                        run("revoke", { sid: s.sid }, "Sign out this device?")
                      }
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))}
            </section>
            <section>
              <h3>Login and security history</h3>
              {data.history.map((s, i) => (
                <div key={i} className="sitem">
                  {s.event.replaceAll("_", " ")}
                  <small>{date(s.created)}</small>
                </div>
              ))}
            </section>
          </>
        )}
        {tab === "Data" && owner && (
          <section>
            <h3>Workspace backup</h3>
            <p>
              Business profile, CRM, tasks, inbox, chatbot, knowledge and
              campaigns. Excludes credentials, integrations, automation graphs
              and private account records.
            </p>
            {usage && (
              <p>
                Exportable data · {(usage.bytes / 1024).toFixed(1)} KB stored
              </p>
            )}
            <button
              className="dbtn dsolid"
              onClick={() =>
                run(
                  "backup",
                  {},
                  "Download workspace records containing private customer data?",
                )
              }
            >
              Export JSON
            </button>
            <label>
              Validate a backup without restoring data
              <input
                type="file"
                accept=".json"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    if (file.size > 15000000) throw Error();
                    await run("validate", {
                      backup: JSON.parse(await file.text()),
                    });
                  } catch {
                    fail("Choose a valid Relay JSON file up to 15 MB.");
                  }
                }}
              />
            </label>
            <h3>Import history</h3>
            {usage?.imports.map((s) => (
              <div key={s.id} className="sitem">
                {s.accepted} accepted · {s.rejected} rejected
                <small>{workspaceDate(s.created)}</small>
              </div>
            ))}
            {!usage?.imports.length && <p>No imports recorded.</p>}
          </section>
        )}
        {tab === "Developer" && data.developer && (
          <>
            <form
              onSubmit={submit(
                "issue",
                "Issue a read-only bearer key for this workspace?",
              )}
            >
              <h3>Read-only API keys</h3>
              <Field k="name" label="Key name" required />
              <Field
                k="scope"
                options={["workspace", "tasks", "contacts"]}
                label="Scope"
              />
              <Field
                k="days"
                type="number"
                label="Expires in days · 1–365"
                v="30"
                required
              />
              {saveButton("Create key")}
            </form>
            <section>
              <p>
                GET /api/v1/&#123;scope&#125; · Bearer authentication · Up to
                100 latest records
              </p>
              {data.keys.map((s) => (
                <div key={s.id} className="sitem">
                  {s.name} · {s.scope} · •••{s.hint}
                  <small>
                    {s.revoked
                      ? "Revoked"
                      : "Expires " + workspaceDate(s.expires)}
                    {s.used && " · Used " + workspaceDate(s.used)}
                  </small>
                  {!s.revoked && (owner || s.uid === b.uid) && (
                    <>
                      {s.uid === b.uid && !s.expired && (
                        <button
                          className="dbtn"
                          onClick={() =>
                            run("rotate", { id: s.id }, "Replace this key now?")
                          }
                        >
                          Rotate
                        </button>
                      )}
                      <button
                        className="dbtn"
                        onClick={() =>
                          run("retire", { id: s.id }, "Revoke this key?")
                        }
                      >
                        Revoke
                      </button>
                    </>
                  )}
                </div>
              ))}
            </section>
            <section>
              <h3>Workflow webhooks</h3>
              <p>
                POST /api/workflow · Use Bearer authentication and an
                Idempotency-Key header.
              </p>
              <button className="dbtn" onClick={() => go("Workflows")}>
                Configure workflows
              </button>
              {data.hooks.map((s) => (
                <div key={s.id} className="sitem">
                  {s.name} · {s.state}
                  {(s.enabled ? ["rotate", "revoke"] : ["rotate"]).map(
                    (action) => (
                      <button
                        className="dbtn"
                        key={action}
                        onClick={() =>
                          run(
                            "hook",
                            { id: s.id, version: s.version, action },
                            "Change the webhook credential for " + s.name + "?",
                          )
                        }
                      >
                        {s.enabled ? action : "Generate token"}
                      </button>
                    ),
                  )}
                </div>
              ))}
              <h3>Delivery history</h3>
              {!data.deliveries.length && <p>No webhook runs yet.</p>}
              {data.deliveries.map((s, i) => (
                <div className="sitem" key={i}>
                  {s.name} · {s.state}
                  <small>{workspaceDate(s.created)}</small>
                </div>
              ))}
            </section>
          </>
        )}
        {tab === "Security lab" && data.lab && (
          <section>
            <h3>Isolated checks · Development only</h3>
            <p>
              Each check uses a fresh in-memory workspace and disposable
              credentials. Closing the database discards all test records.
            </p>
            {[
              "TOTP",
              "Recovery codes",
              "Session revocation",
              "API keys",
              "Backup validation",
            ].map((scenario) => (
              <div className="sitem" key={scenario}>
                <button
                  className="dbtn"
                  onClick={() => run("security-test", { scenario })}
                >
                  Test {scenario}
                </button>
                <small role="status">{results[scenario]}</small>
              </div>
            ))}
            <h3>Manual testing</h3>
            <p>
              Create a separate synthetic owner and workspace. Open a private
              window, sign in with the one-time display below and use Security
              to test enrollment, recovery and session revocation. Existing
              accounts are unchanged.
            </p>
            <button
              className="dbtn dsolid"
              onClick={() =>
                run("lab", {}, "Create an isolated local test account?")
              }
            >
              Create sandbox login
            </button>
          </section>
        )}
      </fieldset>
    </div>
  );
}
