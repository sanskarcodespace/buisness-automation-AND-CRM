import { useState } from "react";
import { FileText, Search, Trash2 } from "lucide-react";
import { studio, type Source } from "../lib/bot-model";
type Hit = { title: string; body: string };
export function upload(file: File, max: number): Promise<string> {
  if (file.size > max) throw Error("File exceeds the size limit.");
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(Error("Cannot read file."));
    r.readAsDataURL(file);
  });
}
export default function Library({
  org,
  sources,
  refresh,
}: {
  org: string;
  sources: Source[];
  refresh: () => Promise<void>;
}) {
  const [kind, set] = useState("FAQ"),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [hits, show] = useState<Hit[]>();
  async function run(fn: () => Promise<void>) {
    wait(true);
    fail("");
    try {
      await fn();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="st-grid">
      <div className="st-card">
        <h2>Add a source</h2>
        <p>
          Index approved material here, then attach it to an assistant before
          publishing.
        </p>
        <div className="st-row">
          {["FAQ", "Text", "Website", "PDF", "TXT"].map((k) => (
            <button
              key={k}
              aria-pressed={kind === k}
              onClick={() => set(k)}
              disabled={busy}
            >
              {k}
            </button>
          ))}
        </div>
        <form
          className="st-stack"
          key={kind}
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget,
              d = new FormData(form);
            run(async () => {
              let body = String(d.get("body") || "");
              const file = d.get("file") as File | null;
              if (file)
                body =
                  kind === "PDF"
                    ? (await upload(file, 2000000)).split(",")[1]
                    : await file.text();
              if (kind !== "PDF" && body.length > 100000)
                throw Error("Split text into smaller files first.");
              const { id } = await studio<{ id: string }>(org, {
                kind: "source",
                type: kind,
                title: d.get("title"),
                url: d.get("url") || "",
                body,
              });
              await refresh();
              show(undefined);
              const { sources: items } = await studio<{ sources: Source[] }>(
                org,
                { kind: "list" },
              );
              const item = items.find((v) => v.id === id);
              if (item?.error) throw Error(item.error);
              form.reset();
            });
          }}
        >
          <label>
            {kind === "FAQ" ? "Question" : "Source title"}
            <input name="title" maxLength={120} required />
          </label>
          {kind === "Website" ? (
            <label>
              Public HTTPS page
              <input
                type="url"
                name="url"
                required
                placeholder="https://example.org/help"
              />
            </label>
          ) : kind === "TXT" || kind === "PDF" ? (
            <label>
              {kind === "TXT"
                ? "UTF-8 text · 100,000 characters"
                : "Text PDF · 2 MB max"}
              <input
                name="file"
                type="file"
                required
                accept={"." + kind.toLowerCase()}
              />
            </label>
          ) : (
            <label>
              {kind === "FAQ" ? "Answer" : "Content"}
              <textarea
                name="body"
                rows={7}
                maxLength={kind === "FAQ" ? 1800 : 100000}
                required
              />
            </label>
          )}
          <button disabled={busy} className="st-main">
            {busy ? "Processing…" : "Add and index"}
          </button>
        </form>
        {error && <p role="alert">{error}</p>}
      </div>
      <div className="st-card">
        <h2>Source library · {sources.length}</h2>
        <form
          className="st-row"
          onSubmit={(e) => {
            e.preventDefault();
            const text = new FormData(e.currentTarget).get("search");
            run(async () =>
              show(
                (
                  await studio<{ results: Hit[] }>(org, {
                    kind: "search",
                    text,
                  })
                ).results,
              ),
            );
          }}
        >
          <input
            placeholder="Search indexed passages"
            aria-label="Search knowledge"
            name="search"
            required
            maxLength={300}
          />
          <button disabled={busy}>
            <Search size={15} /> Search
          </button>
        </form>
        {hits && (
          <>
            <button onClick={() => show(undefined)}>Back to sources</button>
            {!hits.length && <p>No matching passages.</p>}
            {hits.map((v, i) => (
              <div key={i} className="st-item">
                <strong>{v.title}</strong>
                <p className="st-body">{v.body}</p>
              </div>
            ))}
          </>
        )}
        {!hits && !sources.length && (
          <p>
            Start with a frequent customer question. Keep each answer focused on
            one topic.
          </p>
        )}
        {!hits &&
          sources.map((v) => (
            <div key={v.id} className="st-item">
              <div className="st-row">
                <FileText size={17} />
                <strong>{v.title}</strong>
                <small>{v.kind}</small>
                <span className="st-pill">{v.state}</span>
              </div>
              {v.kind === "Website" && <small>{v.url}</small>}
              {v.error && <p role="alert">{v.error}</p>}
              <div className="st-row">
                <small>{new Date(v.modified).toLocaleDateString()}</small>
                {v.kind === "Website" && v.state === "Failed" && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await studio(org, { kind: "retry", id: v.id });
                        await refresh();
                      })
                    }
                  >
                    {busy ? "Processing…" : "Retry extraction"}
                  </button>
                )}
                {v.state === "Ready" && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      run(async () =>
                        show([
                          {
                            title: v.title,
                            ...(await studio<{ body: string }>(org, {
                              kind: "read",
                              id: v.id,
                            })),
                          },
                        ]),
                      )
                    }
                  >
                    View text
                  </button>
                )}
                <button
                  disabled={busy}
                  aria-label={"Remove " + v.title}
                  onClick={() => {
                    if (
                      confirm(
                        "Remove this source from all answers, including published assistants?",
                      )
                    )
                      run(async () => {
                        await studio(org, { kind: "remove", id: v.id });
                        await refresh();
                      });
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
      </div>
    </div>
  );
}
