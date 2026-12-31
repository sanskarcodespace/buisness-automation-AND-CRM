import { z } from "zod";
import { localDay, shift } from "./board-model";
export const groups = {
  Sales: [
    "Leads",
    "Qualified",
    "Converted",
    "Conversion %",
    "Pipeline ₹",
    "Forecast ₹",
    "Won",
    "Lost",
    "Revenue ₹",
    "Average deal ₹",
    "Sales cycle days",
  ],
  Inbox: [
    "Conversations",
    "Resolution %",
    "Open workload",
    "Visitors",
    "Automated resolution %",
    "Handoff %",
    "First reply min",
    "Resolution min",
    "Unanswered",
    "Knowledge gaps",
  ],
  Campaigns: [
    "Sent",
    "Delivery %",
    "Read %",
    "Click %",
    "Reply %",
    "Campaign conversion %",
    "Attributed ₹",
    "Cost ₹",
    "ROI %",
  ],
  Automation: [
    "Runs",
    "Success %",
    "Failures",
    "Retries",
    "Duration sec",
    "Saved hours",
    "n8n checks",
    "n8n accepted %",
  ],
};
export const dimensions = [
  "Day",
  "Agent",
  "Team",
  "Source",
  "Stage",
  "Score",
  "Channel",
  "Campaign",
  "Variant",
  "Segment",
  "Trigger",
  "Action",
  "Workflow",
  "Hour",
] as const;
export type Dim = (typeof dimensions)[number];
export type Fact = Partial<Record<Dim, string>> & {
  id: string;
  label: string;
  kind: string;
  at: string;
  visitor?: string;
  values: Record<string, number>;
};
export const filters = ["Channel", "Agent", "Campaign", "Source"] as const;
export const config = z
  .object({
    period: z.enum([
      "Today",
      "Yesterday",
      "7 days",
      "30 days",
      "90 days",
      "Custom",
    ]),
    from: z.string().date(),
    to: z.string().date(),
    dimension: z.enum(dimensions),
    metrics: z
      .array(z.string().refine((m) => Object.values(groups).flat().includes(m)))
      .min(1)
      .max(Object.values(groups).flat().length),
    filter: z.partialRecord(z.enum(filters), z.string().max(300)),
    cost: z.number().min(0).max(1e7),
    minutes: z.number().min(0).max(1440),
    mode: z.enum(["Workspace", "Simulation", "QA samples"]),
    schedule: z.enum(["Off", "Daily", "Weekly"]),
  })
  .refine(
    (c) =>
      c.period !== "Custom" || (c.from <= c.to && shift(c.from, 365) >= c.to),
  );
