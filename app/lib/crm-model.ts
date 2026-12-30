import { z } from "zod";
export const factors = [
  "Purchase intent",
  "Budget suitability",
  "Urgency",
  "Engagement",
  "Requirement completeness",
  "Business suitability",
];
export const estate = [
  "Preferred property location",
  "Minimum budget",
  "Maximum budget",
  "Property type",
  "BHK preference",
  "Purchase purpose",
  "Possession timeline",
  "Financing requirement",
  "Site visit date",
  "Site visit status",
  "Preferred projects",
  "Broker or direct customer",
];
export const basic = {
  name: "Full name",
  email: "Email",
  phone: "Phone",
  whatsapp: "WhatsApp",
  company: "Company",
  designation: "Designation",
  location: "Location",
  industry: "Industry",
  source: "Lead source",
};
export const limits = [25, 20, 15, 15, 15, 10];
export const ratings = z.array(z.int().min(0).max(100)).length(6);
export const score = (rates: number[], weights: number[]) =>
  Math.round(weights.reduce((n, w, i) => n + (w * rates[i]) / 100, 0));
export const tier = (v: number) =>
  v >= 75 ? "Hot" : v >= 40 ? "Warm" : "Cold";
export const actionFor = (v: number) =>
  v >= 75
    ? "Prioritise a proposal or site visit"
    : v >= 40
      ? "Confirm budget and timing"
      : "Collect missing requirements";
export const normalize = (s: string) =>
  s
    .replace(/\D/g, "")
    .replace(/^00/, "")
    .replace(/^(?:91|0)(?=[6-9]\d{9}$)/, "");
const short = z.string().trim().max(160);
const phone = short.refine(
  (s) => !s || (/^[+\d().\s-]+$/.test(s) && /^\d{7,15}$/.test(normalize(s))),
  "Check the phone number",
);
export const details = z.object({
  name: short.min(1),
  email: z.email().max(254).or(z.literal("")),
  phone,
  whatsapp: phone,
  company: short,
  designation: short,
  location: short,
  industry: short,
  source: short,
  tags: z.array(short.min(1)).max(40),
  preference: z.enum(["No preference", "Email", "WhatsApp", "Do not contact"]),
  consent: z.enum(["Unknown", "Granted", "Declined"]),
  custom: z
    .record(
      z.string().regex(/^[\p{L}\d][\p{L}\d _-]{0,59}$/u),
      z.string().max(500),
    )
    .refine((v) => Object.keys(v).length <= 50),
});
export type Details = z.infer<typeof details>;
export const blank: Details = {
  name: "",
  email: "",
  phone: "",
  whatsapp: "",
  company: "",
  designation: "",
  industry: "",
  source: "",
  location: "",
  tags: [],
  preference: "No preference",
  consent: "Unknown",
  custom: {},
};
export const statuses = [
  "Open",
  "Nurturing",
  "On hold",
  "Disqualified",
] as const;
export const lead = z.object({
  data: details,
  owner: z.uuid().nullable(),
  stage: short.min(1),
  status: z.enum(statuses),
  factors: ratings,
});
export const sale = z.object({
  name: short.min(1),
  stage: short.min(1),
  amount: z.int().min(0).max(2147483647),
  probability: z.int().min(0).max(100),
  closing: z.iso.date().or(z.literal("")),
  owner: z.uuid(),
  reason: z.string().trim().max(600),
});
export type Deal = z.infer<typeof sale> & {
  id: string;
  version: number;
  contact: string;
  customer: string;
};
export type Person = z.infer<typeof lead> & {
  id: string;
  email: string;
  phone: string;
  archived: boolean;
  version: number;
  score: number;
  amount: number;
  opened: number;
  won: number;
  wins: number;
  losses: number;
  qualified: boolean;
  stageName: string;
  created: string;
  modified: string;
  nextDate: string | null;
};
export type Stage = { id: string; name: string; position: number };
export type Follow = {
  task: string;
  time: string;
  due: string;
  assignee: string;
  description: string;
  reminder: number;
  cancelled: boolean;
  done: boolean;
  version: number;
};
export type Profile = Person & {
  photo: string;
  events: { body: string; actor: string; created: string }[];
  notes: { body: string; created: string }[];
  deals: Deal[];
  follow: Follow[];
  duplicates: Person[];
  history: { score: number; created: string }[];
  communications: { message: string; channel: string; date: string }[];
};
export const columns = {
  name: "Contact",
  company: "Company",
  email: "Email",
  phone: "Phone",
  owner: "Representative",
  status: "Lead status",
  score: "Score",
  stage: "Pipeline stage",
  source: "Lead source",
  tags: "Tags",
  location: "Location",
  amount: "Deal value",
  created: "Created",
  modified: "Last activity",
  nextDate: "Follow-up",
  wins: "Won deals",
  losses: "Lost deals",
};
export type Field = keyof typeof columns;
const field = z.enum(Object.keys(columns) as [Field, ...Field[]]);
export const filters = z.object({
  search: z.string().max(180),
  archived: z.boolean(),
  join: z.enum(["AND", "OR"]),
  rules: z
    .array(
      z.object({
        field,
        op: z.enum(["contains", "is", "≥", "≤"]),
        value: z.string().max(160),
      }),
    )
    .max(12),
  sort: z.array(z.object({ field, desc: z.boolean() })).max(6),
});
export type Filters = z.infer<typeof filters>;
export const initial: Filters = {
  search: "",
  archived: false,
  join: "AND",
  rules: [],
  sort: [{ field: "modified", desc: true }],
};
export type Result = {
  rows: Person[];
  count: number;
  stages: Stage[];
  config: { version: number; weights: number[] };
  views: { name: string; data: Filters }[];
  fields: string[];
  deals: Deal[];
  dealCount: number;
  imports: { accepted: number; rejected: number; created: string }[];
};
export type Snapshot = {
  date: string;
  hour: number;
  owner: string | null;
  source: string;
  stage: string;
  stageName: string;
  qualified: boolean;
  won: number;
  opened: number;
  wins: number;
  amount: number;
  count: number;
};
export function encodeCSV(lines: unknown[][]) {
  return lines
    .map((row) =>
      row
        .map((c) => {
          const s = String(c ?? "");
          return (
            '"' +
            (/^[\s\uFEFF]*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(s) ? "'" : "") +
            s.replaceAll('"', '""') +
            '"'
          );
        })
        .join(","),
    )
    .join("\r\n");
}
export function parseCSV(text: string) {
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false;
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (
      !quoted &&
      (c === "," || c === "\n" || c === "\r" || c === undefined)
    ) {
      row.push(cell.trim());
      cell = "";
      if (c !== ",") {
        if (row.some(Boolean)) rows.push(row);
        row = [];
        if (c === "\r" && text[i + 1] === "\n") i++;
      }
    } else if (c !== undefined) cell += c;
  }
  if (quoted) throw Error("Unclosed CSV quote");
  return rows;
}
