import {log} from "./auth"
import { randomUUID, createHash } from "node:crypto";
import { z } from "zod";
import { sql, type Database, type Query } from "./db";
import { Problem } from "./auth";
import { authorize } from "./workspace";
import {
  priorities,
  statuses,
  type Summary,
  type Detail,
  type Upload,
} from "./mail-model";
import type { Line } from "./bot-model";

export const upload = z
  .object({
    name: z
      .string()
      .max(120)
      .regex(
        /^[\p{L}\p{M}\d _().-]+\.(txt|pdf|png|jpe?g)$/iu,
        "Choose a PDF, TXT, PNG or JPEG with a simple filename.",
      ),
    content: z
      .string()
      .min(4)
      .max(682668)
      .regex(/^[A-Za-z0-9+/]+={0,2}$/),
  })
  .refine((f) => {
    const b = Buffer.from(f.content, "base64");
    if (!b.length || b.length > 512000 || b.toString("base64") !== f.content)
      return false;
    const ext = f.name.split(".").pop()!.toLowerCase();
    if (ext === "pdf") return b.subarray(0, 5).toString() === "%PDF-";
    if (ext === "png")
      return b.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
    if (ext === "txt")
      return !b.includes(0) && !b.toString().includes("\ufffd");
    return b.subarray(0, 3).toString("hex") === "ffd8ff";
  }, "Invalid attachment or larger than 500 KB.");
