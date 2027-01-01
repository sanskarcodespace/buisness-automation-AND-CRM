import { type Query, sql } from "./db";
import { Problem } from "./auth";
import { labels, type Metric } from "./plans";
export function quotaProblem(error: unknown) {
  const key = /RELAY_QUOTA_([a-z]+)/.exec(
    error instanceof Error ? error.message : "",
  )?.[1] as Metric | undefined;
  return key && Object.hasOwn(labels, key)
    ? new Problem(
        labels[key] + " limit reached. Open Billing to review plans.",
        402,
      )
    : null;
}
export async function feature(q: Query, org: string, key: Metric) {
  const [row] = await q(
    sql`SELECT s.org FROM "Subscription" s JOIN "PlanQuota" p ON p.tier=relay_effective(s) WHERE s.org=${org} AND (p.caps->>${key}::text)::bigint>0 FOR SHARE OF s`,
  );
  if (!row)
    throw new Problem(
      labels[key] + " requires a plan upgrade. Open Billing.",
      402,
    );
}
export async function meter(q: Query, org: string, key: "runs" | "api") {
  try {
    await q(sql`SELECT relay_meter(${org},${key},1) IS NULL AS recorded`);
  } catch (e) {
    throw quotaProblem(e) ?? e;
  }
}
