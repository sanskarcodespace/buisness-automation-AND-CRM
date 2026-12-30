import { useState, useRef, useEffect } from "react";
import { Minus, Plus, RotateCcw, Play } from "lucide-react";
const steps = [
  "Start",
  "Welcome message",
  "Collect customer details",
  "AI question",
  "Conditional decision",
  "Lead qualification",
  "CRM update",
  "Follow-up message",
];
const defaults = [
  "New website chat",
  "Welcome to Haven Homes!",
  "What’s your name and city?",
  "What’s your budget?",
  "Budget over ₹80 lakh?",
  "Priority buyer",
  "Save contact and budget",
  "Would you like a site visit?",
];
const origin = steps.map((_, i) => ({
  x: 22 + ([1, 2].includes(i % 4) ? 240 : 0),
  y: 18 + Math.floor(i / 2) * 99,
}));
export function Builder() {
  const [pos, set] = useState(origin),
    [values, edit] = useState(defaults),
    [id, pick] = useState(1),
    [override, scale] = useState<number | null>(null),
    [step, test] = useState(-1),
    [yes, branch] = useState(true);
  const canvas = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);
  const zoom = override ?? fit;
  useEffect(() => {
    const host = canvas.current;
    if (!host) return;
    const observer = new ResizeObserver(([entry]) => {
      setFit(Math.min(1, Math.floor(entry.contentRect.width / 5) / 100));
      scale(null);
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);
  function move(i: number, x: number, y: number) {
    set((old) =>
      old.map((p, j) =>
        i === j
          ? {
              x: Math.min(288, Math.max(0, x)),
              y: Math.min(349, Math.max(0, y)),
            }
          : p,
      ),
    );
  }
  return (
    <div className="split panel">
      <div>
        <div className="row tools">
          <button
            aria-label="Zoom out"
            disabled={zoom <= Math.min(fit, 0.6)}
            onClick={() =>
              scale(Math.max(Math.min(fit, 0.6), +(zoom - 0.2).toFixed(2)))
            }
          >
            <Minus />
          </button>
          {Math.round(zoom * 100)}%
          <button
            aria-label="Zoom in"
            disabled={zoom >= 1.6}
            onClick={() => scale(Math.min(1.6, +(zoom + 0.2).toFixed(2)))}
          >
            <Plus />
          </button>
          <button
            onClick={() => {
              set(origin);
              scale(null);
              pick(1);
              edit(defaults);
              test(-1);
              branch(true);
            }}
          >
            <RotateCcw size={16} />
            Reset
          </button>
        </div>
        <div
          ref={canvas}
          className="canvas"
          style={{ height: Math.ceil(fit * 410) + 10 }}
        >
          <div
            style={{
              width: 500 * zoom,
              height: 410 * zoom,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                position: "relative",
                width: 500,
                height: 410,
                transform: "scale(" + zoom + ")",
                transformOrigin: "top left",
              }}
            >
              <svg width="500" height="410">
                {pos.slice(1).map((p, i) => (
                  <path
                    key={i}
                    d={
                      "M" +
                      (pos[i].x + 106) +
                      " " +
                      (pos[i].y + 30) +
                      " L" +
                      (p.x + 106) +
                      " " +
                      (p.y + 30)
                    }
                    stroke="#10ae81"
                    strokeWidth="3"
                    strokeDasharray="6 4"
                  />
                ))}
              </svg>
              {steps.map((s, i) => (
                <button
                  key={s}
                  className="node"
                  aria-pressed={id === i}
                  style={{ left: pos[i].x, top: pos[i].y }}
                  onClick={() => pick(i)}
                  onKeyDown={(e) => {
                    if (e.key.startsWith("Arrow")) {
                      e.preventDefault();
                      move(
                        i,
                        pos[i].x +
                          (e.key === "ArrowLeft"
                            ? -10
                            : e.key === "ArrowRight"
                              ? 10
                              : 0),
                        pos[i].y +
                          (e.key === "ArrowUp"
                            ? -10
                            : e.key === "ArrowDown"
                              ? 10
                              : 0),
                      );
                    }
                  }}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    pick(i);
                    const { clientX: x, clientY: y } = e;
                    const p = pos[i];
                    e.currentTarget.onpointermove = (m) => {
                      if (m.buttons)
                        move(
                          i,
                          p.x + (m.clientX - x) / zoom,
                          p.y + (m.clientY - y) / zoom,
                        );
                    };
                  }}
                  onLostPointerCapture={(e) =>
                    (e.currentTarget.onpointermove = null)
                  }
                >
                  {i + 1}. {s}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div>
        <small>Step {id + 1} of 8 · Drag or use arrow keys</small>
        <h3>{steps[id]}</h3>
        <label>
          Step content
          <input
            maxLength={120}
            value={values[id]}
            onChange={(e) =>
              edit(values.map((v, i) => (i === id ? e.target.value : v)))
            }
          />
        </label>
        <button
          className="primary"
          onClick={() => {
            test(0);
            pick(0);
            branch(true);
          }}
        >
          <Play size={14} />
          Test chatbot
        </button>
        {step >= 0 && (
          <div className="bubble" aria-live="polite">
            {step === 5 && !yes
              ? "Nurture lead"
              : values[step] || defaults[step]}
            {step < 7 ? (
              <div className="row">
                {(step === 4 ? ["Yes", "No"] : ["Continue"]).map((a, i) => (
                  <button
                    className="outline"
                    key={a}
                    onClick={() => {
                      if (step === 4) branch(!i);
                      test(step + 1);
                      pick(step + 1);
                    }}
                  >
                    {a}
                  </button>
                ))}
              </div>
            ) : (
              <p>Simulation complete</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
const stages = [
  "Website URL",
  "Website pages",
  "PDF documents",
  "Custom FAQs",
  "AI personality",
  "Appearance",
  "Test chatbot",
  "Publish chatbot",
];
export function Knowledge() {
  const [i, set] = useState(0),
    [url, site] = useState("https://haven.example"),
    [pdf, add] = useState(false),
    [q, question] = useState("Where are you based?"),
    [a, answer] = useState("Our office is in Noida."),
    [tone, change] = useState("Friendly"),
    [color, paint] = useState("#00795d"),
    [chat, reply] = useState(""),
    [pages, check] = useState(["Listings"]),
    [busy, wait] = useState(false);
  return (
    <div className="panel split">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          wait(true);
          setTimeout(() => {
            set(i + 1);
            wait(false);
          }, 450);
        }}
      >
        <small>Simulation only · No crawling, uploads or publishing</small>
        <progress max={8} value={i} />
        <h3>
          {busy ? "Simulating…" : stages[i] || "Preview published locally"}
        </h3>
        {
          [
            <label key="url">
              Example URL
              <input
                required
                type="url"
                pattern="https?://.+"
                value={url}
                onChange={(e) => site(e.target.value)}
              />
            </label>,
            <div key="pages">
              {url}
              {["Listings", "Contact", "Pricing"].map((p) => (
                <label key={p}>
                  <input
                    type="checkbox"
                    checked={pages.includes(p)}
                    onChange={(e) =>
                      check(
                        e.target.checked
                          ? [...pages, p]
                          : pages.filter((v) => v !== p),
                      )
                    }
                  />{" "}
                  {p}
                </label>
              ))}
            </div>,
            <label key="pdf">
              <input
                type="checkbox"
                checked={pdf}
                onChange={(e) => add(e.target.checked)}
              />{" "}
              Add sample brochure.pdf
            </label>,
            <div key="qa">
              <label>
                Question
                <input
                  required
                  pattern=".*\S.*"
                  value={q}
                  onChange={(e) => question(e.target.value)}
                />
              </label>
              <label>
                Answer
                <input
                  required
                  pattern=".*\S.*"
                  value={a}
                  onChange={(e) => answer(e.target.value)}
                />
              </label>
            </div>,
            <label key="tone">
              Tone
              <select value={tone} onChange={(e) => change(e.target.value)}>
                <option>Friendly</option>
                <option>Formal</option>
              </select>
            </label>,
            <label key="color">
              Chat colour
              <input
                type="color"
                value={color}
                onChange={(e) => paint(e.target.value)}
              />
            </label>,
            <p key="test">Try the suggested questions in the preview.</p>,
            <p key="pub">
              {pages.join(", ")} · {pdf ? 1 : 0} PDF · {tone}
            </p>,
          ][i]
        }
        <div className="row">
          {i > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => set(i === 8 ? 0 : i - 1)}
            >
              {i === 8 ? "Edit setup" : "Back"}
            </button>
          )}
          {i < 8 && (
            <button disabled={busy || !pages.length} className="primary">
              {i === 7 ? "Simulate publish" : "Continue"}
            </button>
          )}
        </div>
      </form>
      <div className="sample" style={{ borderTop: "6px solid " + color }}>
        <b>Chat preview</b>
        <div className="bubble">
          {tone === "Friendly"
            ? "Hi there! How can I help?"
            : "Welcome. How may I assist you?"}
        </div>
        {[q, "What can I browse?", ...(pdf ? ["Show brochure"] : [])].map(
          (v, j) => (
            <button
              className="outline"
              key={j}
              onClick={() =>
                reply(
                  [
                    a,
                    pages.join(", "),
                    "Sample brochure · Two and three bedroom homes",
                  ][j],
                )
              }
            >
              {v}
            </button>
          ),
        )}
        {chat && <div className="bubble">{chat}</div>}
      </div>
    </div>
  );
}
