import { snapshot } from "./crm-read";
import { event } from "./crm";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { sql, type Query, type Database } from "./db";
import { authorize, dashboard } from "./workspace";
import { Problem,log } from "./auth";
import {
  types,
  layout,
  task,
  standard,
  type Task,
  type Conversation,
  localDay,
  shift,
} from "./board-model";

const alerts = z.array(z.enum(types)).max(3);
const change = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("layout"), layout }),
  z.object({ kind: z.literal("alerts"), alerts }),
  z.object({
    kind: z.literal("read"),
    key: z.string().max(200).optional(),
    seen: z.boolean(),
  }),
  z.object({ kind: z.literal("create"), task }),
  z.object({
    kind: z.literal("update"),
    task,
    id: z.uuid(),
    version: z.int().nonnegative(),
  }),
  z.object({
    kind: z.literal("delete"),
    id: z.uuid(),
    version: z.int().nonnegative(),
  }),
  z.object({ kind: z.literal("refresh") }),
]);
async function notify(
  q: Query,
  uid: string,
  org: string,
  key: string,
  body: string,
  category: string,
) {
  await q(
    sql`INSERT INTO "Notification"(uid,org,key,body) SELECT ${uid},${org},${key},${body} WHERE NOT EXISTS(SELECT 1 FROM "UserPreference" WHERE uid=${uid} AND org=${org} AND NOT jsonb_exists(data,${category})) ON CONFLICT DO NOTHING RETURNING key`,
  );
}
function readNotes(q: Query, uid: string, org: string) {
  return q<{
    key: string;
    body: string;
    seen: boolean;
    stamp: string;
  }>(
    sql`SELECT key,body,seen,to_char(created,'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS stamp FROM "Notification" WHERE org=${org} AND uid=${uid} AND NOT archived AND release<=now() ORDER BY created DESC,key`,
  );
}

export async function notifications(q: Query, uid: string, workspace: unknown) {
  const org = z.uuid().parse(workspace);
  await authorize(q, uid, org, "read");
  const active=await q(sql`UPDATE "Membership" SET visited=now() WHERE org=${org} AND uid=${uid} AND active AND (visited IS NULL OR visited<now()-interval '5 minutes') RETURNING uid`)
  if(active.length)await log(q,uid,"member.active",org)
  return readNotes(q, uid, org);
}

