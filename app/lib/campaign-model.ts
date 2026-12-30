import { z } from "zod";
export const channels = [
  "WhatsApp",
  "Instagram",
  "Messenger",
  "Email",
  "SMS",
] as const;
export const types = ["Text", "Image", "Document", "Button", "Link"] as const;
export const fields = [
  "tags",
  "location",
  "score",
  "stage",
  "engagement",
  "last",
  "custom",
  "name",
] as const;
const block = z.object({
  type: z.enum(types),
  text: z.string().max(3000),
  url: z.string().max(1024),
});
const integer = (min: number, max: number) =>
  z.number().int().min(min).max(max);
export const schema = z.object({
  name: z.string().trim().min(1).max(100),
  objective: z.string().max(150),
  channel: z.enum(channels),
  rules: z
    .array(
      z.object({
        field: z.enum(fields),
        key: z.string().max(60),
        op: z.enum(["contains", "equals", "≥", "≤"]),
        value: z.string().max(150),
      }),
    )
    .max(20),
  any: z.boolean(),
  qa: z.boolean(),
  fast: z.boolean(),
  fail: z.boolean(),
  language: z.enum(["English", "Hindi", "Hinglish"]),
  blocks: z.array(block).max(20),
  variant: z.string().max(3000),
  start: z.string().max(32),
  repeat: integer(1, 52),
  interval: integer(1, 365),
  limit: integer(1, 100),
  quiet: integer(0, 23),
  until: integer(0, 23),
  follow: z
    .array(
      z.object({
        text: z.string().min(1).max(2000),
        after: integer(1, 43200),
        when: z.enum(["Always", "Unread", "Read", "Clicked", "Not clicked"]),
      }),
    )
    .max(10),
});
export type Config = z.infer<typeof schema>;
export const fresh: Config = {
  name: "",
  objective: "Re-engagement",
  channel: "Email",
  rules: [],
  any: false,
  qa: false,
  fast: false,
  fail: false,
  language: "English",
  blocks: [{ type: "Text", text: "", url: "" }],
  variant: "",
  start: "",
  repeat: 1,
  interval: 7,
  limit: 5,
  quiet: 0,
  until: 0,
  follow: [],
};
export type Person = {
  id: string;
  name: string;
  location: string;
  stage: string;
  score: number;
  tags: string[];
  custom: Record<string, string>;
  last: string;
  engagement: number;
  consent: string;
  preference: string;
  email: string;
  phone: string;
  whatsapp: string;
  blocked: boolean;
  inbound: number;
};
export type Receipt = {
  recipient: string;
  cycle: number;
  step: number;
  created: string;
  result: {
    arm: string;
    failed: boolean;
    read: boolean;
    clicked: boolean;
    replied: boolean;
    revenue: number;
    body: string;
    stage: string;
    channel: string;
  };
};
export type Campaign = {
  id: string;
  state: string;
  version: number;
  due: string | null;
  config: Config;
  step: number;
  cycle: number;
  issue: string;
};
export type Snapshot = {
  revision: string;
  proofs: {
    id: string;
    name: string;
    campaign: string;
    state: string | null;
    logs: string[] | null;
  }[];
  items: Campaign[];
  people: Person[];
  samples: Person[];
  assets: { kind: string; name: string; data: Config }[];
  receipts: (Receipt & { campaign: string })[];
};
export function render(text: string, p: Person) {
  return text.replace(
    /\{\{(name|location|stage|score)\}\}/g,
    (_, k: keyof Person) => String(p[k] || ""),
  );
}
export function address(p: Person, c: Config) {
  return (
    c.channel === "Email"
      ? p.email
      : c.channel === "SMS"
        ? p.phone
        : c.channel === "WhatsApp"
          ? p.whatsapp || p.phone
          : p.custom[c.channel] || ""
  )
    .trim()
    .toLowerCase()
    .replace(
      c.channel === "SMS" || c.channel === "WhatsApp" ? /\D/g : /^@/,
      "",
    );
}
export function segment(people: Person[], c: Config) {
  const excluded = new Set(
    people
      .filter(
        (p) =>
          p.blocked ||
          p.consent !== "Granted" ||
          !["No preference", c.channel].includes(p.preference),
      )
      .map((p) => address(p, c)),
  );
  return people.filter((p) => {
    const a = address(p, c);
    if (!a || excluded.has(a)) return false;
    const checks = c.rules.map((r) => {
      const x = String(
          r.field === "custom" ? (p.custom[r.key] ?? "") : p[r.field],
        ).toLowerCase(),
        v = r.value.trim().toLowerCase();
      if (!v || !x) return false;
      if (r.op === "contains") return x.includes(v);
      if (r.op === "equals")
        return r.field === "tags"
          ? p.tags.some((t) => t.toLowerCase() === v)
          : x === v;
      if (r.field === "last") return r.op === "≥" ? x >= v : x <= v;
      return r.op === "≥" ? Number(x) >= Number(v) : Number(x) <= Number(v);
    });
    if (
      checks.length &&
      !(c.any ? checks.some(Boolean) : checks.every(Boolean))
    )
      return false;
    excluded.add(a);
    return true;
  });
}
export function message(c: Config) {
  return c.blocks
    .map((b) =>
      [b.text, b.type === "Text" ? "" : b.url].filter(Boolean).join(" "),
    )
    .join("\n");
}
export const mapping = {
  event: "campaign.completed",
  simulated: true,
  fields: ["campaignId", "channel", "cycle", "sent", "failed"],
};
