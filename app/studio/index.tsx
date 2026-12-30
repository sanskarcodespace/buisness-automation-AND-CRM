"use client";
import { useState, useEffect } from "react";
import {
  Bot as BotIcon,
  Copy,
  Plus,
  Smartphone,
  Monitor,
  Trash2,
} from "lucide-react";
import {
  configuration,
  studio,
  copy,
  fresh,
  type Config,
  type Bot,
  type Source,
} from "../lib/bot-model";
import type { Board, Change } from "../lib/board";
import Library, { upload } from "./library";
import Chat from "./chat";
import Flow from "./flow";
import History from "./history";
import "./studio.css";
type Data = { bots: Bot[]; sources: Source[] };
type Props = {
  b: Board;
  knowledge: boolean;
  handoff?: string;
  send: (c: Change) => Promise<boolean>;
};
export default function Studio({ b, knowledge, send, handoff }: Props) {
  const org = b.org,
    write = ["MANAGER", "ADMIN", "OWNER"].includes(b.role);
  const [data, set] = useState<Data>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [notice, tell] = useState(""),
    [id, select] = useState(""),
    [c, edit] = useState(fresh),
    [tab, view] = useState(write && !handoff ? "Basics" : "Conversations"),
    [mobile, size] = useState(false),
    [rev, retry] = useState(0);
  const bot = data?.bots.find((v) => v.id === id);
  function load(d: Data, key?: string) {
    const item = d.bots.find((v) => v.id === key) || d.bots[0];
    set(d);
    select(item?.id || "");
    edit(item?.draft || fresh);
  }
  useEffect(() => {
    let active = true;
    studio<Data>(org, { kind: "list" })
      .then((d) => {
        if (active) load(d, handoff);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [org, rev, handoff]);
  if (b.role === "VIEWER" || (knowledge && !write))
    return (
      <div className="dp">Ask a workspace manager for access to this tool.</div>
    );
  if (!data)
    return (
      <div className="dp">
        {error ? (
          <>
            {error}{" "}
            <button className="dbtn" onClick={() => retry(rev + 1)}>
              Retry
            </button>
          </>
        ) : (
          "Opening workspace…"
        )}
      </div>
    );
  if (knowledge)
    return (
      <div className="studio">
        <Library
          org={org}
          sources={data.sources}
          refresh={async () => {
            set(await studio<Data>(org, { kind: "list" }));
            void send({ kind: "refresh" });
          }}
        />
      </div>
    );
  const ready = data.sources.filter((v) => v.state === "Ready");
  const dirty = JSON.stringify(c) !== JSON.stringify(bot?.draft || fresh);
  const discard = () => !dirty || confirm("Discard unsaved changes?");
  function patch(values: Partial<Config>) {
    edit({ ...c, ...values });
    tell("");
    fail("");
  }
  function choose(item?: Bot) {
    if (!discard()) return;
    select(item?.id || "");
    edit(item?.draft || fresh);
    fail("");
    tell("");
    view(write ? "Basics" : "Conversations");
  }
  async function save(kind: string) {
    if (busy) return;
    if (
      kind === "delete" &&
      !confirm(
        "Permanently delete this assistant and its conversation history?",
      )
    )
      return;
    const config = {
      ...c,
      sources: c.sources.filter((key) => ready.some((s) => s.id === key)),
    };
    const duplicate = kind === "duplicate";
    if (duplicate) config.name = c.name.slice(0, 52) + " copy";
    if (kind !== "delete") {
      const valid = configuration.safeParse(config);
      if (!valid.success) {
        const i = valid.error.issues[0];
        fail(i.path.join(" ") + " " + i.message);
        return;
      }
    }
    wait(true);
    fail("");
    tell("");
    try {
      const r = await studio<{ id?: string }>(org, {
        kind: duplicate ? "save" : kind,
        config,
        id: duplicate ? undefined : bot?.id,
        version: bot?.version,
      });
      load(await studio<Data>(org, { kind: "list" }), r.id);
      tell(
        kind === "delete"
          ? "Deleted"
          : kind === "publish"
            ? "Published · Embed code in Widget"
            : kind === "unpublish"
              ? "Widget offline"
              : "Draft saved",
      );
      if (kind === "delete") view("Basics");
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const script = `<script async src="${location.origin}/relay.js" data-bot="${id}"></script>`;
  return (
    <div className="studio">
      <div className="st-row st-top">
        <BotIcon size={20} />
        <select
          aria-label="Assistant"
          value={id}
          disabled={busy}
          onChange={(e) =>
            choose(data.bots.find((v) => v.id === e.target.value))
          }
        >
          {!id && <option value="">New assistant</option>}
          {data.bots.map((v) => (
            <option value={v.id} key={v.id}>
              {v.draft.name}
            </option>
          ))}
        </select>
        <span className="st-pill">
          {bot?.published ? "Published" : "Draft"}
          {dirty ? " · Unsaved" : ""}
        </span>
        {write && (
          <>
            <button disabled={busy} onClick={() => choose()}>
              <Plus size={15} />
              New
            </button>
            {bot && (
              <>
                <button disabled={busy} onClick={() => save("duplicate")}>
                  <Copy size={14} />
                  Duplicate
                </button>
                <button
                  disabled={busy}
                  onClick={() => save("delete")}
                  aria-label="Delete assistant"
                >
                  <Trash2 size={15} />
                </button>
              </>
            )}
            <button disabled={busy} onClick={() => save("save")}>
              Save draft
            </button>
            {bot?.published && (
              <button disabled={busy} onClick={() => save("unpublish")}>
                Unpublish
              </button>
            )}
            <button
              className="st-main"
              disabled={busy}
              onClick={() => save("publish")}
            >
              {bot?.published ? "Publish changes" : "Publish"}
            </button>
          </>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && <strong role="status">{notice}</strong>}
      <div className="st-row st-tabs">
        {(write
          ? ["Basics", "Flow", "Knowledge", "Widget", "Conversations"]
          : ["Conversations"]
        ).map((v) => (
          <button aria-pressed={tab === v} key={v} onClick={() => view(v)}>
            {v}
          </button>
        ))}
      </div>
      {tab === "Conversations" ? (
        id ? (
          <History zone={b.profile.zone} key={id} org={org} id={id} />
        ) : (
          <p>Save an assistant to view conversations.</p>
        )
      ) : (
        <div className="st-grid">
          <fieldset className="st-card" disabled={busy}>
            {tab === "Basics" && (
              <>
                <h2>Assistant identity</h2>
                <label>
                  Display name
                  <input
                    maxLength={60}
                    value={c.name}
                    onChange={(e) => patch({ name: e.target.value })}
                  />
                </label>
                <label>
                  Language
                  <select
                    value={c.language}
                    onChange={(e) => {
                      const language = e.target.value as Config["language"];
                      patch({
                        language,
                        greeting:
                          c.greeting === copy[c.language][0]
                            ? copy[language][0]
                            : c.greeting,
                        fallback:
                          c.fallback === copy[c.language][1]
                            ? copy[language][1]
                            : c.fallback,
                      });
                    }}
                  >
                    {Object.keys(copy).map((l) => (
                      <option key={l}>{l}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Personality
                  <input
                    value={c.personality}
                    maxLength={300}
                    onChange={(e) => patch({ personality: e.target.value })}
                  />
                </label>
                <label>
                  Instructions
                  <textarea
                    value={c.instructions}
                    maxLength={3000}
                    onChange={(e) => patch({ instructions: e.target.value })}
                  />
                </label>
                <small>
                  Local mode uses exact excerpts and authored replies.
                  Personality and instructions are saved for a model provider.
                  Sources keep their original language.
                </small>
                <label>
                  Greeting
                  <textarea
                    maxLength={600}
                    value={c.greeting}
                    onChange={(e) => patch({ greeting: e.target.value })}
                  />
                </label>
                <label>
                  Fallback
                  <textarea
                    maxLength={600}
                    value={c.fallback}
                    onChange={(e) => patch({ fallback: e.target.value })}
                  />
                </label>
              </>
            )}
            {tab === "Flow" && (
              <Flow config={c} change={(flow) => patch({ flow })} />
            )}
            {tab === "Knowledge" && (
              <>
                <h2>Answer sources</h2>
                <p>
                  Only selected passages can appear in public answers. Use
                  Knowledge Base to add more.
                </p>
                {!ready.length && (
                  <p>
                    No indexed sources yet. Unmatched questions use your
                    fallback.
                  </p>
                )}
                {ready.map((v) => (
                  <label key={v.id} className="st-check">
                    <input
                      type="checkbox"
                      checked={c.sources.includes(v.id)}
                      onChange={(e) =>
                        patch({
                          sources: e.target.checked
                            ? [...c.sources, v.id]
                            : c.sources.filter((k) => k !== v.id),
                        })
                      }
                    />
                    {v.title} · {v.kind}
                  </label>
                ))}
              </>
            )}
            {tab === "Widget" && (
              <>
                <h2>Website appearance</h2>
                <label>
                  Brand colour · {c.color}
                  <input
                    type="color"
                    value={c.color}
                    onChange={(e) => patch({ color: e.target.value })}
                  />
                </label>
                <label>
                  Position
                  <select
                    value={c.side}
                    onChange={(e) =>
                      patch({ side: e.target.value as Config["side"] })
                    }
                  >
                    <option>Left</option>
                    <option>Right</option>
                  </select>
                </label>
                <label>
                  Corners
                  <select
                    value={c.shape}
                    onChange={(e) =>
                      patch({ shape: e.target.value as Config["shape"] })
                    }
                  >
                    <option>Rounded</option>
                    <option>Square</option>
                  </select>
                </label>
                <label>
                  Logo · PNG, JPEG or WebP up to 70 KB
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f)
                        try {
                          const logo = await upload(f, 70000);
                          edit((old) => ({ ...old, logo }));
                        } catch (e) {
                          fail((e as Error).message);
                        }
                    }}
                  />
                </label>
                {c.logo && (
                  <button onClick={() => patch({ logo: "" })}>
                    Remove logo
                  </button>
                )}
                {bot?.published ? (
                  <>
                    <label>
                      Published embed script
                      <textarea readOnly rows={4} value={script} />
                    </label>
                    <button
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(script);
                          tell("Embed code copied");
                        } catch {
                          fail("Select and copy the script above.");
                        }
                      }}
                    >
                      Copy script
                    </button>
                    {process.env.NODE_ENV === "development" && (
                      <a
                        href={"/qa/widget/" + id}
                        target="_blank"
                        rel="noopener"
                      >
                        Open live widget test ↗
                      </a>
                    )}
                    <small>
                      Install before the closing body tag. Visitors must be able
                      to reach this Relay origin.
                    </small>
                  </>
                ) : (
                  <p>Publish to generate your website script.</p>
                )}
              </>
            )}
          </fieldset>
          <div
            className="st-preview"
            style={{ justifyItems: c.side === "Left" ? "start" : "end" }}
          >
            <div className="st-row">
              <strong>Playground</strong>
              <span className="st-pill">Local test</span>
              <button
                aria-label="Desktop preview"
                aria-pressed={!mobile}
                onClick={() => size(false)}
              >
                <Monitor size={16} />
              </button>
              <button
                aria-label="Mobile preview"
                aria-pressed={mobile}
                onClick={() => size(true)}
              >
                <Smartphone size={16} />
              </button>
            </div>
            <div
              style={{
                width: mobile ? 320 : 390,
                maxWidth: "100%",
                height: mobile ? 550 : 490,
              }}
            >
              <Chat
                key={id + c.language + JSON.stringify(c.flow)}
                org={org}
                config={c}
              />
            </div>
            <small>
              No paid API, CRM writes or live handoffs in this preview.
            </small>
          </div>
        </div>
      )}
    </div>
  );
}
