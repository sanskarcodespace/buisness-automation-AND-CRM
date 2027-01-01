import { settingsTime } from "./settings-time";
export const tiers = ["Free", "Starter", "Professional", "Enterprise"] as const;
export type Tier = (typeof tiers)[number];
export const discount = 20;
export const prices: Record<Tier, number> = {
  Free: 0,
  Starter: 999,
  Professional: 2499,
  Enterprise: 4999,
};
export const labels = {
  members: "Team members",
  contacts: "CRM contacts",
  bots: "Chatbots",
  messages: "AI messages",
  conversations: "Conversations",
  campaigns: "Campaigns",
  runs: "Workflow executions",
  storage: "Knowledge storage",
  api: "API requests",
};
export type Metric = keyof typeof labels;
export type Usage = Record<Metric, number>;
export const metrics = Object.keys(labels) as Metric[];
export const monthly: Metric[] = ["messages", "runs", "api"];
const MB = 1024 * 1024;
// A zero allowance disables the feature. Monthly counters reset at UTC month boundaries.
export const quotas: Record<Tier, Usage> = {
  Free: {
    members: 1,
    contacts: 100,
    bots: 1,
    messages: 100,
    conversations: 100,
    campaigns: 0,
    runs: 0,
    storage: MB,
    api: 0,
  },
  Starter: {
    members: 2,
    contacts: 1000,
    bots: 3,
    messages: 2000,
    conversations: 2000,
    campaigns: 3,
    runs: 500,
    storage: 10 * MB,
    api: 1000,
  },
  Professional: {
    members: 5,
    contacts: 10000,
    bots: 10,
    messages: 20000,
    conversations: 20000,
    campaigns: 50,
    runs: 5000,
    storage: 100 * MB,
    api: 25000,
  },
  Enterprise: {
    members: 15,
    contacts: 100000,
    bots: 50,
    messages: 100000,
    conversations: 100000,
    campaigns: 500,
    runs: 50000,
    storage: 1024 * MB,
    api: 250000,
  },
};
export const plans = tiers.map(
  (t) =>
    [
      t,
      prices[t],
      quotas[t].members +
        " team member" +
        (quotas[t].members === 1 ? "" : "s") +
        "|" +
        {
          Free: "Website chatbot|Basic CRM|Basic analytics",
          Starter: "Everything in Free|Campaigns|Workflow builder|API access",
          Professional:
            "Everything in Starter|10 chatbots|50 campaigns|100 MB knowledge storage",
          Enterprise:
            "Everything in Professional|50 chatbots|500 campaigns|1 GB knowledge storage",
        }[t],
    ] as const,
);
export type Cycle = "Monthly" | "Annual";
export const amount = (tier: Tier, cycle: Cycle) =>
  prices[tier] * (cycle === "Annual" ? 12 * (100 - discount) : 100);
export const inr = (paise: number) =>
  (paise / 100).toLocaleString("en-IN", { style: "currency", currency: "INR" });
export function level(n: number, cap: number) {
  return cap === 0
    ? 100
    : n >= cap
      ? 100
      : n >= cap * 0.9
        ? 90
        : n >= cap * 0.8
          ? 80
          : 0;
}
export function recommend(tier: Tier, usage: Usage) {
  const pressured = metrics.filter(
    (m) => usage[m] > 0 && level(usage[m], quotas[tier][m]) >= 80,
  );
  return pressured.length
    ? tiers.find(
        (t) =>
          tiers.indexOf(t) > tiers.indexOf(tier) &&
          pressured.every((m) => usage[m] < quotas[t][m]),
      )
    : undefined;
}

