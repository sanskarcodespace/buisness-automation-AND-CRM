import { vendors } from "./ai-model";
import { z } from "zod";
import { configuration, fresh, type Line } from "./bot-model";
export const roles = [
  "Sales",
  "Customer Support",
  "Lead Qualification",
  "Appointment Booking",
  "Follow-up",
  "Custom AI",
] as const;
export const industries = {
  "Real estate": "Match property requirements and arrange site visits",
  "Healthcare administration":
    "Coordinate clinic appointments. Escalate clinical questions",
  Restaurants: "Explain the menu and collect reservation requests",
  Education: "Answer admission enquiries and organise campus visits",
  "Fitness centres": "Discuss memberships and schedule trial sessions",
  Salons: "Explain services and collect booking requests",
  "E-commerce": "Explain product options and escalate order issues",
  "Digital agencies": "Qualify project briefs and plan discovery meetings",
};
export const operations = [
  "Capture",
  "Qualify",
  "Update",
  "Assign",
  "Appointment",
  "Follow-up",
  "Workflow",
  "Summary",
] as const;
export type Operation = (typeof operations)[number];
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const options = z
  .object({
    provider: z.enum(["Local", "Default", ...vendors]).optional(),
    role: z.enum(roles),
    industry: z.enum(Object.keys(industries) as [string, ...string[]]),
    description: z.string().max(300),
    objective: z.string().max(500),
    tone: z.enum(["Professional", "Warm", "Direct"]),
    length: z.enum(["Brief", "Standard", "Detailed"]),
    hours: z.boolean(),
    start: time,
    end: time,
    days: z.array(z.number().int().min(0).max(6)).max(7),
    actions: z.array(z.enum(operations)).max(8),
    workflow: z.union([z.literal(""), z.uuid()]),
    unknown: z.boolean(),
    blocked: z.string().max(500),
    handoff: z.string().max(500),
  })
  .refine(
    (a) => !a.hours || (a.days.length && a.start !== a.end),
    "Choose working days and distinct hours.",
  );
export const definition = configuration.and(z.object({ agent: options }));
export type Agent = z.infer<typeof definition>;
export type Entry = {
  id: string;
  draft: Agent;
  published: Agent | null;
  version: number;
  paused: boolean;
};
export type Turn = {
  mode?: string;
  question: string;
  answer: string;
  intent: string;
  cite?: string;
  proposal?: Operation;
  waiting: boolean;
  channel: string;
};
export function template(
  role: (typeof roles)[number],
  industry: keyof typeof industries,
): Agent {
  const action: Operation[] = ["Capture", "Assign", "Summary"];
  if (role === "Sales" || role === "Lead Qualification")
    action.push("Qualify", "Update");
  if (role === "Appointment Booking") action.push("Appointment");
  if (role === "Follow-up") action.push("Follow-up");
  return {
    ...fresh,
    name: role + " Agent",
    greeting: "Welcome! How can our " + industry.toLowerCase() + " team help?",
    agent: {
      provider: "Default",
      role,
      industry,
      description: industry + " · " + role,
      objective: industries[industry],
      tone: "Professional",
      length: "Standard",
      hours: false,
      start: "09:00",
      end: "18:00",
      days: [1, 2, 3, 4, 5],
      actions: action,
      workflow: "",
      unknown: true,
      blocked: "",
      handoff:
        "complaint, refund, शिकायत" +
        (industry === "Healthcare administration"
          ? ", diagnosis, medication, symptoms"
          : ""),
    },
  };
}
export function summary(lines: Line[]) {
  const asks = lines.filter((m) => m.role === "Visitor");
  return asks.length
    ? asks.length +
        " customer request" +
        (asks.length === 1 ? "" : "s") +
        " · " +
        asks
          .slice(-3)
          .map((m) => m.body.slice(0, 150))
          .join(" → ")
    : "No customer requests";
}
