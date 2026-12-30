"use client";
import { useRef, useState } from "react";
import { studio, post, type Source } from "../../lib/bot-model";
import { encodeFile, type Upload, type Mailbox } from "../../lib/mail-model";
import { upload } from "../../studio/library";
import "./lab.css";

export default function Lab({
  org,
  workspace,
  role,
  files,
}: {
  org: string;
  workspace: string;
  role: string;
  files: Upload[];
}) {
  const input = useRef<HTMLInputElement>(null);
  const [file, pick] = useState<File>(),
    [busy, setBusy] = useState(false),
    [result, report] = useState(""),
    [error, fail] = useState(""),
    [rows, list] = useState<Mailbox["rows"]>([]),
    [id, select] = useState(""),
    [search, query] = useState("");
  function choose(f: Upload) {
    const sample = new File(
      [Uint8Array.from(atob(f.content), (v) => v.charCodeAt(0))],
      f.name,
      { type: f.name.endsWith(".pdf") ? "application/pdf" : "text/plain" },
    );
    const transfer = new DataTransfer();
    transfer.items.add(sample);
    input.current!.files = transfer.files;
    pick(sample);
    report("");
    fail("");
  }
  async function run(fn: () => Promise<string>) {
    setBusy(true);
    fail("");
    report("");
    try {
      report(await fn());
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function inbox<T>(change: object) {
    return post<T>("/api/identity/inbox", { org, change });
  }
  return (
    <main className="fixture-lab">
      <small>RELAY · DEVELOPMENT ONLY</small>
      <h1>Test file uploads</h1>
      <p>
        Workspace · {workspace}. Choose a sample to fill the file input
        directly. Nothing is uploaded until you confirm an action.
      </p>
      <fieldset disabled={busy}>
        <div>
          {files.map((f) => (
            <button type="button" key={f.name} onClick={() => choose(f)}>
              Use {f.name}
            </button>
          ))}
        </div>
        <label>
          Selected file
          <input
            type="file"
            ref={input}
            accept=".pdf,.txt"
            onChange={(e) => {
              pick(e.target.files?.[0]);
              report("");
              fail("");
            }}
          />
        </label>
        {file && (
          <p>
            {file.name} · {file.size} bytes
          </p>
        )}
        <h2>Knowledge Base</h2>
        <p>Add the file as a real source and check the extracted text.</p>
        <button
          disabled={!file || role === "VIEWER" || role === "AGENT"}
          onClick={() =>
            run(async () => {
              if (!file) throw Error("Select a file.");
              const type = file.name.toLowerCase().endsWith(".pdf")
                ? "PDF"
                : "TXT";
              const body =
                type === "PDF"
                  ? (await upload(file, 2000000)).split(",")[1]
                  : await file.text();
              const { id } = await studio<{ id: string }>(org, {
                kind: "source",
                type,
                title: file.name,
                url: "",
                body,
              });
              const item = (
                await studio<{ sources: Source[] }>(org, { kind: "list" })
              ).sources.find((v) => v.id === id);
              if (item?.state !== "Ready")
                throw Error(item?.error || "Source unavailable.");
              return (
                "Indexed · " +
                (
                  await studio<{ body: string }>(org, { kind: "read", id })
                ).body.slice(0, 400)
              );
            })
          }
        >
          Upload and verify text
        </button>
        <h2>Website conversation</h2>
        <p>
          Sending delivers the attachment to the selected visitor and switches
          the conversation to team handling. Use a test conversation only.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const box = await inbox<Mailbox>({ kind: "list", search });
              list(box.rows);
              select("");
              return box.rows.length
                ? "Select a conversation below."
                : "No conversations found.";
            });
          }}
        >
          <input
            aria-label="Search website chats"
            placeholder="Visitor, message or bot"
            value={search}
            onChange={(e) => query(e.target.value)}
          />
          <button>Find chats</button>
        </form>
        {rows.length > 0 && (
          <label>
            Test conversation
            <select value={id} onChange={(e) => select(e.target.value)}>
              <option value="">Select a chat</option>
              {rows.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.botName} · {v.name} · {v.last.slice(0, 45)}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          disabled={!file || !id || role === "VIEWER"}
          onClick={() => {
            if (
              !file ||
              !confirm(
                "Send " +
                  file.name +
                  " to " +
                  rows.find((v) => v.id === id)?.name +
                  "?",
              )
            )
              return;
            run(async () => {
              const payload = await encodeFile(file);
              await inbox({ kind: "reply", id, file: payload });
              const updated = await inbox<Mailbox>({ kind: "list", id });
              const item = updated.selected?.messages
                .slice()
                .reverse()
                .find((m) => m.role === "Team" && m.file?.name === file.name);
              if (
                !item?.file ||
                (await inbox<Upload>({ kind: "file", file: item.file.id }))
                  .content !== payload.content
              )
                throw Error(
                  "Sent, but file verification failed. Check the inbox.",
                );
              return "Sent and verified · " + file.name;
            });
          }}
        >
          Send and verify attachment
        </button>
      </fieldset>
      <div role="status">{busy ? "Processing…" : result}</div>
      {error && <p role="alert">{error}</p>}
      <nav>
        <a href="/dashboard?qa=knowledge">Knowledge Base</a>
        <a href="/dashboard?qa=inbox">Unified Inbox</a>
      </nav>
    </main>
  );
}
