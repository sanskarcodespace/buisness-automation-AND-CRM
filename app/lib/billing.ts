import { randomUUID } from "node:crypto";
import { z } from "zod";
import { sql, type Database, type Query } from "./db";
import { Problem, log } from "./auth";
import { authorize } from "./workspace";
import { simulation, type PaymentProvider } from "./payments";
import {
  tiers,
  monthly,
  metrics,
  amount,
  type Summary,
  type Receipt,
  type Tier,
  type Cycle,
  type Usage,
  type BillingDetails,
} from "./plans";
type Sub = {
  org: string;
  tier: Tier;
  cycle: Cycle;
  due: Date | null;
  status: string;
  tax: number;
  details: BillingDetails;
  version: number;
  method: string;
  usage: Usage;
  bucket: string;
};
const fields = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.email().max(150),
  address: z.string().trim().max(220),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      /^$|^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/,
      "Check your 15-character GSTIN.",
    ),
  rate: z.number().min(0).max(100).multipleOf(0.01),
});
const input = z.object({
  org: z.uuid(),
  kind: z.enum([
    "read",
    "profile",
    "method",
    "switch",
    "cancel",
    "retry",
    "refund",
    "resume",
  ]),
  id: z.uuid().optional(),
  version: z.int().optional(),
  confirm: z.boolean().optional(),
  tier: z.enum(tiers).optional(),
  cycle: z.enum(["Monthly", "Annual"]).optional(),
  method: z.enum(["Test success", "Test decline", "None"]).optional(),
  details: fields.optional(),
  reference: z.uuid().optional(),
});
const day = 86400000;
function ensure(
  v: unknown,
  message = "Refresh Billing and try again.",
): asserts v {
  if (!v) throw new Problem(message, 409);
}
function nextDate(time: Date, cycle: Cycle) {
  const next = new Date(time);
  next.setUTCMonth(next.getUTCMonth() + (cycle === "Annual" ? 12 : 1), 1);
  const last = new Date(
    Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0),
  ).getUTCDate();
  next.setUTCDate(Math.min(time.getUTCDate(), last));
  return next;
}
async function lock(q: Query, org: string) {
  const [s] = await q<Sub>(
    sql`SELECT * FROM "Subscription" WHERE org=${org} FOR UPDATE`,
  );
  ensure(s);
  return s;
}
async function save(q: Query, s: Sub) {
  s.version++;
  await q(
    sql`UPDATE "Subscription" SET tier=${s.tier},cycle=${s.cycle},due=${s.due},status=${s.status},version=${s.version},tax=${s.tax},details=${JSON.stringify(s.details)}::jsonb,method=${s.method} WHERE org=${s.org} RETURNING org`,
  );
}
async function record(
  q: Query,
  s: Sub,
  id: string,
  kind: string,
  state: string,
  tier = s.tier,
  cycle = s.cycle,
  total = 0,
  tax = 0,
  reference: string | null = null,
  details = s.details,
) {
  await q(
    sql`INSERT INTO "BillingEvent"(org,id,kind,state,tier,cycle,total,tax,reference,details,method) VALUES(${s.org},${id},${kind},${state},${tier},${cycle},${total},${tax},${reference},${JSON.stringify(details)}::jsonb,${s.method}) RETURNING id`,
  );
}
function free(s: Sub, status: string) {
  s.tier = "Free";
  s.status = status;
  s.due = null;
  s.cycle = "Monthly";
}
async function settle(
  q: Query,
  s: Sub,
  id: string,
  kind: string,
  tier: Tier,
  cycle: Cycle,
  at: Date,
  ref?: Receipt,
  provider: PaymentProvider = simulation,
) {
  const refund = kind === "Refund";
  const base = amount(tier, cycle),
    tax = refund ? ref!.tax : Math.round((base * s.tax) / 10000),
    total = refund ? ref!.total : base + tax;
  const order = {
    id,
    org: s.org,
    currency: "INR" as const,
    amount: total,
    operation: refund ? ("refund" as const) : ("charge" as const),
  };
  for (const { raw, signature } of provider.settle(order, s.method)) {
    const receipt = provider.verify(raw, signature, order);
    const [seen] = await q(
      sql`SELECT id FROM "BillingEvent" WHERE id=${receipt.id} AND org=${s.org}`,
    );
    if (seen) continue;
    await record(
      q,
      s,
      id,
      kind,
      receipt.state,
      tier,
      cycle,
      refund ? -total : total,
      refund ? -tax : tax,
      ref?.id,
      refund ? ref?.details : s.details,
    );
    if (receipt.state === "Paid") {
      s.tier = tier;
      s.cycle = cycle;
      s.status = "Active";
      s.due = nextDate(at, cycle);
    } else if (receipt.state === "Refunded") free(s, "Refunded");
    else if (kind === "Renewal") {
      s.status = "Grace";
      s.due = new Date(+at + 3 * day);
    }
  }
}
async function advance(q: Query, s: Sub, now: Date) {
  if (!s.due || s.due > now) return;
  if (s.status === "Active") {
    // Never replay a backlog of missed charges after downtime.
    await settle(
      q,
      s,
      randomUUID(),
      "Renewal",
      s.tier,
      s.cycle,
      s.method === "Test success" ? now : s.due,
    );
  }
  if (s.due && s.due <= now) {
    const status = s.status === "Cancelling" ? "Cancelled" : "Expired";
    await record(q, s, randomUUID(), s.status + " ended", status);
    free(s, status);
  }
  await save(q, s);
}
export async function billingTick(db: Database) {
  await db.transaction(async (q) => {
    const [s] = await q<Sub>(
      sql`SELECT s.* FROM "Subscription" s JOIN "Organisation" o ON s.org=o.id WHERE NOT o.archived AND s.due<=now() ORDER BY s.due LIMIT 1 FOR UPDATE OF s SKIP LOCKED`,
    );
    if (s) await advance(q, s, new Date());
  });
}
export async function billing(
  db: Database,
  uid: string,
  raw: unknown,
  provider: PaymentProvider = simulation,
): Promise<Summary> {
  const a = input.parse(raw),
    { org, kind } = a;
  return db.transaction(async (q) => {
    const role = await authorize(q, uid, org, "read");
    const owner = role === "OWNER",
      manage = owner || role === "ADMIN";
    if (kind !== "read")
      await authorize(
        q,
        uid,
        org,
        kind === "profile" ? "manage" : "ownership",
        "Preferences",
      );
    const s = await lock(q, org),
      now = new Date();
    await advance(q, s, now);
    if (kind !== "read") {
      ensure(a.confirm && a.id, "Please confirm this billing change.");
      const id = a.id;
      const duplicate = await q(
        sql`SELECT id FROM "BillingEvent" WHERE org=${org} AND id=${id}`,
      );
      if (!duplicate.length) {
        ensure(
          s.version === a.version,
          "Subscription changed in another tab. Refresh Billing before confirming.",
        );
        if (kind === "profile") {
          ensure(a.details);
          s.details = a.details;
          s.tax = Math.round(a.details.rate * 100);
          await record(q, s, id, "Billing details", "Updated");
        } else if (kind === "method") {
          ensure(a.method);
          s.method = a.method;
          await record(q, s, id, "Payment method", "Updated");
        } else if (kind === "cancel" || kind === "resume") {
          ensure(
            s.due &&
              (kind === "cancel"
                ? ["Trial", "Active", "Grace"].includes(s.status)
                : s.status === "Cancelling"),
          );
          if (kind === "resume") {
            const [prior] = await q<{ state: string }>(
              sql`SELECT state FROM "BillingEvent" WHERE org=${org} AND kind='Cancellation' ORDER BY created DESC LIMIT 1`,
            );
            ensure(prior);
            s.status = prior.state;
            await record(q, s, id, "Resumed", "Scheduled");
          } else {
            await record(q, s, id, "Cancellation", s.status);
            s.status = "Cancelling";
          }
        } else if (kind === "switch") {
          ensure(a.tier && a.cycle);
          if (a.tier === "Free") {
            free(s, "Active");
            await record(q, s, id, "Change plan", "Free");
          } else {
            ensure(
              s.method !== "None",
              "Choose a simulated payment method first.",
            );
            ensure(
              s.tier !== a.tier || s.cycle !== a.cycle || s.status !== "Active",
              "Already subscribed.",
            );
            await settle(
              q,
              s,
              id,
              "Change plan",
              a.tier,
              a.cycle,
              now,
              undefined,
              provider,
            );
          }
        } else {
          const [ref] = await q<Receipt>(
            sql`SELECT * FROM "BillingEvent" WHERE org=${org} AND kind NOT IN ('Payment method','Billing details') ORDER BY created DESC LIMIT 1`,
          );
          ensure(
            ref && ref.id === a.reference,
            "Only the latest eligible transaction may be changed.",
          );
          if (kind === "retry") {
            ensure(
              ref.state === "Failed" && s.method !== "None",
              "Choose a test payment method to retry.",
            );
            await settle(
              q,
              s,
              id,
              "Retry",
              ref.tier,
              ref.cycle,
              now,
              ref,
              provider,
            );
          } else {
            ensure(ref.state === "Paid" && s.status === "Active");
            await settle(
              q,
              s,
              id,
              "Refund",
              ref.tier,
              ref.cycle,
              now,
              ref,
              provider,
            );
          }
        }
        await log(q, uid, "billing." + kind, org);
        await save(q, s);
      }
    }
    const usage = Object.fromEntries(
      metrics.map((k) => [
        k,
        monthly.includes(k) && s.bucket !== now.toISOString().slice(0, 7)
          ? 0
          : (s.usage[k] ?? 0),
      ]),
    ) as Usage;
    const history = manage
      ? await q<Receipt>(
          sql`SELECT id,kind,state,tier,cycle,total,tax,details,method,created,reference FROM "BillingEvent" WHERE org=${org} ORDER BY created DESC`,
        )
      : [];
    return {
      tier: s.tier,
      cycle: s.cycle,
      status: s.status,
      version: s.version,
      due: s.due?.toISOString() ?? null,
      usage,
      owner,
      manage,
      lab:
        owner &&
        process.env.NODE_ENV === "development" &&
        !process.env.DATABASE_URL,
      tax: manage ? s.tax : 0,
      details: manage ? s.details : {},
      method: manage ? s.method : "",
      history,
    };
  });
}
