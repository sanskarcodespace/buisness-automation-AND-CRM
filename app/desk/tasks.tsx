"use client";
import { useState } from "react";
import {
  CheckCircle2,
  Circle,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
} from "lucide-react";
import { dayLabel, shift, type Task } from "../lib/board-model";
import type { Board, Change } from "../lib/board";
export type Actions = {
  b: Board;
  open: (t: Task) => void;
  send: (c: Change) => Promise<boolean>;
  busy: boolean;
  demo: boolean;
};
export function fresh(b: Board, due = b.today): Task {
  return {
    id: "",
    title: "",
    description: "",
    due,
    assignee: b.uid,
    priority: "Normal",
    done: false,
    version: 0,
  };
}
export function editable(b: Board, t: Task) {
  return b.role !== "VIEWER" && (b.role !== "AGENT" || t.assignee === b.uid);
}
function payload(t: Task): Change {
  const { id, version, title, description, assignee, due, done, priority } = t;
  const task = { title, description, assignee, due, done, priority };
  return id ? { kind: "update", task, id, version } : { kind: "create", task };
}
export function TaskForm({
  b,
  initial,
  busy,
  send,
  close,
}: Actions & { initial: Task; close: () => void }) {
  const [t, set] = useState(initial),
    [confirm, ask] = useState(false);
  const edit = editable(b, t);
  return (
    <form
      className="dform"
      onSubmit={async (e) => {
        e.preventDefault();
        if (edit && !busy && (await send(payload(t)))) close();
      }}
    >
      {t.time && (
        <small>
          Scheduled follow-up · {t.time} · Edit reminder in Contacts
        </small>
      )}
      <fieldset disabled={busy || !edit}>
        <label>
          Task title
          <input
            autoFocus
            required
            maxLength={140}
            value={t.title}
            placeholder="What needs doing?"
            onChange={(e) => set({ ...t, title: e.target.value })}
          />
        </label>
        <label>
          Description
          <textarea
            rows={4}
            maxLength={3000}
            value={t.description}
            onChange={(e) => set({ ...t, description: e.target.value })}
          />
        </label>
        <label>
          Due date · {b.profile.zone}
          <input
            type="date"
            value={t.due}
            onChange={(e) => set({ ...t, due: e.target.value })}
          />
        </label>
        <label>
          Priority
          <select
            value={t.priority}
            onChange={(e) =>
              set({ ...t, priority: e.target.value as Task["priority"] })
            }
          >
            {["Low", "Normal", "High", "Urgent"].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label>
          Assigned to
          <select
            value={t.assignee}
            disabled={b.role === "AGENT"}
            onChange={(e) => set({ ...t, assignee: e.target.value })}
          >
            {b.members.map((m) => (
              <option value={m.uid} key={m.uid}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label className="df">
          <input
            type="checkbox"
            checked={t.done}
            onChange={(e) => set({ ...t, done: e.target.checked })}
          />{" "}
          Completed
        </label>
        {edit && (
          <button className="dbtn dsolid" disabled={!t.title.trim()}>
            {busy ? "Saving…" : t.id ? "Save changes" : "Create task"}
          </button>
        )}
      </fieldset>
      {edit && t.id && !t.time && b.role !== "AGENT" && (
        <div className="df">
          <button
            type="button"
            disabled={busy}
            className="dbtn dred"
            onClick={async () => {
              if (!confirm) ask(true);
              else if (
                await send({ kind: "delete", id: t.id, version: t.version })
              )
                close();
            }}
          >
            <Trash2 size={15} />
            {confirm ? "Confirm deletion" : "Delete task"}
          </button>
          {confirm && (
            <button type="button" onClick={() => ask(false)}>
              Cancel
            </button>
          )}
        </div>
      )}
    </form>
  );
}
export function Tasks({
  b,
  busy,
  open,
  send,
  short = false,
}: { short?: boolean } & Actions) {
  const [q, search] = useState(""),
    [filter, pick] = useState(short ? "Open" : "All"),
    [priority, rank] = useState("Any priority");
  const list = b.tasks.filter(
    (t) =>
      (priority === "Any priority" || priority === t.priority) &&
      [
        t.title,
        t.description,
        b.members.find((m) => m.uid === t.assignee)?.name,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()) &&
      (filter === "All" ||
        (filter === "Mine" && t.assignee === b.uid) ||
        (filter === "Completed" && t.done) ||
        (!t.done &&
          (filter === "Open" ||
            (filter === "Overdue" && t.due && t.due < b.today) ||
            (filter === "Upcoming" && t.due >= b.today) ||
            (filter === "Today" && t.due === b.today)))),
  );
  return (
    <div className="dp">
      <div className="df">
        <h3>
          {short ? "Open tasks" : "Tasks"} · {list.length}
        </h3>
        <div className="dsp" />
        {b.role !== "VIEWER" && (
          <button className="dbtn" onClick={() => open(fresh(b))}>
            <Plus size={16} />
            New task
          </button>
        )}
      </div>
      {!short && (
        <div className="df dtools">
          <input
            aria-label="Search tasks"
            placeholder="Search tasks or members"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          <select
            aria-label="Task status"
            value={filter}
            onChange={(e) => pick(e.target.value)}
          >
            {[
              "All",
              "Mine",
              "Open",
              "Overdue",
              "Today",
              "Upcoming",
              "Completed",
            ].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <select
            aria-label="Priority"
            value={priority}
            onChange={(e) => rank(e.target.value)}
          >
            {["Any priority", "Urgent", "High", "Normal", "Low"].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </div>
      )}
      {list.slice(0, short ? 5 : undefined).map((t) => (
        <div className="dline" key={t.id}>
          <button
            title={t.done ? "Reopen" : "Complete"}
            disabled={!editable(b, t) || busy}
            aria-label={(t.done ? "Reopen " : "Complete ") + t.title}
            onClick={() => send(payload({ ...t, done: !t.done }))}
          >
            {t.done ? <CheckCircle2 size={19} /> : <Circle size={19} />}
          </button>
          <button className="dgrow" onClick={() => open(t)}>
            <span>
              {t.done ? <s>{t.title}</s> : t.title}
              <small>
                {b.members.find((m) => m.uid === t.assignee)?.name} ·{" "}
                {t.priority}
              </small>
            </span>
            <small
              className={!t.done && t.due && t.due < b.today ? "dred" : ""}
            >
              {!t.done && t.due && t.due < b.today ? "Overdue · " : ""}
              {t.due ? dayLabel(t.due) : "No date"}
            </small>
          </button>
        </div>
      ))}
      {!list.length && (
        <div className="dz">
          {b.tasks.length
            ? "No matching tasks"
            : "No tasks yet. Scheduled work will appear here."}
        </div>
      )}
    </div>
  );
}
export function CalendarView({ b, open }: Actions) {
  const [date, jump] = useState(b.today),
    [month, toggle] = useState(true);
  const first = month ? date.slice(0, 8) + "01" : date;
  const start = shift(first, -((new Date(first).getUTCDay() + 6) % 7));
  function move(n: number) {
    const d = new Date(first);
    d.setUTCMonth(d.getUTCMonth() + n);
    jump(month ? d.toISOString().slice(0, 10) : shift(date, n * 7));
  }
  return (
    <div className="dp">
      <div className="df">
        <h3>{dayLabel(first, { month: "long", year: "numeric" })}</h3>
        <small>{b.profile.zone}</small>
        <div className="dsp" />
        <button className="dbtn" onClick={() => jump(b.today)}>
          Today
        </button>
        <button className="dbtn" aria-label="Previous" onClick={() => move(-1)}>
          <ChevronLeft size={16} />
        </button>
        <button className="dbtn" aria-label="Next" onClick={() => move(1)}>
          <ChevronRight size={16} />
        </button>
        <select
          aria-label="Calendar view"
          value={month ? "Month" : "Week"}
          onChange={(e) => toggle(e.target.value === "Month")}
        >
          <option>Month</option>
          <option>Week</option>
        </select>
      </div>
      <div className="dcal">
        {Array.from({ length: month ? 42 : 7 }, (_, i) => {
          const day = shift(start, i),
            items = b.tasks.filter((t) => t.due === day);
          return (
            <div
              key={day}
              className={
                day === b.today
                  ? "dtoday"
                  : month && day.slice(0, 7) !== first.slice(0, 7)
                    ? "dfade"
                    : ""
              }
            >
              <button
                disabled={b.role === "VIEWER"}
                title={"New task · " + day}
                onClick={() => open(fresh(b, day))}
              >
                {dayLabel(day, {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                })}
                {b.role !== "VIEWER" && <Plus size={12} />}
              </button>
              {items.map((t) => (
                <button key={t.id} className="devent" onClick={() => open(t)}>
                  {t.done ? "✓ " : ""}
                  {t.time ? t.time + " · " : ""}
                  {t.title}
                </button>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
