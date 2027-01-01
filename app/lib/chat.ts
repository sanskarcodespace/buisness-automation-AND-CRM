import { assistant } from "./ai-service";
import { interpret } from "./agent-intent";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { answer } from "./agent-engine";
import type { Agent } from "./agent-model";
import { attach, upload } from "./mail";
import { z } from "zod";
import { sql, type Database, type Query } from "./db";
import { limit, Problem } from "./auth";
import { blank } from "./crm-model";
import { copy, type Config, type Line, type ChatResult } from "./bot-model";
import { find, type Evidence } from "./knowledge";

// Providers select evidence, never return unverified prose.
export interface AnswerProvider {
  mode?: string;
  select(context: {
    history?: string[];
    question: string;
    instructions: string;
    personality: string;
    language: string;
    evidence: Evidence[];
  }): Promise<number>;
}
export const local: AnswerProvider = {
  async select({ evidence }) {
    return evidence.length ? 0 : -1;
  },
};
export const action = z
  .object({
    attachment: upload.optional(),
    choice: z.string().max(50).optional(),
    text: z.string().trim().min(1).max(500).optional(),
    lead: z
      .object({
        name: z.string().trim().min(1).max(100),
        email: z.email().max(254),
      })
      .optional(),
    poll: z.boolean().optional(),
  })
  .refine((v) => Object.values(v).filter(Boolean).length <= 1);
