import { randomUUID } from "node:crypto";
import { z } from "zod";
import { sql, type Database, type Query } from "./db";
import { authorize } from "./workspace";
import { Problem, log } from "./auth";
import { feature } from "./entitlements";
import {
  definition,
  operations,
  summary,
  type Agent,
  type Entry,
} from "./agent-model";
import { interpret } from "./agent-intent";
import { answer, unsafe } from "./agent-engine";
import { assistant, settings } from "./ai-service";
import { local } from "./chat";
import { channels } from "./mail-model";
import { mail } from "./mail";
import { crm } from "./crm";
import type { Person } from "./crm-model";
import type { Line } from "./bot-model";
const id = z.uuid();
const version = z.int().positive();
const safeFlow = sql`kind='Webhook' AND state='Active' AND NOT graph->'nodes' @> '[{"type":"HTTP GET"}]' AND NOT graph->'nodes' @> '[{"type":"n8n"}]'`;
const conflict = () =>
  new Problem(
    "This agent or conversation changed. Refresh and review again.",
    409,
  );
async function validate(q: Query, org: string, c: Agent, canFlow: boolean) {
  if (c.flow.length)
    throw new Problem("Use agent actions instead of chatbot branches.");
  const sources = await q(
    sql`SELECT id FROM "KnowledgeSource" WHERE org=${org} AND state='Ready' AND id=ANY(${c.sources}::text[]) FOR SHARE`,
  );
  if (sources.length !== c.sources.length)
    throw new Problem("Select ready workspace sources.");
  if (
    c.agent.actions.includes("Workflow") &&
    (!canFlow ||
      !(
        await q(
          sql`SELECT id FROM "Workflow" WHERE org=${org} AND id=${c.agent.workflow} AND ${safeFlow} FOR SHARE`,
        )
      ).length)
  )
    throw new Problem("Choose an active internal webhook workflow.", 403);
}
export async function agents(
  db: Database,
  uid: string,
  workspace: unknown,
  raw: unknown,
) {
  const org = id.parse(workspace),
    a = z.record(z.string(), z.unknown()).parse(raw);
  return db.transaction(async (q) => {
    const role = await authorize(q, uid, org, "assign", "Studio");
    const [profile] = await q<{ zone: string; denied: string[] }>(
      sql`SELECT coalesce(b.data->>'zone','UTC') AS zone,m.denied FROM "Membership" m LEFT JOIN "BusinessProfile" b ON b.org=m.org WHERE m.org=${org} AND m.uid=${uid} FOR SHARE OF m`,
    );
    const canFlow = role !== "MANAGER" && !profile.denied.includes("Workflows");
    const canInbox = !profile.denied.includes("Inbox");
    const canCRM = !profile.denied.includes("CRM");
    if (
      ["providers", "configure", "policy", "probe", "remove"].includes(
        String(a.kind),
      )
    )
      return settings(q, org, uid, profile.zone, a);
    if (a.kind === "list") {
      const items = await q<Entry>(
        sql`SELECT id,draft,published,version,published IS NULL AND EXISTS (SELECT 1 FROM "AgentVersion" v WHERE v.org=b.org AND v.bot=b.id AND operation='publish') AS paused FROM "Chatbot" b WHERE org=${org} AND draft ? 'agent' ORDER BY modified DESC`,
      );
      const sources = await q(
        sql`SELECT id,title FROM "KnowledgeSource" WHERE org=${org} AND state='Ready' ORDER BY title`,
      );
      const flows = canFlow
        ? await q(
            sql`SELECT id,name FROM "Workflow" WHERE org=${org} AND ${safeFlow}`,
          )
        : [];
      return {
        items,
        sources,
        flows,
        canFlow,
        canCRM,
        canInbox,
        canTask: !profile.denied.includes("Tasks"),
      };
    }
    if (a.kind === "simulators" || a.kind === "simulate") {
      await authorize(q, uid, org, "reply", "Inbox");
      if (a.kind === "simulators")
        return q(
          sql`SELECT id,published->>'name' AS name FROM "Chatbot" WHERE org=${org} AND published ? 'agent' ORDER BY modified DESC`,
        );
      const [row] = await q<{ published: Agent }>(
        sql`SELECT published FROM "Chatbot" WHERE org=${org} AND id=${id.parse(a.id)} AND published ? 'agent' FOR SHARE`,
      );
      if (!row) throw new Problem("Published agent unavailable.");
      return answer(
        q,
        org,
        row.published,
        z.string().trim().min(1).max(500).parse(a.text),
        [],
        profile.zone,
        local,
        z.enum(channels).parse(a.channel),
      );
    }
    if (a.kind === "test") {
      const c = definition.parse(a.config);
      await validate(q, org, c, canFlow);
      const history = z.array(z.string().max(500)).max(10).parse(a.history);
      const channel = z.enum(channels).parse(a.channel);
      const agentId = a.id ? id.parse(a.id) : null;
      if (
        agentId &&
        !(
          await q(
            sql`SELECT id FROM "Chatbot" WHERE org=${org} AND id=${agentId} AND draft ? 'agent'`,
          )
        ).length
      )
        throw new Problem("Agent unavailable.", 404);
      if (a.live === true)
        await authorize(q, uid, org, "manage", "Integrations");
      return answer(
        q,
        org,
        c,
        z.string().trim().min(1).max(500).parse(a.text),
        history.map((body) => ({ role: "Visitor", body })),
        profile.zone,
        a.live === true
          ? assistant(q, org, agentId, c, profile.zone, "Playground")
          : local,
        channel,
      );
    }
    const key = a.id ? id.parse(a.id) : randomUUID();
    const [bot] = await q<Entry>(
      sql`SELECT id,draft,published,version FROM "Chatbot" WHERE org=${org} AND id=${key} AND draft ? 'agent' FOR UPDATE`,
    );
    if (a.id && !bot) throw new Problem("Agent unavailable.", 404);
    if (a.kind === "detail" && bot) {
      const versions = await q(
        sql`SELECT revision,operation,config,created FROM "AgentVersion" WHERE org=${org} AND bot=${key} ORDER BY revision DESC`,
      );
      if (!canInbox) return { versions, threads: [] };
      const threads = await q(
        sql`SELECT t.id,t.inbound,t.state,t.status,t.messages,c.id AS contact,t.modified,c.version,c.data->>'name' AS name,ARRAY(SELECT operation FROM "AgentDecision" WHERE org=t.org AND thread=t.id AND turn=t.inbound) AS done FROM "BotThread" t LEFT JOIN "Contact" c ON c.org=t.org AND c.id=t.contact AND ${canCRM} AND NOT c.archived WHERE t.org=${org} AND t.bot=${key} ORDER BY t.modified DESC LIMIT 50`,
      );
      const [stats] = await q(
        sql`SELECT count(*)::int conversations,count(*) FILTER(WHERE t.status='Resolved')::int resolved,count(*) FILTER(WHERE escalated OR state<>'Bot')::int handoffs,count(DISTINCT c.id)::int leads,count(DISTINCT c.id) FILTER (WHERE c.wins>0)::int converted FROM "BotThread" t LEFT JOIN "CrmRows" c ON c.org=t.org AND c.id=t.contact AND ${canCRM} WHERE t.org=${org} AND t.bot=${key}`,
      );
      const [usage] = await q(
        sql`SELECT count(*)::int replies,count(*) FILTER(WHERE m->>'intent'='Unanswered')::int unanswered,round(avg((m->>'ms')::numeric))::int latency FROM "BotThread" t CROSS JOIN LATERAL jsonb_array_elements(t.messages) m WHERE t.org=${org} AND t.bot=${key} AND m->>'role'='Bot'`,
      );
      const [ai] = await q(
        sql`SELECT count(*)::int calls,sum("tokensIn"+"tokensOut")::float8 tokens,sum(cost)::float8 cost,count(*) FILTER(WHERE "tokensIn" IS NULL OR "tokensOut" IS NULL)::int missing FROM "AiUsage" WHERE org=${org} AND bot=${key}`,
      );
      return { versions, threads, stats: { ...stats, ...usage, ...ai } };
    }
    if (bot && version.parse(a.version) !== bot.version) throw conflict();
    if (a.kind === "assist" && bot?.published) {
      const c = bot.published;
      await authorize(q, uid, org, "manage", "Integrations");
      await authorize(q, uid, org, "assign", "Inbox");
      const op = z.enum(["Qualify", "Summary"]).parse(a.operation);
      if (a.confirm !== true || !c.agent.actions.includes(op))
        throw new Problem("Approval required", 403);
      if (op === "Qualify") await authorize(q, uid, org, "assign", "CRM");
      const [thread] = await q<{ messages: Line[] }>(
        sql`SELECT messages FROM "BotThread" WHERE org=${org} AND bot=${key} AND id=${id.parse(a.thread)} AND state<>'Team' AND status<>'Resolved' AND inbound=${z.int().parse(a.turn)}::int FOR SHARE`,
      );
      if (!thread) throw conflict();
      const lines = thread.messages
        .filter(
          (m) =>
            m.role === "Visitor" &&
            !m.file &&
            !unsafe.test(m.body) &&
            !m.body.includes("@"),
        )
        .slice(-8)
        .reverse();
      const candidates =
        op === "Summary"
          ? lines
          : lines.filter((m) => {
              const intent = interpret(m.body, c.agent.handoff);
              return (
                intent.op === "Qualify" &&
                !intent.ambiguous &&
                !intent.cancelled &&
                !intent.refused
              );
            });
      if (!candidates.length)
        return {
          result: "No supported evidence. Review the conversation manually.",
        };
      const engine = assistant(q, org, key, c, profile.zone, op);
      const i = await engine.select({
        question:
          op === "Qualify"
            ? "Select the strongest explicit purchase intent or budget statement"
            : "Select the key customer request for an extractive summary",
        personality: c.personality,
        instructions: c.instructions + " " + c.agent.objective,
        language: c.language,
        evidence: candidates.map((m, part) => ({
          title: "Customer message",
          body: m.body,
          url: "",
          part,
          kind: "Visitor",
        })),
      });
      await log(q, uid, "ai.review." + op + " · " + key, org);
      const selected = candidates[i];
      return {
        result:
          engine.mode +
          " · " +
          (!selected
            ? "No supported suggestion"
            : op === "Qualify"
              ? "Review for qualification · " + selected.body
              : "Key request · " +
                selected.body +
                " · " +
                summary(lines.reverse())),
      };
    }
    if (a.kind === "execute" && bot?.published) {
      const op = z.enum(operations).parse(a.operation);
      if (a.confirm !== true || !bot.published.agent.actions.includes(op))
        throw new Problem("Action unavailable or not confirmed.", 403);
      await authorize(q, uid, org, "assign", "Inbox");
      const thread = id.parse(a.thread);
      const [t] = await q<{
        contact: string | null;
        inbound: number;
        messages: Line[];
      }>(
        sql`SELECT contact,inbound,messages FROM "BotThread" WHERE org=${org} AND bot=${key} AND id=${thread} AND state<>'Team' AND status<>'Resolved' FOR UPDATE`,
      );
      if (!t || t.inbound !== a.turn || !t.inbound) throw conflict();
      if (
        !(
          await q(
            sql`INSERT INTO "AgentDecision"(org,thread,turn,operation,actor) VALUES(${org},${thread},${t.inbound}::int,${op},${uid}) ON CONFLICT DO NOTHING RETURNING turn`,
          )
        ).length
      )
        throw new Problem("Already executed for this turn.", 409);
      const tx: Database = { ...db, query: q, transaction: (fn) => fn(q) };
      let result = "Completed · " + op;
      if (op === "Assign")
        await mail(tx, uid, org, {
          kind: "assign",
          id: thread,
          assignee: id.parse(a.assignee),
        });
      else if (op === "Summary") result = summary(t.messages);
      else if (op === "Workflow") {
        await authorize(q, uid, org, "manage", "Workflows");
        await feature(q, org, "runs");
        const [queued] = await q(
          sql`INSERT INTO "FlowRun"(org,flow,event,graph,actor,payload) SELECT org,id,${"agent:" + thread + ":" + t.inbound},graph,${uid},${JSON.stringify({ source: "Relay agent", message: "Confirmed internal request", contact: canCRM ? (t.contact ?? undefined) : undefined })}::jsonb FROM "Workflow" WHERE org=${org} AND id=${bot.published.agent.workflow} AND ${safeFlow} ON CONFLICT DO NOTHING RETURNING id`,
        );
        if (!queued) throw conflict();
        result = "Internal workflow queued";
      } else {
        await authorize(q, uid, org, "assign", "CRM");
        if (!t.contact)
          throw new Problem(
            "Capture details through the website widget first.",
          );
        const [contact] = await q<Person>(
          sql`SELECT * FROM "CrmRows" WHERE org=${org} AND id=${t.contact} AND NOT archived`,
        );
        if (!contact || contact.version !== a.contactVersion) throw conflict();
        if (op === "Qualify" || op === "Update") {
          if (op === "Qualify" && contact.qualified)
            throw new Problem("Already qualified.");
          await crm(tx, uid, org, {
            ...contact,
            kind: "save",
            stage: op === "Qualify" ? "qualified" : contact.stage,
            data:
              op === "Update"
                ? {
                    ...contact.data,
                    location: z
                      .string()
                      .trim()
                      .min(1)
                      .max(100)
                      .parse(a.location),
                  }
                : contact.data,
          });
        } else if (op === "Appointment" || op === "Follow-up") {
          const [due, time] = z
            .string()
            .regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/)
            .parse(a.when)
            .split("T");
          await crm(tx, uid, org, {
            kind: "follow",
            id: contact.id,
            version: contact.version,
            task: {
              title: op + " · " + contact.data.name,
              description: "Confirmed via " + bot.published.name,
              due,
              time,
              reminder: 15,
              state: "Open",
              assignee: id.parse(a.assignee),
            },
          });
        } else throw new Problem("Use the widget contact form.");
      }
      await log(q, uid, "agent." + op + " · " + thread, org);
      return { result };
    }
    const mode = z.enum(["save", "publish", "pause"]).parse(a.kind);
    if (mode === "pause" && !bot?.published) throw conflict();
    const c = mode === "pause" ? bot.draft : definition.parse(a.config);
    if (mode !== "pause") {
      await feature(q, org, "bots");
      await validate(q, org, c, canFlow);
    }
    const json = JSON.stringify(c);
    if (!bot)
      await q(
        sql`INSERT INTO "Chatbot"(org,id,draft,published) VALUES(${org},${key},${json}::jsonb,${mode === "publish" ? json : null}::jsonb) RETURNING id`,
      );
    else
      await q(
        sql`UPDATE "Chatbot" SET draft=${json}::jsonb,version=version+1,modified=now(),published=CASE WHEN ${mode === "save"} THEN published ELSE ${mode === "publish" ? json : null}::jsonb END WHERE id=${key} AND org=${org} RETURNING id`,
      );
    await q(
      sql`INSERT INTO "AgentVersion"(org,bot,revision,operation,actor,config) VALUES(${org},${key},${(bot?.version ?? 0) + 1}::int,${mode},${uid},${json}::jsonb) RETURNING revision`,
    );
    await log(q, uid, "agent." + mode + " · " + key, org);
    return { id: key };
  });
}