export async function attach(
  q: Query,
  org: string,
  thread: string,
  id: string,
  file: Upload,
) {
  const [row] = await q(
    sql`INSERT INTO "InboxFile"(id,org,thread,name,content) SELECT ${id},${org},${thread},${file.name},${file.content} WHERE (SELECT count(*) FROM "InboxFile" WHERE org=${org} AND thread=${thread})<12 RETURNING id`,
  );
  if (!row)
    throw new Problem("Attachment limit reached for this conversation.");
}
export async function visitorFile(db: Database, raw: unknown) {
  const { bot, token, file } = z
    .object({
      bot: z.uuid(),
      token: z.string().regex(/^[a-f0-9]{64}$/),
      file: z.uuid(),
    })
    .parse(raw);
  const hash = createHash("sha256").update(token).digest("hex");
  const [row] = await db.query(
    sql`SELECT f.name,f.content FROM "InboxFile" f JOIN "BotThread" t ON t.org=f.org AND t.id=f.thread JOIN "Chatbot" b ON b.id=t.bot AND b.org=t.org WHERE b.published IS NOT NULL AND b.id=${bot} AND t.secret=${hash} AND f.id=${file}`,
  );
  if (!row) throw new Problem("File unavailable.", 404);
  return row;
}
const text = z.string().trim().min(1).max(1200);
const search = z.string().trim().max(120).default("");
const id = z.uuid();
const hidden = () => new Problem("Conversation unavailable.", 404);
export async function mail(
  db: Database,
  uid: string,
  workspace: unknown,
  input: unknown,
) {
  const org = id.parse(workspace),
    a = z.record(z.string(), z.unknown()).parse(input),
    kind = z.string().parse(a.kind);
  const q = db.query,
    role = await authorize(q, uid, org, "read"),
    agent = role === "AGENT";
  const visible = sql`t.org=${org} AND (${!agent} OR t.assignee IS NULL OR t.assignee=${uid})`;
  const unseen = sql`greatest(0,t.inbound-coalesce((t.seen->>${uid}::text)::integer,0))`;
  if (kind === "badge" || kind === "list") {
    const [badge] = await q<{ unread: number }>(
      sql`SELECT coalesce(sum(${unseen}),0)::int unread FROM "BotThread" t WHERE ${visible}`,
    );
    if (kind === "badge") return badge;
    const term = search.parse(a.search).toLowerCase(),
      owner = search.parse(a.owner),
      status = search.parse(a.status),
      priority = search.parse(a.priority),
      label = search.parse(a.label).toLowerCase(),
      state = search.parse(a.state),
      page = z.int().min(0).max(100000).default(0).parse(a.page);
    const from = sql`FROM "BotThread" t JOIN "Chatbot" b ON b.id=t.bot AND b.org=t.org LEFT JOIN "CrmRows" c ON c.org=t.org AND c.id=t.contact AND (${!agent} OR c.owner=${uid}) WHERE ${visible}`;
    const fields = sql`t.id,t.assignee,t.priority,t.status,t.state,t.labels,coalesce(t.messages->-1->>'at',to_char(t.modified,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) AS modified,t.inbound,${unseen} unread,'Website'::text channel,coalesce(c.data->>'name','Visitor '||upper(left(t.id,5))) AS name, coalesce(b.published->>'name',b.draft->>'name') AS "botName", t.messages->-1->>'body' AS last`;
    const rows = await q<
      Summary & { total: number }
    >(sql`SELECT ${fields},count(*) over()::int total ${from}
 AND (${!term} OR strpos(lower(concat_ws(' ',c.data->>'name',c.email,c.phone,t.id,b.draft->>'name',t.labels::text)),${term})>0 OR EXISTS(SELECT 1 FROM jsonb_array_elements(t.messages) AS m WHERE strpos(lower(m->>'body'),${term})>0))
 AND (${!owner} OR coalesce(t.assignee,'none')=${owner})
 AND (${!status} OR t.status=${status}) AND (${!priority} OR t.priority=${priority})
 AND (${!state} OR t.state=${state}) AND (${!label} OR strpos(lower(array_to_string(t.labels,',')),${label})>0)
 AND (${a.unread !== true} OR ${unseen}>0)
 ORDER BY t.modified DESC,t.id LIMIT 40 OFFSET ${page * 40}::int`);
    const [selected] = a.id
      ? await q<Detail>(
          sql`SELECT ${fields},t.messages,t.notes,CASE WHEN c.id IS NOT NULL THEN jsonb_build_object('id',c.id,'name',c.data->>'name','email',c.email,'phone',c.data->>'phone','company',c.data->>'company','stage',c."stageName") END customer ${from} AND t.id=${id.parse(a.id)}`,
        )
      : [];
    const snippets = await q(
      sql`SELECT id,title,body FROM "SavedReply" WHERE org=${org} AND uid=${uid} ORDER BY title`,
    );
    return {
      ...badge,
      rows,
      total: rows[0]?.total || 0,
      selected: selected || null,
      snippets,
    };
  }
  if (kind === "file") {
    const [f] = await q(
      sql`SELECT f.name,f.content FROM "InboxFile" f JOIN "BotThread" t ON t.org=f.org AND t.id=f.thread WHERE ${visible} AND f.id=${id.parse(a.file)}`,
    );
    if (!f) throw hidden();
    return f;
  }
  if (kind === "contacts") {
    const needle = search.parse(a.search).toLowerCase();
    return {
      contacts: await q(
        sql`SELECT id,data->>'name' AS name,email FROM "Contact" WHERE org=${org} AND NOT archived AND merged IS NULL AND (${!agent} OR owner=${uid}) AND strpos(lower(concat_ws(' ',data->>'name',email,phone)),${needle})>0 ORDER BY modified DESC LIMIT 15`,
      ),
    };
  }
  if (kind === "seen") {
    const key = id.parse(a.id),
      n = z.int().min(0).max(200).parse(a.inbound);
    await q(
      sql`UPDATE "BotThread" t SET seen=seen || jsonb_build_object(${uid}::text,least(inbound,${n}::int)) WHERE ${visible} AND id=${key} RETURNING id`,
    );
    return {};
  }
  return db.transaction(async (tx) => {
    const current = await authorize(tx, uid, org, "reply","Inbox");
    if (current !== role) throw hidden();
    if (kind === "snippet") {
      const title = z.string().trim().min(1).max(60).parse(a.title);
      await tx(
        sql`INSERT INTO "SavedReply"(id,org,uid,title,body) VALUES(${randomUUID()},${org},${uid},${title},${text.parse(a.text)}) ON CONFLICT(org,uid,title) DO UPDATE SET body=excluded.body RETURNING id`,
      );
      return {};
    }
    if (kind === "removeSnippet") {
      await tx(
        sql`DELETE FROM "SavedReply" WHERE org=${org} AND uid=${uid} AND id=${id.parse(a.id)} RETURNING id`,
      );
      return {};
    }
    const key = id.parse(a.id);
    const [t] = await tx<Detail>(
      sql`SELECT t.assignee,t.messages,t.notes,t.inbound FROM "BotThread" t WHERE ${visible} AND t.id=${key} FOR UPDATE`,
    );
    if (!t) throw hidden();
    if (kind === "assign") {
      const assignee = id.nullable().parse(a.assignee);
      await log(tx,uid,"assignment.inbox · "+key+" → "+(assignee||"unassigned"),org)
      if (agent && (t.assignee !== null || assignee !== uid))
        throw new Problem("Only a manager can reassign conversations.", 403);
      if (
        assignee &&
        !(
          await tx(
            sql`SELECT uid FROM "Membership" WHERE org=${org} AND uid=${assignee} AND active AND NOT ('Inbox'=ANY(denied)) AND role<>'VIEWER'`,
          )
        ).length
      )
        throw new Problem("Choose a workspace member who can reply.");
      await tx(
        sql`UPDATE "BotThread" SET assignee=${assignee} WHERE id=${key} AND org=${org} RETURNING id`,
      );
    } else if (kind === "status" || kind === "priority" || kind === "labels") {
      const field =
        kind === "status"
          ? sql`status`
          : kind === "priority"
            ? sql`priority`
            : sql`labels`;
      const value =
        kind === "status"
          ? z.enum(statuses).parse(a.value)
          : kind === "priority"
            ? z.enum(priorities).parse(a.value)
            : z.array(z.string().trim().min(1).max(32)).max(10).parse(a.value);
      await tx(
        sql`UPDATE "BotThread" SET ${field}=${typeof value === "string" ? sql`${value}` : sql`${[...new Set(value)]}::text[]`} WHERE org=${org} AND id=${key} RETURNING id`,
      );
    } else if (kind === "link") {
      const contact = id.nullable().parse(a.contact);
      if (
        contact &&
        !(
          await tx(
            sql`SELECT id FROM "Contact" WHERE org=${org} AND id=${contact} AND NOT archived AND merged IS NULL AND (${!agent} OR owner=${uid})`,
          )
        ).length
      )
        throw new Problem("Contact unavailable.");
      await tx(
        sql`UPDATE "BotThread" SET contact=${contact} WHERE org=${org} AND id=${key} RETURNING id`,
      );
    } else if (kind === "note") {
      const note = {
        text: text.parse(a.text),
        author: uid,
        at: new Date().toISOString(),
      };
      await tx(
        sql`UPDATE "BotThread" SET notes=notes || ${JSON.stringify([note])}::jsonb WHERE id=${key} AND org=${org} RETURNING id`,
      );
    } else if (["reply", "take", "resume"].includes(kind)) {
      const state = kind === "resume" ? "Bot" : "Team";
      const lines: Line[] = [];
      if (kind === "reply") {
        if (t.messages.length >= 150) throw new Problem("Conversation full.");
        const file = a.file ? upload.parse(a.file) : null;
        const line: Line = {
          role: "Team",
          at: new Date().toISOString(),
          body: file && !a.text ? file.name : text.parse(a.text),
        };
        if (file) {
          line.file = { id: randomUUID(), name: file.name };
          await attach(tx, org, key, line.file.id, file);
        }
        lines.push(line);
      }
      await tx(
        sql`UPDATE "BotThread" SET state=${state},status='Open',assignee=coalesce(assignee,${uid}),modified=now(),messages=messages||${JSON.stringify(lines)}::jsonb,seen=seen||jsonb_build_object(${uid}::text,inbound) WHERE org=${org} AND id=${key} RETURNING id`,
      );
    } else throw new Problem("Unknown inbox action.");
    return {};
  });
}
