import { useRef, useState } from "react";
import {
  Zap,
  GitBranch,
  Hourglass,
  Plus,
  Minus,
  LocateFixed,
  ArrowRight,
  MousePointer2,
} from "lucide-react";
import { actions, node, type Graph, type Step } from "../lib/flow-model";

type Port = { id: string; port: "next" | "no" };
type Point = { x: number; y: number };
const path = (a: Point, b: Point) =>
  `M${a.x} ${a.y} C${a.x + 70} ${a.y} ${b.x - 70} ${b.y} ${b.x} ${b.y}`;
function output(n: Step, p: string) {
  return {
    x: n.x + 192,
    y: n.y + (n.type === "Condition" ? (p === "next" ? 24 : 62) : 43),
  };
}
export default function Canvas({
  g,
  selected,
  select,
  edit,
  locked,
}: {
  g: Graph;
  selected: string;
  select: (id: string) => void;
  edit: (g: Graph) => void;
  locked: boolean;
}) {
  const [zoom, scale] = useState(1),
    [pan, move] = useState({ x: 0, y: 0 }),
    [wire, link] = useState<Port>(),
    [end, aim] = useState<Point>(),
    [ghost, drag] = useState<Step>();
  const area = useRef<HTMLDivElement>(null);
  const gesture = useRef<{
    x: number;
    y: number;
    n?: Step;
    origin: Point;
    line?: Port;
  } | null>(null);
  const coords = (e: { clientX: number; clientY: number }) => {
    const r = area.current!.getBoundingClientRect();
    return {
      x: Math.min(6000, Math.max(0, (e.clientX - r.left - pan.x) / zoom)),
      y: Math.min(6000, Math.max(0, (e.clientY - r.top - pan.y) / zoom)),
    };
  };
  const nodes = g.nodes.map((n) => (ghost?.id === n.id ? ghost : n));
  function connect(w: Port, target: string) {
    if (locked || w.id === target || target === "start") return;
    edit({
      ...g,
      nodes: g.nodes.map((n) =>
        n.id === w.id ? { ...n, [w.port]: target } : n,
      ),
    });
    link(undefined);
    select(target);
  }
  function add(type: Step["type"], pos?: Point) {
    if (locked || nodes.length >= 30) return;
    const from = nodes.find((n) => n.id === (wire?.id || selected)) || nodes[0];
    const port =
      wire?.port || (from.type === "Condition" && from.next ? "no" : "next");
    const p = pos || {
      x: Math.min(6000, from.x + 245),
      y: Math.min(6000, from.y + (port === "no" || from[port] ? 130 : 0)),
    };
    const fresh = node.parse({
      id: crypto.randomUUID(),
      type,
      ...p,
      value: type === "Delay" ? "10" : type === "Condition" ? "75" : "",
    });
    edit({
      ...g,
      nodes: [
        ...nodes.map((n) =>
          n === from && !n[port] ? { ...n, [port]: fresh.id } : n,
        ),
        fresh,
      ],
    });
    link(undefined);
    select(fresh.id);
    if (!pos)
      move({
        x: Math.min(0, (area.current?.clientWidth || 320) - (p.x + 220) * zoom),
        y: Math.min(0, 220 - p.y * zoom),
      });
  }
  function fit() {
    const z = Math.min(
      1,
      ((area.current?.clientWidth || 340) - 40) /
        Math.max(...nodes.map((n) => n.x + 192)),
      ((area.current?.clientHeight || 400) - 70) /
        Math.max(...nodes.map((n) => n.y + 86)),
    );
    scale(z);
    move({ x: 15, y: 10 });
  }
  return (
    <div className="wf-stage">
      <div className="wf-palette">
        {actions.map((t) => (
          <button
            disabled={locked || nodes.length >= 30}
            key={t}
            draggable={!locked}
            onDragStart={(e) => e.dataTransfer.setData("application/relay", t)}
            onClick={() => add(t)}
          >
            <Plus size={13} />
            {t}
          </button>
        ))}
      </div>
      <div
        className="wf-map"
        ref={area}
        style={{
          backgroundPosition: pan.x + "px " + pan.y + "px",
          backgroundSize: 22 * zoom + "px " + 22 * zoom + "px",
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const t = actions.find(
            (v) => v === e.dataTransfer.getData("application/relay"),
          );
          if (t) add(t, coords(e));
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const el = e.target as HTMLElement;
          if (el.closest(".wf-tools")) return;
          const n = nodes.find(
            (v) =>
              v.id === el.closest<HTMLElement>("[data-step]")?.dataset.step,
          );
          const port = el.closest<HTMLElement>("[data-port]")?.dataset
            .port as Port["port"];
          if (n && locked) {
            select(n.id);
            return;
          }
          if (n && wire && !port && n.id !== wire.id) {
            connect(wire, n.id);
            return;
          }
          const line = n && port ? { id: n.id, port } : undefined;
          if (n) select(n.id);
          link(line);
          gesture.current = {
            x: e.clientX,
            y: e.clientY,
            n,
            origin: n || pan,
            line,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const m = gesture.current;
          if (!m) return;
          if (m.line) {
            aim(coords(e));
            return;
          }
          const d = m.n ? zoom : 1;
          const x = m.origin.x + (e.clientX - m.x) / d,
            y = m.origin.y + (e.clientY - m.y) / d;
          if (m.n)
            drag({
              ...m.n,
              x: Math.min(6000, Math.max(0, x)),
              y: Math.min(6000, Math.max(0, y)),
            });
          else move({ x, y });
        }}
        onPointerCancel={() => {
          gesture.current = null;
          drag(undefined);
          aim(undefined);
          link(undefined);
        }}
        onPointerUp={(e) => {
          const m = gesture.current;
          if (m?.line) {
            const target = document
              .elementFromPoint(e.clientX, e.clientY)
              ?.closest<HTMLElement>("[data-step]")?.dataset.step;
            if (target) connect(m.line, target);
          } else if (ghost) edit({ ...g, nodes });
          gesture.current = null;
          drag(undefined);
          aim(undefined);
        }}
      >
        <div
          className="wf-world"
          style={{
            transform: `translate(${pan.x}px,${pan.y}px) scale(${zoom})`,
          }}
        >
          <svg
            width="1"
            height="1"
            style={{
              overflow: "visible",
              position: "absolute",
              pointerEvents: "none",
            }}
            aria-hidden="true"
          >
            {nodes.map((n) =>
              (["next", "no"] as const).map((k) => {
                const t = nodes.find((v) => v.id === n[k]);
                const b =
                  wire?.id === n.id && wire.port === k && end
                    ? end
                    : t
                      ? { x: t.x, y: t.y + 43 }
                      : null;
                return (
                  b && (
                    <path
                      key={n.id + k}
                      d={path(output(n, k), b)}
                      fill="none"
                      stroke={k === "no" ? "#cc8a46" : "#109979"}
                      strokeWidth="2"
                      strokeDasharray={k === "no" ? "5 4" : undefined}
                    />
                  )
                );
              }),
            )}
          </svg>
          {nodes.map((n, i) => {
            const Icon =
              n.type === "Trigger"
                ? Zap
                : n.type === "Condition"
                  ? GitBranch
                  : n.type === "Delay"
                    ? Hourglass
                    : ArrowRight;
            return (
              <div
                key={n.id}
                data-step={n.id}
                className={"wf-node " + (selected === n.id ? "chosen" : "")}
                style={{ left: n.x, top: n.y }}
              >
                <button
                  onClick={() => (wire ? connect(wire, n.id) : select(n.id))}
                >
                  <small>
                    <Icon size={14} /> {i + 1} · {n.type}
                  </small>
                  <strong>
                    {n.type === "Trigger"
                      ? g.trigger
                      : n.type === "Condition"
                        ? n.field + " " + n.op + " " + n.value
                        : n.value || n.type}
                  </strong>
                </button>
                {(n.type === "Condition"
                  ? (["next", "no"] as const)
                  : (["next"] as const)
                ).map((k) => (
                  <button
                    key={k}
                    data-port={k}
                    disabled={locked}
                    aria-label={"Connect " + n.type + " " + k}
                    onClick={() => link({ id: n.id, port: k })}
                    style={{ top: output(n, k).y - n.y - 13 }}
                  >
                    {n.type === "Condition" ? (k === "no" ? "N" : "Y") : "›"}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
        <div className="wf-tools">
          <button
            aria-label="Zoom out"
            onClick={() => scale(Math.max(0.15, zoom - 0.1))}
          >
            <Minus size={15} />
          </button>
          {Math.round(zoom * 100)}%
          <button
            aria-label="Zoom in"
            onClick={() => scale(Math.min(2, zoom + 0.1))}
          >
            <Plus size={15} />
          </button>
          <button onClick={fit}>
            <LocateFixed size={15} />
            Fit
          </button>
        </div>
      </div>
      <small className="wf-hint">
        <MousePointer2 size={14} />
        {wire
          ? "Select a destination or add a step. Tap the grid to cancel."
          : "Drag to pan or move steps. Drag an output to connect, or use the inspector."}
      </small>
    </div>
  );
}
