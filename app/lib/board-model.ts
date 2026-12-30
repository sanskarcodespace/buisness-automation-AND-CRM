import { z } from "zod";
export const widgets = [
  "Metrics",
  "Setup",
  "Tasks",
  "Activity",
  "Inbox",
  "Pipeline",
  "Insights",
] as const;
export const types = ["Assignments", "Completions", "Deadlines"] as const;
export const layout = z
  .object({
    order: z
      .array(z.enum(widgets))
      .length(widgets.length)
      .refine((a) => new Set(a).size === widgets.length),
    hidden: z.array(z.enum(widgets)).max(widgets.length),
    mini: z.boolean(),
    dark: z.boolean(),
    compact: z.boolean(),
  })
  .strict();
export const standard: z.infer<typeof layout> = {
  order: [...widgets],
  hidden: [],
  mini: false,
  dark: false,
  compact: false,
};
export const task = z
  .object({
    title: z.string().trim().min(1).max(140),
    description: z.string().trim().max(3000),
    due: z.iso.date().or(z.literal("")),
    priority: z.enum(["Low", "Normal", "High", "Urgent"]),
    assignee: z.string().uuid(),
    done: z.boolean(),
  })
  .strict();
export type Task = z.infer<typeof task> & {
  contact?: string | null;
  time?: string | null;
  id: string;
  version: number;
};
export const stages = [
  "New leads",
  "Contacted",
  "Qualified",
  "Proposal sent",
  "Negotiation",
  "Won",
  "Lost",
];
export type Conversation = {
  id: string;
  name: string;
  channel: string;
  message: string;
  date: string;
  hour: number;
  read: boolean;
  ai: boolean;
  seconds: number;
  stage: number;
  value: number;
};
export function localDay(zone: string, now = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
export function shift(day: string, n: number) {
  return new Date(Date.parse(day) + 86400000 * n).toISOString().slice(0, 10);
}
export const dayLabel = (
  day: string,
  fmt: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" },
) => new Date(day).toLocaleDateString("en-US", { ...fmt, timeZone: "UTC" });

// Pair only adjacent visible widgets so the visual and keyboard orders agree.
export function widgetRows(prefs: typeof standard) {
  const visible = prefs.order.filter((w) => !prefs.hidden.includes(w));
  const small = new Set(["Tasks", "Setup", "Inbox", "Pipeline"]);
  const paired = new Set<string>();
  for (let i = 0; i + 1 < visible.length; i++) {
    if (small.has(visible[i]) && small.has(visible[i + 1])) {
      paired.add(visible[i]);
      paired.add(visible[++i]);
    }
  }
  return visible.map((name) => ({ name, half: paired.has(name) }));
}
