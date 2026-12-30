import { mapping, routes } from "./n8n-model";
import { z } from "zod";
export const triggers = [
  "New lead",
  "Incoming message",
  "Stage changed",
  "Score changed",
  "Follow-up due",
  "Scheduled",
  "Campaign completed",
  "Webhook",
] as const;
export const actions = [
  "Condition",
  "Assign lead",
  "Create task",
  "Notify",
  "Delay",
  "Create contact",
  "Update contact",
  "HTTP GET",
  "n8n",
  "Simulate message",
] as const;
export const fields = [
  "score",
  "message",
  "stage",
  "source",
  "name",
  "location",
  "inactive days",
] as const;
const key = z.string().regex(/^[a-z0-9-]{1,40}$/);
export const node = z.object({
  id: key,
  route: z.enum(routes).optional(),
  map: mapping.optional(),
  type: z.enum(["Trigger", ...actions]),
  x: z.number().min(0).max(6000),
  y: z.number().min(0).max(6000),
  next: key.optional(),
  no: key.optional(),
  value: z.string().max(500).default(""),
  member: z.uuid().optional(),
  field: z.enum(fields).default("score"),
  op: z.enum(["contains", "equals", "≥", "≤"]).default("≥"),
  email: z.union([z.email(), z.literal("")]).default(""),
});
export const graph = z.object({
  trigger: z.enum(triggers),
  at: z.iso.datetime().optional(),
  nodes: z.array(node).min(1).max(30),
});
export type Step = z.infer<typeof node>;
export type Graph = z.infer<typeof graph>;
export type Flow = {
  id: string;
  name: string;
  state: "Active" | "Paused" | "Draft";
  graph: Graph;
  version: number;
  connected: boolean;
};
export type Run = {
  id: string;
  flow: string;
  state: string;
  logs: string[];
  created: string;
  due: string;
};
export const templates: Record<string, [Graph["trigger"], ...Partial<Step>[]]> =
  {
    "Blank workflow": ["New lead"],
    "Real estate lead qualification": [
      "New lead",
      { type: "Condition", value: "75", no: "n3" },
      { type: "Assign lead" },
      { type: "Create task", value: "Arrange a property visit for {name}" },
      { type: "Notify", value: "Review budget for {name}" },
    ],
    "Appointment reminders": [
      "Follow-up due",
      { type: "Notify", value: "Appointment due · {name}" },
      {
        type: "Simulate message",
        value: "Hi {name}, your appointment is due.",
      },
    ],
    "Lead follow-up": [
      "New lead",
      { type: "Delay", value: "60" },
      { type: "Create task", value: "Follow up with {name}" },
    ],
    "Customer support escalation": [
      "Incoming message",
      {
        type: "Condition",
        field: "message",
        op: "contains",
        value: "help",
        no: "n2",
      },
      { type: "Notify", value: "Support requested · {message}" },
      { type: "Simulate message", value: "Thank you for your message." },
    ],
    "Inactive lead re-engagement": [
      "Scheduled",
      { type: "Condition", field: "inactive days", value: "30", no: "n2" },
      { type: "Create task", value: "Reconnect with {name}" },
      { type: "Notify", value: "Review recent contact · {name}" },
    ],
  };
export function make(name: string): Graph {
  const [trigger, ...steps] = templates[name];
  const branch = steps[0]?.no;
  return {
    trigger,
    at: new Date(Date.now() + 86400000).toISOString(),
    nodes: [
      node.parse({
        id: "start",
        type: "Trigger",
        x: 50,
        y: 115,
        next: steps.length ? "n0" : undefined,
      }),
      ...steps.map((s, i) =>
        node.parse({
          ...s,
          id: "n" + i,
          x: branch === "n" + i ? 530 : 290 + 240 * i,
          y: branch === "n" + i ? 235 : 115,
          next:
            i + 1 < steps.length && branch !== "n" + (i + 1)
              ? "n" + (i + 1)
              : undefined,
        }),
      ),
    ],
  };
}
export function check(g: Graph) {
  const seen = new Set<string>();
  function visit(id: string) {
    const n = g.nodes.find((s) => s.id === id);
    if (!n || seen.has(id) || (id === "start") !== (n.type === "Trigger"))
      throw Error(
        "Use a single trigger and connect each step once, without loops.",
      );
    if (g.trigger === "Campaign completed" &&
      !["Trigger","Condition","Notify","Delay","Simulate message"].includes(n.type))
      throw Error("Campaign simulations allow only conditions, delays, notifications and simulated messages.");
    seen.add(id);
    if (n.type === "Condition" && (!n.next || !n.no))
      throw Error("Connect both Yes and No branches.");
    if (n.type === "Trigger" && !n.next)
      throw Error("Add a step to the trigger.");
    if (n.type === "Delay" && !/^[1-9]\d{0,4}$/.test(n.value))
      throw Error("Enter a delay of 1–99999 minutes.");
    if (n.type === "n8n") {
      const keys = Object.values(n.map ?? {});
      if (!n.route || !keys.length || new Set(keys).size !== keys.length)
        throw Error("Choose an n8n destination and unique field names.");
    }
    if (!["Trigger", "Assign lead", "n8n"].includes(n.type) && !n.value.trim())
      throw Error("Enter a value for " + n.type + ".");
    if (n.next) visit(n.next);
    if (n.type === "Condition" && n.no) visit(n.no);
  }
  visit("start");
  if (seen.size !== g.nodes.length)
    throw Error("Connect or remove unused nodes.");
  if (g.trigger === "Scheduled" && !g.at)
    throw Error("Select a date and time.");
}
