import { useState, type ReactNode } from "react";
import { Plus, GitBranch } from "lucide-react";
import type { Config } from "../lib/bot-model";

type Step = Config["flow"][number];
export default function Flow({
  config: c,
  change,
}: {
  config: Config;
  change: (flow: Step[]) => void;
}) {
  const [key, select] = useState("");
  const steps = c.flow,
    n = steps.find((v) => v.id === key);
  function add(parent: string) {
    const id = crypto.randomUUID();
    change([
      ...steps,
      {
        parent,
        id,
        label: "Option " + (steps.length + 1),
        action: "Message",
        body: "",
      },
    ]);
    select(id);
  }
  function edit(values: Partial<Step>) {
    change(steps.map((v) => (v.id === key ? { ...v, ...values } : v)));
  }
  function tree(parent: string): ReactNode {
    return (
      <div className="st-tree">
        {steps
          .filter((v) => v.parent === parent)
          .map((v) => (
            <div key={v.id}>
              <button onClick={() => select(v.id)} aria-pressed={v.id === key}>
                <GitBranch size={14} />
                <strong>{v.label || "Untitled"}</strong>
                <small>{v.action}</small>
              </button>
              {v.action === "Message" && tree(v.id)}
            </div>
          ))}
        <button disabled={steps.length >= 40} onClick={() => add(parent)}>
          <Plus size={14} />
          Add option
        </button>
      </div>
    );
  }
  const children = steps.some((v) => v.parent === key);
  return (
    <>
      <h2>Conversation flow</h2>
      <p>
        Each option starts a branch. Select a step to change its label and
        action. Typed questions search the attached knowledge.
      </p>
      <div className="st-map">
        <strong>Start · {c.greeting}</strong>
        {tree("")}
      </div>
      {n && (
        <div className="st-stack">
          <label>
            Button label
            <input
              value={n.label}
              maxLength={60}
              onChange={(e) => edit({ label: e.target.value })}
            />
          </label>
          <label>
            Action
            <select
              disabled={children}
              value={n.action}
              onChange={(e) =>
                edit({ action: e.target.value as Step["action"], body: "" })
              }
            >
              {["Message", "Knowledge", "Capture", "Handoff"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          {children && (
            <small>Remove child options before changing the action.</small>
          )}
          {["Message", "Knowledge"].includes(n.action) && (
            <label>
              {n.action === "Message"
                ? "Reply"
                : "Search query (defaults to label)"}
              <textarea
                value={n.body}
                maxLength={800}
                onChange={(e) => edit({ body: e.target.value })}
              />
            </label>
          )}
          <button
            onClick={() => {
              if (!confirm("Remove this branch and its child options?")) return;
              const remove = new Set([key]);
              steps.forEach((v) => {
                if (remove.has(v.parent)) remove.add(v.id);
              });
              change(steps.filter((v) => !remove.has(v.id)));
              select("");
            }}
          >
            Remove branch
          </button>
        </div>
      )}
    </>
  );
}
