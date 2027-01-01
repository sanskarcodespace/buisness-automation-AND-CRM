"use client";
import { useState, useEffect } from "react";
import type { Board } from "./lib/board";
import { post } from "./lib/bot-model";
import { settingsTime } from "./lib/settings-time";
import {
  blank,
  labels,
  vendors,
  type Vendor,
  type Snapshot,
  type Profile,
} from "./lib/ai-model";
import "./billing.css";
import "./agents.css";

const money = (n: number | null) =>
  n == null
    ? "Unreported"
    : n.toLocaleString("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 6,
      });
function request(org: string, change: object) {
  return post<Snapshot>("/api/identity/agents", { org, change });
}
export default function Providers({ b }: { b: Board }) {
  const [data, set] = useState<Snapshot>(),
    [vendor, choose] = useState<Vendor>("OpenAI"),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [notice, tell] = useState("");
  const org = b.org,
    can =
      ["OWNER", "ADMIN"].includes(b.role) &&
      !b.profile.restricted?.some((x) =>
        ["Studio", "Integrations"].includes(x),
      );
  const date = settingsTime(b.profile, "workspace");
  useEffect(() => {
    if (!can) return;
    let active = true;
    request(org, { kind: "providers" })
      .then((r) => {
        if (active) set(r);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [org, can]);
  async function run(kind: string, extra: object = {}) {
    if (busy) return;
    wait(true);
    fail("");
    tell("");
    try {
      const fresh = await request(org, {
        kind,
        vendor,
        version: data?.version,
        ...extra,
      });
      set(fresh);
      tell(
        kind === "probe"
          ? fresh.config.providers[vendor]?.status || "Not tested"
          : kind === "providers"
            ? "Usage refreshed"
            : "Settings saved",
      );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  if (!can)
    return (
      <div className="dp">
        Owner or admin access to Studio and Integrations is required.
      </div>
    );
  const cfg = data?.config;
  return (
    <div className="bill ag">
      <div className="brow">
        <div>
          <h2>AI Providers</h2>
          <small>Workspace settings · {b.profile.zone}</small>
        </div>
        <div className="btools">
          <a href="/dashboard?view=agents">AI Agents</a>
          {process.env.NODE_ENV === "development" && b.role === "OWNER" && (
            <a href="/dashboard?qa=agent-tests">Simulated QA lab</a>
          )}
          <button
            disabled={busy}
            className="dbtn"
            onClick={() => run("providers")}
          >
            Refresh
          </button>
        </div>
      </div>
      {error && (
        <div role="alert" className="derror">
          {error}
        </div>
      )}
      {busy || (!data && !error) ? (
        <div className="dskeleton">Loading provider settings…</div>
      ) : (
        <b role="status">{notice}</b>
      )}
      {data && cfg && (
        <>
          <section>
            <div className="brow">
              <h3>{labels[cfg.primary]}</h3>
              <b>
                {cfg.primary === "Local" || !data.live
                  ? "Local"
                  : "Live · " + cfg.primary}
              </b>
            </div>
            <small>
              {data.live
                ? "Server permits live requests. Only explicitly enabled connections can run."
                : "External and Ollama connections are disabled on this server. Relay rules require no key."}{" "}
              Automatic fallback is limited to Relay local rules.
            </small>
            <div className="agrid">
              {(
                [
                  ["Today", data.today, cfg.daily],
                  ["This month", data.month, cfg.monthly],
                ] as const
              ).map(([title, used, max]) => (
                <div key={title}>
                  <small>{title} · estimated plus holds</small>
                  <h3>
                    {money(used)} / {money(max)}
                  </h3>
                  {max > 0 ? (
                    <>
                      <progress
                        aria-label={title}
                        max={max}
                        value={Math.min(max, used)}
                      />
                      {used >= max * 0.8 && (
                        <b>
                          {used >= max
                            ? " Budget exhausted"
                            : " Approaching limit"}
                        </b>
                      )}
                    </>
                  ) : (
                    <b>Paid usage blocked</b>
                  )}
                </div>
              ))}
            </div>
            {data.held > 0 && (
              <small>
                Reserved for attempts with missing usage · {money(data.held)}
              </small>
            )}
            <form
              key={data.version}
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget),
                  primary = f.get("primary");
                if (
                  primary !== "Local" &&
                  !confirm(
                    "Allow agents using Workspace default to send redacted requests to " +
                      primary +
                      "?",
                  )
                )
                  return;
                run("policy", {
                  policy: {
                    primary,
                    daily: Number(f.get("daily")),
                    monthly: Number(f.get("monthly")),
                    fallback: f.has("fallback"),
                  },
                });
              }}
            >
              <fieldset className="agrid" disabled={busy}>
                <label>
                  Workspace default
                  <select name="primary" defaultValue={cfg.primary}>
                    <option value="Local">Relay local rules</option>
                    {vendors
                      .filter((v) => cfg.providers[v]?.enabled && data.live)
                      .map((v) => (
                        <option key={v} value={v}>
                          {labels[v]}
                        </option>
                      ))}
                  </select>
                </label>
                {(["daily", "monthly"] as const).map((k) => (
                  <label key={k}>
                    {k === "daily" ? "Daily" : "Monthly"} cap · INR
                    <input
                      type="number"
                      required
                      name={k}
                      min="0"
                      step=".01"
                      defaultValue={cfg[k]}
                    />
                  </label>
                ))}
                <label>
                  <input
                    type="checkbox"
                    name="fallback"
                    defaultChecked={cfg.fallback}
                  />
                  Local fallback on failure
                </label>
                <button className="dbtn dsolid">Save policy</button>
              </fieldset>
            </form>
          </section>
          <nav>
            {vendors.map((v) => (
              <button
                key={v}
                disabled={busy}
                aria-current={v === vendor ? "page" : undefined}
                onClick={() => {
                  choose(v);
                  fail("");
                  tell("");
                }}
              >
                {labels[v]}
                {cfg.providers[v]?.enabled && data.live ? " · Live" : ""}
              </button>
            ))}
          </nav>
          <ConnectionForm
            key={vendor + data.version}
            {...{ vendor, busy, run, data, date }}
          />
          <section>
            <h3>Provider usage · All time</h3>
            <small>
              Reported tokens and estimated costs use the prices saved at
              request time. Missing figures are excluded. Connection checks do
              not generate completions.
            </small>
            {!data.usage.length && <p>No provider requests recorded.</p>}
            {data.usage.map((u) => (
              <div key={u.vendor + u.model} className="brow">
                <strong>
                  {u.vendor} · {u.model}
                </strong>
                <span>
                  {u.calls} attempts · {u.tokens ?? "Unreported"} tokens ·{" "}
                  {money(u.cost)}
                </span>
              </div>
            ))}
            {data.events.length > 0 && (
              <details>
                <summary>Latest 30 attempts</summary>
                {data.events.map((e, i) => (
                  <p key={i}>
                    {date(e.created)} · {e.vendor} · {e.model} · {e.purpose} ·{" "}
                    {e.status}
                  </p>
                ))}
              </details>
            )}
          </section>
        </>
      )}
    </div>
  );
}
function ConnectionForm({
  vendor,
  busy,
  data,
  run,
  date,
}: {
  vendor: Vendor;
  busy: boolean;
  data: Snapshot;
  run: (kind: string, extra?: object) => Promise<void>;
  date: (s: string) => string;
}) {
  const saved = data.config.providers[vendor] ?? blank;
  const [p, edit] = useState<Profile>(saved);
  const local = vendor === "Ollama",
    has = data.keys.includes(vendor);
  return (
    <section>
      <div className="brow">
        <h3>{labels[vendor]}</h3>
        <b>
          {saved.enabled && data.live ? "Live" : "Disabled"} · {saved.status}
        </b>
      </div>
      {saved.tested && (
        <small>
          Model list checked {date(saved.tested)} · Model compatibility depends
          on the chosen endpoint.
        </small>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const field = e.currentTarget.elements.namedItem(
            "key",
          ) as HTMLInputElement | null;
          const key = field?.value.trim();
          if (
            key &&
            has &&
            !confirm(
              "Replace the encrypted credential and disable this connection?",
            )
          )
            return;
          const enabled = !key && p.enabled;
          if (
            enabled &&
            !confirm(
              "Enable live processing for agents selecting this provider? This can incur costs.",
            )
          )
            return;
          if (field) field.value = "";
          run("configure", {
            key,
            profile: { ...p, enabled },
            confirm: enabled,
          });
        }}
      >
        <fieldset disabled={busy}>
          <div className="agrid">
            {local ? (
              <p>
                Local Ollama on 127.0.0.1:11434. Only installed models are
                listed. No model downloads.
              </p>
            ) : (
              <label>
                API key · {has ? "•••••••• saved" : "Not configured"}
                <input
                  name="key"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={1024}
                  placeholder={
                    has ? "Leave empty to keep" : "Enter server credential"
                  }
                />
              </label>
            )}
            <label>
              Available model
              <select
                value={p.model}
                onChange={(e) =>
                  edit({
                    ...p,
                    model: e.target.value,
                    enabled: false,
                    input: 0,
                    output: 0,
                  })
                }
              >
                <option value="">Test connection to discover models</option>
                {saved.models.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            {(["temperature", "maxTokens", "input", "output"] as const)
              .filter((k) => !local || k === "temperature" || k === "maxTokens")
              .map((k) => (
                <label key={k}>
                  {
                    {
                      temperature: "Temperature · supported models",
                      maxTokens: "Maximum output tokens",
                      input: "Input INR per million tokens",
                      output: "Output INR per million tokens",
                    }[k]
                  }
                  <input
                    type="number"
                    required
                    min={k === "maxTokens" ? 32 : 0}
                    max={
                      k === "temperature"
                        ? 1
                        : k === "maxTokens"
                          ? 2048
                          : 10000000
                    }
                    step={k === "maxTokens" ? 1 : "any"}
                    value={p[k]}
                    onChange={(e) =>
                      edit({ ...p, [k]: Number(e.target.value) })
                    }
                  />
                </label>
              ))}
            <label>
              <input
                type="checkbox"
                checked={p.enabled}
                disabled={
                  !p.enabled &&
                  (!data.live || !p.model || !saved.models.includes(p.model))
                }
                onChange={() => edit({ ...p, enabled: !p.enabled })}
              />
              Enable live processing
            </label>
          </div>
          <small>
            Save credentials first, then test model discovery. Tests use the
            stored key. New keys disable live processing until verified.
          </small>
          <div className="btools">
            <button className="dbtn dsolid">Save connection</button>
            <button
              className="dbtn"
              type="button"
              disabled={!data.live || (!local && !has)}
              onClick={() => run("probe")}
            >
              Test connection
            </button>
            {data.config.providers[vendor] && (
              <button
                className="dbtn"
                type="button"
                onClick={() => {
                  if (confirm("Remove the saved connection and credential?"))
                    run("remove");
                }}
              >
                Disconnect
              </button>
            )}
          </div>
        </fieldset>
      </form>
    </section>
  );
}
