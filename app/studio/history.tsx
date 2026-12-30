import { useEffect, useState } from "react";
import { messageTime, downloadFile, type Upload } from "../lib/mail-model";
import { post, studio, type Thread } from "../lib/bot-model";
import { Transcript } from "./chat";
export default function History({
  org,
  id,
  zone,
}: {
  org: string;
  id: string;
  zone: string;
}) {
  const [list, set] = useState<Thread[]>([]),
    [key, open] = useState(""),
    [rev, refresh] = useState(0),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [offset, page] = useState(0);
  const selected = list.find((t) => t.id === key);
  useEffect(() => {
    let active = true;
    const load = () =>
      studio<{ threads: Thread[] }>(org, { kind: "threads", id, offset })
        .then((v) => {
          if (active) set(v.threads);
        })
        .catch((e) => {
          if (active) fail(e.message);
        });
    load();
    const t = setInterval(() => {
      if (!document.hidden) load();
    }, 20000);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, [org, id, rev, offset]);
  async function respond(text?: string) {
    wait(true);
    fail("");
    try {
      await studio(org, { kind: text ? "reply" : "resume", text, id: key });
      refresh((r) => r + 1);
      return true;
    } catch (e) {
      fail((e as Error).message);
      return false;
    } finally {
      wait(false);
    }
  }
  return (
    <div className="st-grid">
      <div className="st-card">
        <div className="st-row">
          <h2>Conversations</h2>
          <button onClick={() => refresh((r) => r + 1)}>Refresh</button>
        </div>
        {!list.length && (
          <p>
            No visitor messages on this page. Playground tests stay private.
          </p>
        )}
        {list.map((t) => (
          <button
            className="st-thread"
            key={t.id}
            aria-pressed={key === t.id}
            onClick={() => open(t.id)}
          >
            <span>{t.messages.at(-1)?.body.slice(0, 54)}</span>
            <small>
              {t.state} · {messageTime(t.modified, zone)}
            </small>
          </button>
        ))}
        <div className="st-row">
          <button disabled={!offset} onClick={() => page(offset - 100)}>
            Previous
          </button>
          <button
            disabled={list.length < 100}
            onClick={() => page(offset + 100)}
          >
            Next
          </button>
        </div>
      </div>
      <div className="st-card">
        {error && <p role="alert">{error}</p>}
        {!selected ? (
          <p>
            Select a conversation to review messages or take over. Waiting
            visitors appear first.
          </p>
        ) : (
          <>
            <h2>
              {selected.state === "Waiting"
                ? "Handoff requested"
                : selected.state === "Team"
                  ? "Team handling"
                  : "Assistant handling"}
            </h2>
            <div className="st-history">
              <Transcript
                lines={selected.messages}
                download={async (file) => {
                  try {
                    downloadFile(
                      await post<Upload>("/api/identity/inbox", {
                        org,
                        change: { kind: "file", file },
                      }),
                    );
                  } catch (e) {
                    fail((e as Error).message);
                  }
                }}
              />
            </div>
            <form
              key={key}
              className="st-stack"
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                if (await respond(String(new FormData(form).get("reply"))))
                  form.reset();
              }}
            >
              <textarea
                name="reply"
                required
                maxLength={1200}
                placeholder="Reply in this visitor’s chat"
                aria-label="Reply"
              />
              <button disabled={busy} className="st-main">
                Send as team
              </button>
            </form>
            {selected.state !== "Bot" && (
              <button disabled={busy} onClick={() => respond()}>
                Return to assistant
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
