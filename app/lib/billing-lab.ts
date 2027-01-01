import { pdf } from "./report-export";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { sql, embedded } from "./db";
import { Problem } from "./auth";
import { simulation, type PaymentProvider } from "./payments";
import { billing, billingTick } from "./billing";
import { invoiceData, scenarios, type Summary } from "./plans";
import { quotaProblem } from "./entitlements";
function check(ok: unknown) {
  if (!ok) throw new Problem("Unexpected simulation result.", 500);
}
export async function billingLab(input: unknown) {
  if (process.env.NODE_ENV !== "development" || process.env.DATABASE_URL)
    throw new Problem("Unavailable", 403);
  const name = z.enum(scenarios).parse(input);
  const db = await embedded(true);
  try {
    const uid = randomUUID(),
      org = randomUUID(),
      q = db.query;
    await q(
      sql`INSERT INTO "Organisation"(id,name,slug) VALUES(${org},'Billing sandbox',${org}) RETURNING id`,
    );
    await q(
      sql`INSERT INTO "User"(id,email,verified) VALUES(${uid},${uid + "@relay.test"},now()) RETURNING id`,
    );
    await q(
      sql`INSERT INTO "Membership"(uid,org,role) VALUES(${uid},${org},'OWNER') RETURNING uid`,
    );
    const provider: PaymentProvider =
      name === "Duplicate webhook"
        ? {
            ...simulation,
            settle(order, method) {
              const [packet] = simulation.settle(order, method);
              return [packet, packet];
            },
          }
        : simulation;
    let data: Summary = await billing(db, uid, { org, kind: "read" });
    const run = async (kind: string, extra: Record<string, unknown> = {}) =>
      (data = await billing(
        db,
        uid,
        {
          org,
          kind,
          confirm: true,
          version: data.version,
          id: randomUUID(),
          ...extra,
        },
        provider,
      ));
    const due = async () => {
      await q(
        sql`UPDATE "Subscription" SET due=now()-interval '1 second' WHERE org=${org} RETURNING org`,
      );
      await billingTick(db);
      return run("read");
    };
    const bot = () =>
      q(
        sql`INSERT INTO "Chatbot"(id,org,draft) VALUES(${randomUUID()},${org},'{}') RETURNING id`,
      );
    const switchPlan = (tier: string) =>
      run("switch", { tier, cycle: "Monthly" });
    if (name === "Trial expiry") {
      check(data.status === "Trial");
      check((await due()).tier === "Free");
      return { result: "Expired trial reverted to Free." };
    }
    if (name === "Quota exhaustion") {
      await switchPlan("Free");
      const attempts = await Promise.allSettled([bot(), bot()]);
      check(
        attempts.filter((a) => a.status === "fulfilled").length === 1 &&
          attempts.some(
            (a) => a.status === "rejected" && quotaProblem(a.reason),
          ),
      );
      check((await run("read")).usage.bots === 1);
      return {
        result:
          "Two concurrent chatbot creates competed for one slot. One committed, one was blocked.",
      };
    }
    await run("profile", {
      details: {
        name: "Relay sandbox",
        email: "qa@relay.test",
        address: "India",
        gstin: "",
        rate: 18,
      },
    });
    await run("method", {
      method:
        name === "Payment failure and retry" ? "Test decline" : "Test success",
    });
    const id = randomUUID(),
      version = data.version;
    await run("switch", { tier: "Starter", cycle: "Monthly", id });
    if (name === "Payment failure and retry") {
      const failed = data.history[0];
      check(failed.state === "Failed" && data.status === "Trial");
      await run("method", { method: "Test success" });
      await run("retry", { reference: failed.id });
      check(data.history[0].state === "Paid" && data.tier === "Starter");
      return { result: "Decline preserved the trial. Retry succeeded once." };
    }
    const invoice = data.history[0];
    check(invoice.state === "Paid" && invoice.total === 117882);
    if (name === "Renewal") {
      const renewal = await due();
      check(
        renewal.history[0].kind === "Renewal" && renewal.status === "Active",
      );
      return { result: "Automatic renewal generated a new paid invoice." };
    }
    if (name === "Grace period") {
      await run("method", { method: "Test decline" });
      check((await due()).status === "Grace");
      check((await due()).tier === "Free");
      return { result: "Failed renewal entered grace, then reverted to Free." };
    }
    if (name === "Upgrade and downgrade") {
      await switchPlan("Professional");
      await bot();
      await bot();
      await switchPlan("Free");
      check(data.usage.bots === 2 && data.tier === "Free");
      return {
        result: "Professional to Free preserved both existing chatbots.",
      };
    }
    if (name === "Duplicate webhook") {
      await run("switch", { tier: "Starter", cycle: "Monthly", id, version });
      check(
        data.history.filter((e) => e.state === "Paid").length === 1 &&
          data.version === version + 1,
      );
      return {
        result:
          "Replayed payment ID produced one invoice and one subscription update.",
      };
    }
    if (name === "Cancellation") {
      await run("cancel");
      check((await due()).status === "Cancelled");
      return { result: "Access retained until term end, then cancelled." };
    }
    if (name === "Refund") {
      await run("refund", { reference: invoice.id });
      check(data.history[0].total === -invoice.total && data.tier === "Free");
      return { result: "Full reversal recorded with the original tax amount." };
    }
    if (name === "Invoice PDF") {
      check(invoice.id === id && invoice.tier === "Starter" && invoice.cycle === "Monthly");
      check(invoice.tax === 17982 && invoice.details.rate === 18);
      // Exercise midnight rollover in a disposable fixture only.
      const sample = { ...invoice, created: "2026-12-31T18:30:00.000Z" };
      const bytes = await pdf(invoiceData(sample, "Asia/Kolkata"), "Simulated invoice");
      await validateInvoice(bytes, id);
      return {
        result: "Native PDF verified · Invoice " + id +
          " · Starter Monthly · 01/01/2027 00:00:00 Asia/Kolkata · Subtotal ₹999.00 · Simulated tax (18%) ₹179.82 · Total ₹1,178.82",
        invoice: sample,
        preview: Buffer.from(bytes).toString("base64"),
      };
    }
    return { result: "Payment accepted. INR 999 plus 18% simulated tax." };
  } finally {
    await db.close();
  }
}

// Read the generated document independently of the invoice renderer.
export async function validateInvoice(bytes: Uint8Array, id: string) {
  const raw = Buffer.from(bytes).toString("latin1");
  check(raw.startsWith("%PDF-") && /startxref\s+\d+\s+%%EOF\s*$/.test(raw));
  const { extractText } = await import("unpdf");
  const { totalPages, text } = await extractText(bytes.slice(), { mergePages: true });
  check(totalPages === 1);
  const content = text.replace(/\s+/g, " ");
  for (const field of [
    "Invoice: " + id,
    "Issued: 01/01/2027 · 00:00:00 Asia/Kolkata",
    "Starter · Monthly INR 999.00",
    "Simulated tax 18% INR 179.82",
    "Total INR 1,178.82",
  ]) {
    if (!content.includes(field)) throw new Problem("PDF validation failed for " + field, 500);
  }
}