export type Settings = z.infer<typeof config>;
export function defaults(day: string): Settings {
  return {
    period: "30 days",
    from: shift(day, -29),
    to: day,
    dimension: "Day",
    metrics: ["Leads", "Conversion %", "Pipeline ₹", "Revenue ₹"],
    mode: "Workspace",
    filter: {},
    cost: 0,
    minutes: 5,
    schedule: "Off",
  };
}
export function bounds(c: Settings, day: string) {
  const end =
    c.period === "Custom"
      ? c.to
      : shift(day, c.period === "Yesterday" ? -1 : 0);
  const start =
    c.period === "Custom" ? c.from : shift(end, 1 - (parseInt(c.period) || 1));
  return {
    start,
    end,
    previous: shift(
      start,
      -1 - (Date.parse(end) - Date.parse(start)) / 86400000,
    ),
  };
}
export function dated(rows: Fact[], zone: string) {
  const fmt = new Intl.DateTimeFormat("sv-SE", {
    timeZone: zone,
    dateStyle: "short",
    hour12: false,
    timeStyle: "short",
  });
  return rows.map((r) => {
    const s = fmt.format(new Date(r.at));
    return { ...r, Day: s.slice(0, 10), Hour: s.slice(-5, -3) };
  });
}
export function select(rows: Fact[], c: Settings, day: string) {
  const { previous, start, end } = bounds(c, day);
  const all = rows.filter(
    (r) =>
      (r.kind !== "Task" || c.metrics.includes("Open workload")) &&
      mode(r) === c.mode &&
      r.Day! >= previous &&
      r.Day! <= end &&
      filters.every((k) => !c.filter[k] || r[k] === c.filter[k]),
  );
  return {
    current: all.filter((r) => r.Day! >= start),
    prior: all.filter((r) => r.Day! < start),
  };
}
const base: Record<string, string> = {
  "Conversion %": "Leads",
  "Average deal ₹": "Won",
  "ROI %": "Sent",
  "Forecast ₹": "Pipeline ₹",
  "Cost ₹": "Sent",
  "Saved hours": "Runs",
  Visitors: "Conversations",
};
export function relevant(r: Fact, m: string) {
  if (
    [
      "Converted",
      "Qualified",
      "Failures",
      "Retries",
      "Unanswered",
      "Knowledge gaps",
    ].includes(m)
  )
    return !!r.values[m];
  return Object.hasOwn(r.values, base[m] || m);
}
export function measure(rows: Fact[], m: string, c: Settings) {
  const rs = rows.filter((r) => relevant(r, m));
  const sum = (key: string) => rs.reduce((a, r) => a + (r.values[key] || 0), 0);
  if (m === "Visitors") return new Set(rs.map((r) => r.visitor || r.id)).size;
  const cost = sum("Sent") * c.cost;
  if (m === "Cost ₹") return cost;
  if (m === "ROI %")
    return cost ? ((sum("Attributed ₹") - cost) * 100) / cost : null;
  if (m === "Saved hours") return (sum("Success %") * c.minutes) / 60;
  if (m === "Average deal ₹")
    return sum("Won") ? sum("Revenue ₹") / sum("Won") : null;
  if (m.endsWith("%"))
    return rs.length
      ? (sum(m === "Conversion %" ? "Converted" : m) * 100) / rs.length
      : null;
  if (/ min$| days$| sec$/.test(m))
    return rs.length ? sum(m) / rs.length : null;
  return sum(m);
}
export function summary(rows: Fact[], c: Settings) {
  return Object.fromEntries(c.metrics.map((m) => [m, measure(rows, m, c)]));
}
export function breakdown(rows: Fact[], c: Settings) {
  const map = new Map<string, Fact[]>();
  for (const r of rows) {
    const key = r[c.dimension] || "Unassigned";
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(r);
  }
  return [...map]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, list]) => ({ name, ...summary(list, c) }));
}
export function fixture(zone: string, now = new Date()) {
  const day = localDay(zone, now);
  const rows: Fact[] = [];
  // Find local midnight even for fractional offsets and DST transitions.
  let lo = +now - 36 * 3600000,
    hi = +now;
  while (hi - lo > 1) {
    const mid = Math.floor((hi + lo) / 2);
    if (localDay(zone, new Date(mid)) === day) hi = mid;
    else lo = mid;
  }
  for (let i = 0; i < 12; i++) {
    const won = i < 3;
    const at = new Date(
      i % 2 ? lo - Math.floor(i / 2) * 60000 : Math.min(+now, hi + i * 60000),
    ).toISOString();
    rows.push({
      id: "sample" + i,
      kind: "Lead",
      at,
      label: "Sample " + (i + 1),
      Source: i % 2 ? "Referral" : "Website",
      Agent: i % 2 ? "Dev" : "Mira",
      Stage: won ? "Won" : "Qualified",
      values: { Leads: 1, Qualified: 1, Converted: +won },
    });
    if (won)
      rows.push({
        id: "sale" + i,
        kind: "Deal",
        at,
        label: "Sale " + (i + 1),
        Source: i % 2 ? "Referral" : "Website",
        Agent: i % 2 ? "Dev" : "Mira",
        Stage: "Won",
        values: { Won: 1, "Revenue ₹": 10000 },
      });
  }
  return { day, rows: dated(rows, zone) };
}
export function mode(r: Fact) {
  return r.kind.startsWith("Sample")
    ? "QA samples"
    : r.kind.startsWith("Simulated")
      ? "Simulation"
      : "Workspace";
}

export function countLabel(n: number, noun: string) {
  return n + " " + noun + (n === 1 ? "" : "s");
}
export function analyticsIntent(question: string, fallback: string) {
  const q = question.normalize("NFC").toLowerCase();
  if (/convert|conversion|रूपांतरण|कन्वर्ट|कन्वर्ज़?न|कंवर्ट/.test(q)) {
    if (/campaign/.test(q)) return "Campaign conversion %";
    if (/rate|percent|%|दर|प्रतिशत|ratio/.test(q)) return "Conversion %";
    return /convert|कन्वर्ट|कंवर्ट|how many|kitn|कितन|count|conversions/.test(q)
      ? "Converted"
      : "Conversion %";
  }
  return (
    Object.values(groups)
      .flat()
      .sort((a, b) => b.length - a.length)
      .find((m) => q.includes(m.toLowerCase().replace(/ [%₹]$/, ""))) ||
    (/बिक्री|कमाई|aamdani|sales|revenue/.test(q)
      ? "Revenue ₹"
      : /लीड|lead/.test(q)
        ? "Leads"
        : /रूपांतरण|convert|conversion|कन्वर्जन/.test(q)
          ? "Conversion %"
          : /चैट|chat|बातचीत/.test(q)
            ? "Conversations"
            : /workflow|कार्यप्रवाह/.test(q)
              ? "Runs"
              : /ट्रेंड|trend|बदलाव/.test(q) || !q
                ? fallback
                : null)
  );
}
