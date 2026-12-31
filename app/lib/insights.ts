import { createHash } from "node:crypto";
import { z } from "zod";

import { sql, type Database, type Query } from "./db";
import { authorize } from "./workspace";
import { Problem } from "./auth";
import { localDay } from "./board-model";
import {
  config,
  dated,
  select,
  summary,
  breakdown,
  bounds,
  fixture,
  type Fact,
  type Settings,
} from "./insight-model";
import type { Line } from "./bot-model";
import type { Receipt } from "./campaign-model";

async function facts(q: Query, org: string, zone: string) {
  const list: Fact[] = [];
  const names = new Map(
    (
      await q<{ uid: string; name: string; squad: string }>(
        sql`SELECT m.uid,m.squad,coalesce(nullif(m.alias,''),o.data->>'fullName') as name FROM "Membership" m LEFT JOIN "Onboarding" o ON m.uid=o.uid WHERE m.org=${org}`,
      )
    ).map((x) => [
      x.uid,
      { name: x.name + " · " + x.uid.slice(0, 6), team: x.squad },
    ]),
  );
  const agent = (id: string) => names.get(id)?.name || "Unassigned";
  for (const r of await q<{
    id: string;
    label: string;
    at: string;
    owner: string;
    source: string;
    stage: string;
    score: number;
    open: boolean;
    qualified: boolean;
    converted: boolean;
  }>(
    sql`SELECT id,data->>'name' label,created AT TIME ZONE 'UTC' AS at,owner,data->>'source' source,"stageName" stage,score,qualified,stage NOT IN ('won','lost') AS open,(wins>0 OR stage='won') converted FROM "CrmRows" WHERE org=${org} AND NOT archived`,
  )) {
    list.push({
      kind: "Lead",
      id: r.id,
      label: r.label,
      at: r.at,
      Agent: agent(r.owner),
      Team: names.get(r.owner)?.team,
      Source: r.source,
      Stage: r.stage,
      Score: r.score >= 75 ? "Hot" : r.score >= 40 ? "Warm" : "Cold",
      values: {
        ...(r.open ? { "Open workload": 1 } : {}),
        Leads: 1,
        Qualified: +r.qualified,
        Converted: +r.converted,
      },
    });
  }
  for (const r of await q<{
    id: string;
    name: string;
    owner: string;
    at: string;
    stage: string;
    title: string;
    amount: number;
    probability: number;
    days: number;
    source: string;
  }>(
    sql`SELECT d.id,d.name,d.owner,d.modified AT TIME ZONE 'UTC' AS at,d.stage,s.name title,d.amount,d.probability,extract(epoch FROM d.modified-c.created)::float8/86400 AS days,c.data->>'source' source FROM "Deal" d JOIN "Contact" c ON c.org=d.org AND c.id=d.contact JOIN "PipelineStage" s ON s.org=d.org AND s.id=d.stage WHERE d.org=${org} AND NOT c.archived AND c.merged IS NULL`,
  )) {
    const values: Fact["values"] =
      r.stage === "won"
        ? {
            Won: 1,
            "Revenue ₹": r.amount,
            "Sales cycle days": Math.max(0, r.days),
          }
        : r.stage === "lost"
          ? { Lost: 1 }
          : {
              "Pipeline ₹": r.amount,
              "Forecast ₹": (r.amount * r.probability) / 100,
            };
    list.push({
      id: r.id,
      label: r.name,
      kind: "Deal",
      at: r.at,
      Stage: r.title,
      Agent: agent(r.owner),
      Team: names.get(r.owner)?.team,
      Source: r.source,
      values,
    });
  }
  for (const t of await q<{
    id: string;
    title: string;
    at: string;
    assignee: string;
  }>(
    sql`SELECT t.id,t.title,t.created AT TIME ZONE 'UTC' AS at,t.assignee FROM "Task" t WHERE t.org=${org} AND NOT t.done AND NOT EXISTS(SELECT 1 FROM "FollowUp" f WHERE f.org=t.org AND f.task=t.id AND f.cancelled)`,
  )) {
    list.push({
      kind: "Task",
      id: t.id,
      label: t.title,
      at: t.at,
      Agent: agent(t.assignee),
      Team: names.get(t.assignee)?.team,
      values: { "Open workload": 1 },
    });
  }
  for (const t of await q<{
    id: string;
    contact: string;
    assignee: string;
    messages: Line[];
    fallback: string;
    status: string;
    state: string;
    resolved: string;
    escalated: boolean;
  }>(
    sql`SELECT t.id,t.contact,t.assignee,t.messages,b.published->>'fallback' fallback,t.status,t.state,t.resolved,t.escalated FROM "BotThread" t JOIN "Chatbot" b ON b.org=t.org AND b.id=t.bot WHERE t.org=${org}`,
  )) {
    const i = t.messages.findIndex((m) => m.role === "Visitor"),
      first = t.messages[i];
    if (!first?.at) continue;
    const rest = t.messages.slice(i + 1),
      reply = rest.find((m) => m.role !== "Visitor"),
      hand =
        t.escalated || t.state !== "Bot" || rest.some((m) => m.role === "Team");
    const values: Fact["values"] = {
      ...(t.status !== "Resolved" ? { "Open workload": 1 } : {}),
      Conversations: 1,
      "Resolution %": +(t.status === "Resolved"),
      "Handoff %": +hand,
      "Automated resolution %": +(!hand && t.status === "Resolved" && !!reply),
      Unanswered: +(t.messages.at(-1)?.role === "Visitor"),
      "Knowledge gaps": rest.filter(
        (m) => m.role === "Bot" && m.body === t.fallback,
      ).length,
    };
    if (reply?.at)
      values["First reply min"] =
        (Date.parse(reply.at) - Date.parse(first.at)) / 60000;
    if (t.resolved)
      values["Resolution min"] =
        (+new Date(t.resolved) - Date.parse(first.at)) / 60000;
    list.push({
      kind: "Chat",
      at: first.at,
      id: t.id,
      visitor: t.contact || t.id,
      Agent: agent(t.assignee),
      Team: names.get(t.assignee)?.team,
      Channel: "Website",
      label: "Website · " + t.status,
      values,
    });
  }
  for (const r of await q<
    Receipt & { campaign: string; name: string; qa: boolean }
  >(
    sql`SELECT r.*,c.config->>'name' AS name,(c.config->>'qa')::boolean qa FROM "CampaignReceipt" r JOIN "Campaign" c ON c.org=r.org AND c.id=r.campaign WHERE r.org=${org}`,
  )) {
    const x = r.result;
    list.push({
      kind: r.qa ? "Sample delivery" : "Simulated delivery",
      id: [r.campaign, r.recipient, r.cycle, r.step].join("/"),
      at: r.created,
      label: r.name,
      Campaign: r.name + " · " + r.campaign.slice(0, 6),
      Channel: x.channel,
      Variant: x.arm,
      Segment: x.stage,
      values: {
        Sent: 1,
        "Delivery %": +!x.failed,
        "Read %": +(!x.failed && x.read),
        "Click %": +(!x.failed && x.clicked),
        "Reply %": +(!x.failed && x.replied),
        "Campaign conversion %": +(x.revenue > 0),
        "Attributed ₹": x.revenue,
      },
    });
  }
  for (const r of await q<{
    id: string;
    name: string;
    trigger: string;
    created: string;
    state: string;
    logs: string[];
    seconds: number | null;
    simulation: boolean;
    sample: boolean;
  }>(
    sql`SELECT r.id,w.name,r.graph->>'trigger' AS trigger,(r.graph ? 'qaFixture') sample,r.created,r.state,r.logs,extract(epoch FROM r.finished-r.created)::float8 seconds,(r.event LIKE 'campaign:%' OR r.graph ? 'qaFixture' OR r.payload->>'simulated'='true') simulation FROM "FlowRun" r JOIN "Workflow" w ON w.org=r.org AND w.id=r.flow WHERE r.org=${org}`,
  )) {
    const failures = r.logs.filter((x) => x.startsWith("Failed ·")).length;
    list.push({
      kind: r.sample ? "Sample run" : r.simulation ? "Simulated run" : "Run",
      id: r.id,
      label: r.name + " · " + r.state,
      Workflow: r.name,
      Trigger: r.trigger,
      Action: r.logs
        .slice(1)
        .map((x) => x.split(" · ")[0])
        .join(" → "),
      at: r.created,
      values: {
        Runs: 1,
        "Success %": +(r.state === "Completed"),
        Failures: +(r.state === "Failed"),
        Retries: Math.max(0, failures - +(r.state === "Failed")),
        ...(r.seconds == null ? {} : { "Duration sec": r.seconds }),
      },
    });
  }
  const [n] = await q<{
    checks: { at: string; result: string }[];
    live: boolean;
  }>(sql`SELECT checks,live FROM "N8nConnection" WHERE org=${org}`);
  list.push(...deliveryChecks(n?.checks || []));
  return {
    rows: dated(list, zone),
    connection: n?.live
      ? "Live configured"
      : n
        ? "Live disabled"
        : "Disconnected",
  };
}
const request = z.object({
  org: z.uuid(),
  kind: z.enum(["read", "save", "delete", "generate", "fixture"]),
  id: z.uuid().optional(),
  name: z.string().trim().min(1).max(80).optional(),
  config: config.optional(),
  known: z.string().optional(),
});
async function zoneOf(q: Query, org: string) {
  return (
    (
      await q<{ zone: string }>(
        sql`SELECT data->>'zone' zone FROM "BusinessProfile" WHERE org=${org}`,
      )
    )[0]?.zone || "UTC"
  );
}
export async function insights(db: Database, uid: string, input: unknown) {
  const { org, kind, id, name, config: c, known } = request.parse(input);

  return db.transaction(async (q) => {
    await authorize(
      q,
      uid,
      org,
      "assign",
      ["read", "fixture"].includes(kind) ? undefined : "Reports",
    );
    const zone = await zoneOf(q, org);
    if (kind === "fixture") {
      if (process.env.NODE_ENV !== "development")
        throw new Problem("Unavailable", 403);
      return fixture(zone);
    }
    if (kind === "delete")
      await q(
        sql`DELETE FROM "InsightReport" WHERE org=${org} AND uid=${uid} AND id=${id || ""} RETURNING id`,
      );
    if (kind === "save" && c && name) {
      const due =
        c.schedule === "Off"
          ? null
          : new Date(Date.now() + (c.schedule === "Daily" ? 1 : 7) * 86400000);
      if (id) {
        if (
          !(
            await q(
              sql`UPDATE "InsightReport" SET name=${name},config=${JSON.stringify(c)}::jsonb,due=${due},snapshot=NULL WHERE org=${org} AND uid=${uid} AND id=${id} RETURNING id`,
            )
          ).length
        )
          throw new Problem("Report no longer exists");
      } else
        await q(
          sql`INSERT INTO "InsightReport"(org,uid,name,config,due) VALUES(${org},${uid},${name},${JSON.stringify(c)}::jsonb,${due}) RETURNING id`,
        );
    }
    if (kind === "generate") await generate(q, org, uid, id || "", zone);
    const reports = await q(
      sql`SELECT id,name,config,due,snapshot FROM "InsightReport" WHERE org=${org} AND uid=${uid} ORDER BY name,id`,
    );
    const data = {
      reports,
      day: localDay(zone),
      ...(await facts(q, org, zone)),
    };
    const revision = createHash("sha256")
      .update(JSON.stringify(data))
      .digest("hex");
    return known === revision ? { revision } : { revision, ...data };
  });
}
async function generate(
  q: Query,
  org: string,
  uid: string,
  id: string,
  zone: string,
) {
  const [r] = await q<{ config: Settings }>(
    sql`SELECT config FROM "InsightReport" WHERE org=${org} AND uid=${uid} AND id=${id} FOR UPDATE`,
  );
  if (!r) return;
  const c = config.parse(r.config),
    day = localDay(zone),
    { current } = select((await facts(q, org, zone)).rows, c, day);
  const snapshot = {
    at: new Date(),
    ...bounds(c, day),
    totals: summary(current, c),
    groups: breakdown(current, c),
  };
  await q(
    sql`UPDATE "InsightReport" SET snapshot=${JSON.stringify(snapshot)}::jsonb,due=CASE config->>'schedule' WHEN 'Daily' THEN now()+interval '1 day' WHEN 'Weekly' THEN now()+interval '7 days' END WHERE org=${org} AND uid=${uid} AND id=${id} RETURNING id`,
  );
}
export async function reportTick(db: Database) {
  await db.transaction(async (q) => {
    const [r] = await q<{ org: string; uid: string; id: string }>(
      sql`SELECT r.org,r.uid,r.id FROM "InsightReport" r JOIN "Membership" m USING(org,uid) WHERE m.active AND r.org IN (SELECT id FROM "Organisation" WHERE NOT archived) AND NOT ('Reports'=ANY(m.denied)) AND due<=now() AND m.role IN ('OWNER','ADMIN','MANAGER') ORDER BY due LIMIT 1 FOR UPDATE OF r SKIP LOCKED`,
    );
    if (r) await generate(q, r.org, r.uid, r.id, await zoneOf(q, r.org));
  });
}

// Each retained diagnostic includes the authentication probe, delivery and replay.
// Only the delivery contributes an acceptance, never the replay.
export function deliveryChecks(
  checks: { at: string; result: string }[],
): Fact[] {
  return checks.flatMap(({ at, result }, index) => {
    if (/^Simulation/i.test(result)) return [];
    const accepted = result.match(
      /\bHTTP\s+(2\d{2})(?:\s*·\s*execution #(\d+))?\s+accepted\b/i,
    );
    const label = accepted
      ? "Accepted · HTTP " +
        accepted[1] +
        (accepted[2] ? " · execution #" + accepted[2] : "")
      : /skipped duplicate/i.test(result)
        ? "Duplicate skipped"
        : /failed/i.test(result)
          ? "Failed"
          : "Unconfirmed";
    return [
      {
        kind: "Synthetic check",
        id: at + "-" + index,
        label,
        at,
        values: { "n8n checks": 1, "n8n accepted %": Number(!!accepted) },
      },
    ];
  });
}