export type BillingDetails = {
  name?: string;
  email?: string;
  address?: string;
  gstin?: string;
  rate?: number;
};
export type Receipt = {
  id: string;
  kind: string;
  state: string;
  tier: Tier;
  cycle: Cycle;
  total: number;
  tax: number;
  created: string;
  method: string;
  details: BillingDetails;
  reference: string | null;
};
export type Summary = {
  tier: Tier;
  status: string;
  cycle: Cycle;
  due: string | null;
  usage: Usage;
  tax: number;
  version: number;
  method: string;
  details: BillingDetails;
  history: Receipt[];
  owner: boolean;
  manage: boolean;
  lab: boolean;
};
export const scenarios = [
  "Payment success",
  "Payment failure and retry",
  "Trial expiry",
  "Renewal",
  "Grace period",
  "Upgrade and downgrade",
  "Duplicate webhook",
  "Quota exhaustion",
  "Cancellation",
  "Refund",
  "Invoice PDF",
] as const;
export function invoiceData(r: Receipt, zone: string) {
  const time = settingsTime({ zone }, "workspace")(new Date(r.created).toISOString());
  return {
    invoice: true,
    context: [
      ["Simulation", "No payment collected"],
      ["Invoice", r.id],
      ["Issued", time + " " + zone],
      ["Bill to", r.details.name || "Workspace"],
      ["Email", r.details.email || "—"],
      ["Address", r.details.address || "—"],
      ["GSTIN", r.details.gstin || "—"],
      ["Method", r.method],
    ],
    headers: ["Description", "Amount ₹"],
    rows: [
      [r.tier + " · " + r.cycle, (r.total - r.tax) / 100],
      ["Simulated tax " + (r.details.rate ?? 0) + "%", r.tax / 100],
      ["Total", r.total / 100],
    ],
  };
}

export const billingIntent =
  /\b(plan|billing|upgrade|downgrade|subscription|quota|usage|limits?|invoice|renewal|refund|pricing|payment|bach[aie]|remaining)\b|प्लान|सदस्यता|बिलिंग|कोटा|सीमा|बाकी|उपयोग|बच[ीेा]|भुगतान|अपग्रेड|नवीनीकरण/i;
export function billingAnswer(
  q: string,
  s: Summary,
  zone: string,
  locale?: string,
) {
  const hindi = /[ऀ-ॿ]/.test(q) || locale === "Hindi",
    mixed =
      /kitn|kya|mera|mere|kaisa|kaun|bacha|bache|hai|kare|karu|dikhao/i.test(
        q,
      ) || locale === "Hinglish";
  const lang = (en: string, hi: string, mix: string) =>
    hindi ? hi : mixed ? mix : en;
  const match: Record<Metric, RegExp> = {
    members: /team|seat|member|सदस्य |टीम/i,
    contacts: /crm|contact|संपर्क/i,
    bots: /bot|बॉट/i,
    messages: /message|संदेश|मैसेज/i,
    conversations: /conversation|चैट|बातचीत/i,
    campaigns: /campaign|अभियान/i,
    runs: /workflow|execution|वर्कफ़्लो/i,
    storage: /storage|knowledge|स्टोरेज/i,
    api: /api/i,
  };
  const keys = metrics.filter((k) => match[k].test(q));
  const due = s.due
    ? new Date(s.due).toLocaleDateString(hindi ? "hi-IN" : "en-IN", {
        timeZone: zone,
      })
    : "";
  const next = recommend(s.tier, s.usage);
  const lines = [
    lang("Current plan", "मौजूदा प्लान", "Aapka plan") +
      " · " +
      s.tier +
      " · " +
      s.status +
      (due ? " · " + due : ""),
  ];
  for (const k of keys.length ? keys : metrics) {
    const n = s.usage[k],
      cap = quotas[s.tier][k],
      unit = k === "storage" ? " bytes" : "";
    lines.push(
      labels[k] +
        " · " +
        n +
        "/" +
        cap +
        unit +
        " · " +
        Math.max(0, cap - n) +
        unit +
        " " +
        lang("remaining", "बाकी", "baaki"),
    );
  }
  if (next)
    lines.push(
      lang(
        "Based on current usage, consider ",
        "मौजूदा उपयोग के लिए यह प्लान देखें · ",
        "Usage ke hisaab se ye plan dekhein · ",
      ) + next,
    );
  lines.push(
    lang(
      "Simulation only. Changes require confirmation in Billing.",
      "यह सिमुलेशन है। बदलाव के लिए बिलिंग में पुष्टि करें।",
      "Simulation hai. Changes Billing mein confirm karein.",
    ),
  );
  return lines.join("\n");
}