export async function board(q: Query, uid: string, requested?: string) {
  const base = await dashboard(q, uid, requested);
  const { org, profile } = base;
  const today = localDay(profile.zone);
  const members = await q<{ uid: string; name: string; canReply?: boolean }>(
    sql`SELECT m.uid,(m.role<>'VIEWER') AS "canReply",coalesce(nullif(m.alias,''),nullif(o.data->>'fullName',''),u.email) as name FROM "Membership" m JOIN "User" u ON m.uid=u.id LEFT JOIN "Onboarding" o ON o.uid=m.uid WHERE m.org=${org} AND m.active ORDER BY name`,
  );
  const tasks = await q<Task>(
    sql`SELECT t.id,t.title,t.description,t.assignee,t.due,t.priority,t.done,t.version,t.contact,f.time FROM "Task" t LEFT JOIN "FollowUp" f ON f.org=t.org AND f.task=t.id WHERE t.org=${org} AND NOT coalesce(f.cancelled,false) AND (t.contact IS NULL OR ${base.role !== "AGENT"} OR t.assignee=${uid}) ORDER BY t.done,nullif(t.due,''),f.time,t.created DESC`,
  );
  const [prefs] = await q<{ data: typeof standard }>(
    sql`SELECT data FROM "DashboardPreference" WHERE uid=${uid} AND org=${org}`,
  );
  const [options] = await q<{ data: z.infer<typeof alerts> }>(
    sql`SELECT data FROM "UserPreference" WHERE uid=${uid} AND org=${org}`,
  );
  const enabled = options?.data ?? [...types];
  await q(
    sql`INSERT INTO "Notification"(uid,org,key,body,created) SELECT ${uid},org,'welcome','Welcome to Relay',completed FROM "Onboarding" WHERE uid=${uid} AND org=${org} AND completed IS NOT NULL UNION ALL SELECT ${uid},org,'workspace','Workspace created',created FROM "AuditLog" WHERE org=${org} AND uid=${uid} AND event='workspace_created' ON CONFLICT DO NOTHING RETURNING key`,
  );
  if (enabled.includes("Deadlines"))
    await q(
      sql`INSERT INTO "Notification"(uid,org,key,body) SELECT assignee,org,'due:'||id||':'||due,title||' is due '||due FROM "Task" WHERE assignee=${uid} AND org=${org} AND NOT done AND NOT EXISTS(SELECT 1 FROM "FollowUp" f WHERE f.org="Task".org AND f.task="Task".id) AND due BETWEEN ${today} AND ${shift(today, 1)} ON CONFLICT DO NOTHING RETURNING key`,
    );
  if (enabled.includes("Deadlines"))
    await q(sql`INSERT INTO "Notification"(uid,org,key,body)
 SELECT t.assignee,t.org,'follow:'||t.id,'Follow-up · '||t.title||' · '||t.due||' '||f.time FROM "Task" t JOIN "FollowUp" f ON t.org=f.org AND t.id=f.task WHERE t.org=${org} AND t.assignee=${uid} AND NOT t.done AND NOT f.cancelled AND f.reminder>=0 AND (nullif(t.due,'')||' '||f.time)::timestamp - f.reminder * interval '1 minute' <= (now() AT TIME ZONE ${profile.zone}) ON CONFLICT DO NOTHING RETURNING key`);
  const notes = await readNotes(q, uid, org);
  const [flags] = await q<{
    first: boolean;
    invited: boolean;
    connected: boolean;
    knowledge: boolean;
    automation: boolean;
  }>(
    sql`SELECT EXISTS(SELECT 1 FROM "Invitation" WHERE org=${org}) invited, count(*) FILTER(WHERE kind='create')>0 AS first,count(*) FILTER(WHERE kind='channel_connected')>0 AS connected,(EXISTS(SELECT 1 FROM "KnowledgeSource" WHERE org=${org} AND state='Ready') OR count(*) FILTER(WHERE kind='knowledge_added')>0) AS knowledge,count(*) FILTER(WHERE kind='automation_created')>0 AS automation FROM "Activity" WHERE org=${org}`,
  );
  const website = await q<Conversation>(
    sql`SELECT t.id,coalesce(c.data->>'name','Visitor '||upper(left(t.id,5))) AS name,
      'Website' AS channel,t.messages->-1->>'body' AS message,
      to_char(t.modified AT TIME ZONE 'UTC' AT TIME ZONE ${profile.zone},'YYYY-MM-DD') AS "date",
      extract(hour from t.modified AT TIME ZONE 'UTC' AT TIME ZONE ${profile.zone})::int AS "hour",
      coalesce((t.seen->>${uid}::text)::int,0)>=t.inbound AS "read", t.state='Bot' AS ai,
      0 AS seconds,-1 AS stage,0 AS value
      FROM "BotThread" t LEFT JOIN "Contact" c ON c.id=t.contact AND c.org=t.org AND (${base.role !== "AGENT"} OR c.owner=${uid})
      WHERE t.org=${org} AND (${base.role !== "AGENT"} OR t.assignee IS NULL OR t.assignee=${uid})
      ORDER BY t.modified DESC LIMIT 100`,
  );
  const records = await q<{ data: Conversation }>(
    sql`SELECT data FROM "Activity" WHERE org=${org} AND kind='conversation' ORDER BY created DESC`,
  );
  return {
    ...base,
    crm: await snapshot({
      q,
      org,
      uid,
      agent: base.role === "AGENT",
      zone: profile.zone,
    }),
    uid,
    today,
    members,
    tasks,
    notes,
    enabled,
    website,
    records: records.map((r) => r.data),
    prefs: prefs?.data ?? standard,
    checks: [
      !!base.name,
      !!profile.business,
      !!org,
      flags.first,
      flags.connected,
      flags.knowledge,
      flags.automation,
      flags.invited,
    ],
  };
}
export type Board = Awaited<ReturnType<typeof board>>;
export type Change = z.infer<typeof change>;
export async function mutate(
  db: Database,
  uid: string,
  workspace: unknown,
  input: unknown,
) {
  const org = z.uuid().parse(workspace),
    c = change.parse(input);
  return db.transaction(async (q) => {
    await authorize(q, uid, org, "read");
    if (c.kind==="layout"||c.kind==="alerts")await authorize(q,uid,org,"read","Preferences");
    if (c.kind === "layout")
      await q(
        sql`INSERT INTO "DashboardPreference"(org,uid,data) VALUES(${org},${uid},${JSON.stringify(c.layout)}::jsonb) ON CONFLICT(uid,org) DO UPDATE SET data=excluded.data RETURNING uid`,
      );
    else if (c.kind === "alerts")
      await q(
        sql`INSERT INTO "UserPreference"(org,uid,data) VALUES(${org},${uid},${JSON.stringify(c.alerts)}::jsonb) ON CONFLICT(uid,org) DO UPDATE SET data=excluded.data RETURNING uid`,
      );
    else if (c.kind === "read")
      await q(
        sql`UPDATE "Notification" SET seen=${c.seen} WHERE NOT archived AND release<=now() AND uid=${uid} AND org=${org} AND (${c.key ?? null}::text IS NULL OR key=${c.key ?? null}) RETURNING key`,
      );
    else if (c.kind !== "refresh") {
      const role = await authorize(q, uid, org, "reply","Tasks");
      const id = c.kind === "create" ? randomUUID() : c.id;
      const [old] = await q<Task>(
        sql`SELECT * FROM "Task" WHERE org=${org} AND id=${id} FOR UPDATE`,
      );
      if (c.kind !== "create" && (!old || old.version !== c.version))
        throw new Problem("Task changed. Refresh before editing.", 409);
      if (
        (old && old.assignee !== uid) ||
        (c.kind !== "delete" && c.task.assignee !== uid) ||
        (role === "AGENT" && c.kind === "delete")
      )
        await authorize(q, uid, org, "assign");
      if (old?.contact) {
        const [follow] = await q(
          sql`SELECT task FROM "FollowUp" WHERE org=${org} AND task=${id}`,
        );
        if (follow && (c.kind === "delete" || !c.task.due))
          throw new Problem(
            "Manage scheduled follow-ups from the contact profile.",
          );
        if (
          follow &&
          c.kind === "update" &&
          (old.due !== c.task.due ||
            old.assignee !== c.task.assignee ||
            old.done !== c.task.done)
        )
          await q(
            sql`DELETE FROM "Notification" WHERE org=${org} AND key=${"follow:" + id} RETURNING key`,
          );
        await event(
          q,
          org,
          uid,
          old.contact,
          (follow ? "Follow-up " : "Task ") +
            (c.kind === "delete"
              ? "deleted"
              : c.task.done && !old.done
                ? "completed"
                : !c.task.done && old.done
                  ? "reopened"
                  : "updated") +
            " · " +
            old.title,
        );
      }
      if (c.kind === "delete")
        await q(
          sql`DELETE FROM "Task" WHERE id=${id} AND org=${org} RETURNING id`,
        );
      else {
        const t = c.task;
        await authorize(q, t.assignee, org, "read");
        if (c.kind === "create")
          await q(
            sql`INSERT INTO "Task"(id,org,title,description,due,priority,assignee,done) VALUES(${id},${org},${t.title},${t.description},${t.due},${t.priority},${t.assignee},${t.done}) RETURNING id`,
          );
        else
          await q(
            sql`UPDATE "Task" SET title=${t.title},description=${t.description},due=${t.due},priority=${t.priority},assignee=${t.assignee},done=${t.done},version=version+1 WHERE id=${id} AND org=${org} RETURNING id`,
          );
        if(old?.assignee!==t.assignee)await log(q,uid,"assignment.task · "+id+" → "+t.assignee,org)
        if (old?.assignee !== t.assignee)
          await notify(
            q,
            t.assignee,
            org,
            "assigned:"+randomUUID(),
            "Assigned to you · " + t.title,
            "Assignments",
          );
        if (t.done && !old?.done)
          for (const person of new Set([uid, t.assignee]))
            await notify(
              q,
              person,
              org,
              "completed:"+randomUUID(),
              "Completed · " + t.title,
              "Completions",
            );
      }
      // Keep the original reminder's read state and creation time across content edits.
      if (old && old.due) {
        const key = "due:" + id + ":" + old.due;
        if (
          c.kind === "delete" ||
          old.due !== c.task.due ||
          old.assignee !== c.task.assignee ||
          old.done !== c.task.done
        ) {
          await q(
            sql`DELETE FROM "Notification" WHERE org=${org} AND uid=${old.assignee} AND key=${key} RETURNING key`,
          );
        } else if (old.title !== c.task.title) {
          await q(
            sql`UPDATE "Notification" SET body=${c.task.title + " is due " + old.due} WHERE org=${org} AND uid=${old.assignee} AND key=${key} RETURNING key`,
          );
        }
      }
      await q(
        sql`INSERT INTO "Activity"(org,id,kind,data) VALUES(${org},${randomUUID()},${c.kind},${JSON.stringify({ id, uid, done: c.kind === "delete" ? null : c.task.done })}::jsonb) RETURNING id`,
      );
    }
    return board(q, uid, org);
  });
}