export async function respond(
  q: Query,
  org: string,
  c: Config,
  node: string,
  state: string,
  input: z.infer<typeof action>,
  provider: AnswerProvider = local,
  history: Line[] = [],
  agentId?: string,
) {
  const { language, name, logo, color, shape, side, greeting } = c;
  const messages: Line[] = [],
    labels = copy[language];
  let capture = false;
  const say = (body: string) => messages.push({ role: "Bot", body });
  const ask = (body: string) => messages.push({ role: "Visitor", body });
  const agent = (c as Partial<Agent>).agent;
  if (
    agent &&
    (input.lead || input.choice === "Capture") &&
    (!agent.actions.includes("Capture") || state !== "Bot")
  )
    throw new Problem("Contact capture unavailable.");
  if (agent && state !== "Bot" && input.choice)
    throw new Problem("Your conversation is with the team.");
  // A visitor can withdraw a pending handoff, never interrupt an active teammate.
  if (agent && input.text && state === "Waiting") {
    const intent = interpret(input.text.normalize("NFKC"), agent.handoff);
    if (intent.noHuman && !intent.ambiguous && !intent.op) state = "Bot";
  }
  if (agent && input.text && state === "Bot") {
    ask(input.text);
    const started = performance.now();
    const [business] = await q<{ zone: string }>(
      sql`SELECT data->>'zone' zone FROM "BusinessProfile" WHERE org=${org}`,
    );
    const result = await answer(
      q,
      org,
      c as Agent,
      input.text,
      history,
      business?.zone || "UTC",
      agentId
        ? assistant(
            q,
            org,
            agentId,
            c as Agent,
            business?.zone || "UTC",
            "Website",
          )
        : provider,
    );
    const line = {
      role: "Bot" as const,
      body: result.answer,
      cite: result.cite,
      intent: result.intent,
      proposal: result.proposal,
      ms: Math.round(performance.now() - started),
    };
    messages.push(line);
    if (result.waiting) state = "Waiting";
    capture = result.proposal === "Capture";
  } else if (input.attachment) {
    messages.push({
      role: "Visitor",
      body: input.attachment.name,
      file: { name: input.attachment.name, id: randomUUID() },
    });
    if (state === "Bot") {
      state = "Waiting";
      say(labels[4]);
    }
  } else if (input.lead) {
    ask(input.lead.name + " · " + input.lead.email);
    say(labels[5]);
  } else if (input.text || input.choice) {
    const branch = c.flow.find(
      (v) => v.id === input.choice && v.parent === node,
    );
    const op = branch?.action ?? input.choice;
    if (op === "root") {
      node = "";
      say(greeting);
    } else if (op === "Capture") {
      capture = true;
    } else if (op === "Handoff") {
      if (state === "Bot") {
        ask(branch?.label || labels[2]);
        state = "Waiting";
        say(labels[4]);
      }
    } else if (input.text || branch) {
      const question = input.text || branch!.label;
      ask(question);
      if (state === "Bot") {
        if (branch?.action === "Message") {
          node = branch.id;
          say(branch.body);
        } else {
          const query = branch?.body || question;
          const evidence = await find(q, org, query, c.sources);
          const hit =
            evidence[
              await provider.select({
                question: query,
                evidence,
                language,
                personality: c.personality,
                instructions: c.instructions,
              })
            ];
          if (hit)
            messages.push({
              role: "Bot",
              body: hit.body,
              cite:
                hit.title +
                (hit.kind === "FAQ" ? "" : " · Part " + (hit.part + 1)),
              url: hit.url,
            });
          else say(c.fallback);
        }
      }
    } else
      throw new Problem("This option has changed. Restart the conversation.");
  }
  const options =
    state === "Bot"
      ? c.flow
          .filter((n) => n.parent === node)
          .map(({ id, label }) => ({ id, label }))
      : [];
  if (node && state === "Bot") options.push({ id: "root", label: labels[6] });
  return {
    skin: {
      language,
      name,
      logo,
      color,
      shape,
      side,
      greeting,
      ...(agent ? { canCapture: agent.actions.includes("Capture") } : {}),
    },
    options,
    messages,
    node,
    state,
    capture,
  } satisfies ChatResult;
}
type RecordRow = {
  id: string;
  node: string;
  state: string;
  messages: Line[];
  contact: string | null;
};
export async function live(db: Database, raw: unknown) {
  const { bot, token, input } = z
    .object({
      bot: z.uuid(),
      token: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional(),
      input: action,
    })
    .parse(raw);
  const [exists] = await db.query(
    sql`SELECT id FROM "Chatbot" WHERE id=${bot} AND org IN (SELECT id FROM "Organisation" WHERE NOT archived) AND published IS NOT NULL`,
  );
  if (!exists) throw new Problem("Assistant offline.", 404);
  await limit(db.query, "widget:" + bot, 6000);
  const key = token || randomBytes(32).toString("hex"),
    hash = createHash("sha256").update(key).digest("hex");
  return db.transaction(async (q) => {
    const [row] = await q<{ org: string; published: Config }>(
      sql`SELECT org,published FROM "Chatbot" WHERE id=${bot} AND org IN (SELECT id FROM "Organisation" WHERE NOT archived) AND published IS NOT NULL FOR SHARE`,
    );
    if (!row) throw new Problem("Assistant offline.", 404);
    const { org, published: c } = row;
    const [thread] = token
      ? await q<RecordRow>(
          sql`SELECT id,node,state,messages,contact FROM "BotThread" WHERE org=${org} AND bot=${bot} AND secret=${hash} FOR UPDATE`,
        )
      : [];
    if (token && !thread) throw new Problem("Session expired.", 410);
    if (
      thread &&
      thread.messages.length >= 119 &&
      input.text &&
      thread.state === "Bot"
    )
      throw new Problem("Conversation full. Start a new chat.");
    const out = await respond(
      q,
      org,
      c,
      thread?.node || "",
      thread?.state || "Bot",
      input,
      local,
      thread?.messages,
      bot,
    );
    const threadId = thread?.id ?? randomUUID();
    for (const m of out.messages) m.at = new Date().toISOString();
    const inbound = out.messages.filter((m) => m.role === "Visitor").length;
    const messages = [...(thread?.messages || []), ...out.messages];
    if (!out.messages.length) return { ...out, messages, token };
    if (messages.length > 120)
      throw new Problem("Conversation full. Start a new chat.");
    let contact = thread?.contact || null;
    if (input.lead && !contact) {
      await q(sql`SELECT org FROM "CrmConfig" WHERE org=${org} FOR UPDATE`);
      const email = input.lead.email.toLowerCase();
      const [prior] = await q<{ id: string }>(
        sql`SELECT id FROM "Contact" WHERE org=${org} AND merged IS NULL AND email=${email} LIMIT 1`,
      );
      // Never link an anonymous visitor to an existing contact based on an unverified email.
      if (!prior) {
        contact = randomUUID();
        const data = {
          ...blank,
          ...input.lead,
          email,
          source: "Website chatbot",
        };
        await q(
          sql`INSERT INTO "LeadSource"(org,name) VALUES(${org},'Website chatbot') ON CONFLICT DO NOTHING RETURNING name`,
        );
        await q(
          sql`INSERT INTO "Contact"(org,id,data,photo,email,phone) VALUES(${org},${contact},${JSON.stringify(data)}::jsonb,'',${email},'') RETURNING id`,
        );
        await q(
          sql`INSERT INTO "Lead"(org,contact,stage,status,factors,score) VALUES(${org},${contact},'new','Open','[0,0,0,0,0,0]'::jsonb,0) RETURNING contact`,
        );
      }
    }
    if (thread)
      await q(
        sql`UPDATE "BotThread" SET inbound=inbound+${inbound}::int,status=CASE WHEN ${inbound > 0} THEN 'Open' ELSE status END,messages=${JSON.stringify(messages)}::jsonb,contact=${contact},node=${out.node},state=${out.state},modified=now() WHERE org=${org} AND bot=${bot} AND id=${thread.id} RETURNING id`,
      );
    else
      await q(
        sql`INSERT INTO "BotThread"(id,inbound,secret,org,bot,messages,node,state,contact) VALUES(${threadId},${inbound}::int,${hash},${org},${bot},${JSON.stringify(messages)}::jsonb,${out.node},${out.state},${contact}) RETURNING id`,
      );
    if (input.attachment)
      await attach(
        q,
        org,
        threadId,
        out.messages[0].file!.id,
        input.attachment,
      );
    return { ...out, messages, token: key };
  });
}
