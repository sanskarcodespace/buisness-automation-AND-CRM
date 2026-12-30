import { randomUUID } from "node:crypto";
import { z } from "zod";
import { sql, type Database, type Query } from "./db";
import { authorize } from "./workspace";
import { Problem } from "./auth";
import { configuration } from "./bot-model";
import { extract, find, indexSource } from "./knowledge";
import { action, respond } from "./chat";
const id = z.uuid(),
  titleType = z.string().trim().min(1).max(120);
export async function studio(
  db: Database,
  uid: string,
  workspace: unknown,
  change: unknown,
) {
  const org = id.parse(workspace),
    a = z.record(z.string(), z.unknown()).parse(change),
    q = db.query;
  const permit = (query: Query) =>
    authorize(
      query,
      uid,
      org,
      ["threads", "reply", "resume"].includes(String(a.kind))
        ? "reply"
        : a.kind === "list"
          ? "read"
          : "assign",
    );
  const role = await permit(q);
  if (a.kind === "list") {
    if (role === "VIEWER") return { bots: [], sources: [] };
    const bots = await q(
      sql`SELECT id,draft,published,version FROM "Chatbot" WHERE org=${org} ORDER BY modified DESC`,
    );
    const sources = await q(
      sql`SELECT id,title,url,kind,state,error,modified FROM "KnowledgeSource" WHERE org=${org} ORDER BY modified DESC`,
    );
    return { bots, sources };
  }
  if (a.kind === "search")
    return { results: await find(q, org, z.string().max(300).parse(a.text)) };
  if (a.kind === "test")
    return respond(
      q,
      org,
      configuration.parse(a.config),
      z.string().max(40).parse(a.node),
      z.enum(["Bot", "Waiting"]).parse(a.state),
      action.parse(a.input),
    );
  if (a.kind === "source" || a.kind === "retry") {
    const retry = a.kind === "retry";
    const key = retry ? id.parse(a.id) : randomUUID();
    const [previous] = retry
      ? await q(
          sql`UPDATE "KnowledgeSource" SET state='Processing',error='',modified=now() WHERE org=${org} AND id=${key} AND kind='Website' AND state='Failed' RETURNING title,kind AS type,body,url`,
        )
      : [];
    if (retry && !previous)
      throw new Problem(
        "Only failed website sources can be retried. Refresh the library.",
        409,
      );

    const { title, type, body, url } = z
      .object({
        title: titleType,
        type: z.enum(["FAQ", "Text", "Website", "PDF", "TXT"]),
        body: z.string().max(2800000),
        url: z.string().trim().max(1800),
      })
      .parse(previous ?? a);
    const link = type === "Website" ? url : "";
    if (!retry)
      await q(
        sql`INSERT INTO "KnowledgeSource"(org,id,title,url,kind,state,body,error) VALUES(${org},${key},${title},${link},${type},'Processing','','') RETURNING id`,
      );
    try {
      const content = await extract(type, body, link);
      await db.transaction(async (tx) => {
        await permit(tx);
        await tx(
          sql`UPDATE "KnowledgeSource" SET state='Ready',body=${content},modified=now() WHERE org=${org} AND id=${key} RETURNING id`,
        );
        await indexSource(tx, org, key, title, content, type === "FAQ");
      });
    } catch (e) {
      const error =
        e instanceof Problem
          ? e.message
          : "Unable to extract text. Check the file or public HTTPS address.";
      await q(
        sql`UPDATE "KnowledgeSource" SET state='Failed',error=${error} WHERE org=${org} AND id=${key} RETURNING id`,
      );
    }
    return { id: key };
  }
  if (a.kind === "read") {
    const [doc] = await q(
      sql`SELECT body FROM "KnowledgeSource" WHERE org=${org} AND id=${id.parse(a.id)}`,
    );
    if (!doc) throw new Problem("Source unavailable.");
    return doc;
  }
  if (a.kind === "remove") {
    await q(
      sql`DELETE FROM "KnowledgeSource" WHERE org=${org} AND id=${id.parse(a.id)} RETURNING id`,
    );
    return {};
  }
  if (a.kind === "threads")
    return {
      threads: await q(
        sql`SELECT id,messages,state,modified FROM "BotThread" WHERE org=${org} AND bot=${id.parse(a.id)} ORDER BY (state='Waiting') DESC,modified DESC LIMIT 100 OFFSET ${z
          .int()
          .min(0)
          .parse(a.offset ?? 0)}::int`,
      ),
    };
  if (a.kind === "reply" || a.kind === "resume") {
    const line = {
      role: "Team",
      body:
        a.kind === "reply"
          ? z.string().trim().min(1).max(1200).parse(a.text)
          : "",
    };
    const [r] = await q(
      sql`UPDATE "BotThread" SET state=${line.body ? "Team" : "Bot"},messages=messages || ${JSON.stringify(line.body ? [line] : [])}::jsonb,modified=now() WHERE org=${org} AND id=${id.parse(a.id)} AND jsonb_array_length(messages)<150 RETURNING id`,
    );
    if (!r) throw new Problem("Conversation unavailable.");
    return {};
  }
  return db.transaction(async (tx) => {
    await permit(tx);
    const key = a.id ? id.parse(a.id) : randomUUID();
    if (a.kind === "delete") {
      const [removed] = await tx(
        sql`DELETE FROM "Chatbot" WHERE org=${org} AND id=${key} AND version=${z.int().parse(a.version)}::int RETURNING id`,
      );
      if (!removed) throw new Problem("Refresh before deleting.", 409);
      return {};
    }
    const mode = z.enum(["save", "publish", "unpublish"]).parse(a.kind);
    const config = configuration.parse(a.config);
    const sources = await tx(
      sql`SELECT id FROM "KnowledgeSource" WHERE org=${org} AND state='Ready' AND id=ANY(${config.sources}::text[]) FOR SHARE`,
    );
    if (sources.length !== config.sources.length)
      throw new Problem("Select ready sources in this workspace.");
    const json = JSON.stringify(config);
    if (!a.id)
      await tx(
        sql`INSERT INTO "Chatbot"(org,id,draft,published) VALUES(${org},${key},${json}::jsonb,${mode === "publish" ? json : null}::jsonb) RETURNING id`,
      );
    else {
      const [saved] = await tx(
        sql`UPDATE "Chatbot" SET draft=${json}::jsonb, published=CASE WHEN ${mode === "save"} THEN published ELSE ${mode === "publish" ? json : null}::jsonb END,modified=now(),version=version+1 WHERE org=${org} AND id=${key} AND version=${z.int().parse(a.version)}::int RETURNING id`,
      );
      if (!saved)
        throw new Problem("Assistant changed. Reload and retry.", 409);
    }
    return { id: key };
  });
}
