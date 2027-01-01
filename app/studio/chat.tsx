"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  downloadFile,
  encodeFile,
  extensions,
  type Upload,
} from "../lib/mail-model";
import { Paperclip, Send, RotateCcw, X, MessageCircle } from "lucide-react";
import {
  copy,
  post,
  studio,
  type Action,
  type Config,
  type ChatResult,
  type Skin,
  type Line,
} from "../lib/bot-model";
import "./chat.css";
export function Transcript({
  lines,
  download,
}: {
  lines: Line[];
  download?: (id: string) => void;
}) {
  return lines.map((m, i) => (
    <div key={i} className={"rb-line " + m.role}>
      {m.role === "Team" && <small>Team</small>}
      {m.file && download ? (
        <button type="button" onClick={() => download(m.file!.id)}>
          <Paperclip size={14} /> {m.file.name} ↓
        </button>
      ) : (
        m.body
      )}
      {m.cite && (
        <small>
          {m.url ? (
            <a href={m.url} target="_blank" rel="noopener noreferrer">
              {m.cite} ↗
            </a>
          ) : (
            m.cite
          )}
        </small>
      )}
    </div>
  ));
}
function ink(color: string) {
  const [r, g, b] = color
    .slice(1)
    .match(/../g)!
    .map((h) => {
      const v = parseInt(h, 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? "#101815" : "white";
}
export default function Chat({
  org,
  config,
  bot,
}: {
  org?: string;
  config?: Config;
  bot?: string;
}) {
  const [data, set] = useState<ChatResult>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [draft, type] = useState(""),
    [capture, show] = useState(false);
  const log = useRef<HTMLDivElement>(null),
    lock = useRef(false);
  const path = "/api/widget",
    storage = "relay:" + bot;
  const skin: Skin | undefined = config || data?.skin;
  const token = data?.token;
  const state = data?.state || "Bot";
  useEffect(() => {
    if (!bot) return;
    let active = true;
    let saved: string | null = null;
    try {
      saved = sessionStorage.getItem(storage);
    } catch {}
    const init = (t: string | null): Promise<ChatResult> =>
      post(path, { bot, token: t || undefined, input: { poll: true } });
    init(saved)
      .catch((e) => {
        if (saved && e.message === "Session expired.") return init(null);
        throw e;
      })
      .then((r) => {
        if (active) set(r);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [bot, storage]);
  useEffect(() => {
    if (bot && skin && window.parent !== window)
      window.parent.postMessage(
        { relay: bot, side: skin.side, color: skin.color },
        "*",
      );
  }, [bot, skin]);
  useEffect(() => {
    if (!bot || !token) return;
    let active = true;
    const t = setInterval(async () => {
      if (document.hidden || lock.current) return;
      try {
        const next = await post<ChatResult>(path, {
          bot,
          token,
          input: { poll: true },
        });
        if (active && !lock.current)
          set((old) =>
            old && old.messages.length > next.messages.length ? old : next,
          );
      } catch (e) {
        if (active) fail((e as Error).message);
      }
    }, 4000);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, [bot, token, state]);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [data?.messages.length, capture]);
  async function send(input: Action) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    fail("");
    try {
      const result = bot
        ? await post<ChatResult>(path, { bot, input, token })
        : await studio<ChatResult>(org!, {
            kind: "test",
            input,
            config,
            node: data?.node || "",
            state,
          });
      if (!bot)
        result.messages = [...(data?.messages || []), ...result.messages];
      if (result.token)
        try {
          sessionStorage.setItem(storage, result.token);
        } catch {}
      set(result);
      show(!!result.capture);
      if (!input.attachment) type("");
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  if (!skin)
    return (
      <div className="rb-chat" role="status">
        {error || "Opening chat…"}
      </div>
    );
  const l = copy[skin.language];
  const options = config
    ? config.flow
        .filter((n) => n.parent === (data?.node || ""))
        .concat([])
        .map((n) => ({ id: n.id, label: n.label }))
    : data?.options || [];
  if (config && data?.node) options.push({ id: "root", label: l[6] });
  return (
    <section
      lang={skin.language === "Hindi" ? "hi" : "en"}
      className="rb-chat"
      style={
        {
          "--rb": skin.color,
          "--ink": ink(skin.color),
          borderRadius: skin.shape === "Square" ? 0 : 20,
        } as CSSProperties
      }
    >
      <header>
        {skin.logo ? (
          <span
            className="rb-logo"
            style={{ backgroundImage: "url(" + skin.logo + ")" }}
          />
        ) : (
          <MessageCircle size={21} />
        )}
        <strong>{skin.name}</strong>
        <button
          disabled={busy}
          title={l[6]}
          onClick={() => {
            if (bot) {
              try {
                sessionStorage.removeItem(storage);
              } catch {}
              location.reload();
            } else {
              set(undefined);
              show(false);
              type("");
              fail("");
            }
          }}
        >
          <RotateCcw size={16} />
        </button>
        {bot && (
          <button
            aria-label="Close"
            onClick={() =>
              window.parent.postMessage({ relay: bot, close: true }, "*")
            }
          >
            <X size={19} />
          </button>
        )}
      </header>
      <div ref={log} className="rb-log" aria-live="polite">
        <div className="rb-line">{skin.greeting}</div>
        <Transcript
          lines={data?.messages || []}
          download={
            bot
              ? async (file) => {
                  try {
                    downloadFile(
                      await post<Upload>(path, { bot, token, file }),
                    );
                  } catch (e) {
                    fail((e as Error).message);
                  }
                }
              : undefined
          }
        />
        {state === "Bot" && !capture && (
          <div className="rb-options">
            {[
              ...options,
              ...(skin.canCapture===false?[]:[{ id: "Capture", label: l[3] }]),
              { id: "Handoff", label: l[2] },
            ].map((v) => (
              <button
                disabled={busy}
                key={v.id}
                onClick={() => send({ choice: v.id })}
              >
                {v.label}
              </button>
            ))}
          </div>
        )}
        {capture && (
          <form
            className="rb-lead"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              send({
                lead: {
                  name: String(f.get("name")),
                  email: String(f.get("email")),
                },
              });
            }}
          >
            <input
              name="name"
              required
              maxLength={100}
              placeholder={l[8]}
              aria-label={l[8]}
            />
            <input
              name="email"
              required
              type="email"
              placeholder={l[9]}
              aria-label={l[9]}
            />
            <button disabled={busy}>{l[10]}</button>
            <button
              type="button"
              onClick={() => show(false)}
              aria-label="Cancel"
            >
              ×
            </button>
          </form>
        )}
        {busy && <div role="status">•••</div>}
      </div>
      {error && <small role="alert">{error}</small>}
      <form
        className="rb-compose"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) send({ text: draft });
        }}
      >
        {bot && (
          <label
            title="Send PDF, TXT, JPEG or PNG · 500 KB"
            className="rb-attach"
          >
            <Paperclip size={17} />
            <input
              type="file"
              disabled={busy}
              aria-label="Send attachment"
              accept={extensions}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                try {
                  const attachment = await encodeFile(file);
                  if (confirm("Send " + file.name + " to the team?"))
                    await send({ attachment });
                } catch (e) {
                  fail((e as Error).message);
                }
              }}
            />
          </label>
        )}
        <input
          aria-label={l[11]}
          placeholder={l[11]}
          value={draft}
          maxLength={500}
          onChange={(e) => type(e.target.value)}
        />
        <button disabled={busy || !draft.trim()} aria-label={l[7]}>
          <Send size={16} />
        </button>
      </form>
    </section>
  );
}
