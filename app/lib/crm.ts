import {log} from "./auth"
import { randomUUID as uuid } from "node:crypto";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { sql, type Database, type Query } from "./db";
import { Problem } from "./auth";
import { authorize } from "./workspace";
import {
  lead,
  details,
  filters,
  sale,
  ratings,
  score,
  normalize,
  blank,
  type Details,
  type Person,
  type Deal,
  type Stage,
} from "./crm-model";
import { scope, list, profile, askCrm, type Scope } from "./crm-read";
const id = z.uuid(),
  version = z.int().min(0),
  name = z.string().trim().min(1).max(100),
  body = z.string().trim().min(1).max(3000);
const ref = z.object({ id, version });
const conflict = () =>
  new Problem("This record has changed. Refresh and try again.", 409);
export async function event(
  q: Query,
  org: string,
  uid: string,
  contact: string,
  text: string,
) {
  await q(
    sql`INSERT INTO "CrmEvent"(org,id,actor,contact,body) VALUES(${org},${uuid()},${uid},${contact},${text}) RETURNING id`,
  );
  await q(
    sql`UPDATE "Contact" SET modified=now() WHERE org=${org} AND id=${contact} RETURNING id`,
  );
}
export async function crm(
  db: Database,
  uid: string,
  workspace: unknown,
  raw: unknown,
) {
  const org = id.parse(workspace),
    a = z.record(z.string(), z.unknown()).parse(raw),
    kind = name.parse(a.kind);
  const role = await authorize(db.query, uid, org, "read");
  const [biz] = await db.query<{ zone: string }>(
    sql`SELECT data->>'zone' AS zone FROM "BusinessProfile" WHERE org=${org}`,
  );
  if (!biz) throw new Problem("Workspace unavailable", 403);
  const read = {
    org,
    uid,
    q: db.query,
    zone: biz.zone,
    agent: role === "AGENT",
  };
  if (kind === "list" || kind === "export")
    return list(read, a, kind === "export");
  if (kind === "profile") return profile(read, id.parse(a.id));
  if (kind === "ask")
    return {
      answer: await askCrm(read, z.string().max(240).parse(a.question)),
    };
  if (role === "VIEWER") throw new Problem("Read-only workspace access.", 403);
  return db.transaction(async (q) => {
    const [config] = await q<{
      version: number;
      weights: number[];
      cursor: number;
    }>(sql`SELECT * FROM "CrmConfig" WHERE org=${org} FOR UPDATE`);
    if (!config) throw new Problem("CRM not initialised.");
    const live = await authorize(q, uid, org, "reply","CRM");
    if (live !== role) throw conflict();
    const s: Scope = { ...read, q };
    const manage = () => authorize(q, uid, org, "manage");
    const assign = () => authorize(q, uid, org, "assign");
    const stages = await q<Stage>(
      sql`SELECT id,name,position FROM "PipelineStage" WHERE org=${org} ORDER BY position`,
    );
    function stage(v: string) {
      const st = stages.find((x) => x.id === v);
      if (!st) throw new Problem("Select a valid stage.");
      return st;
    }
    async function member(v: string | null) {
      if (s.agent && v !== uid)
        throw new Problem("Only your assigned leads are available.", 403);
      if (v) await authorize(q, v, org, "read");
    }
    async function get(v: unknown) {
      const r = ref.parse(v);
      const [row] = await q<Person>(
        sql`SELECT c.* FROM "CrmRows" c WHERE ${scope(s)} AND c.id=${r.id}`,
      );
      if (!row) throw new Problem("Contact unavailable", 404);
      if (row.version !== r.version) throw conflict();
      return row;
    }
    async function record(contact: string, text: string) {
      await event(q, org, uid, contact, text);
    }
    async function touch(contact: string) {
      await q(
        sql`UPDATE "Contact" SET version=version+1,modified=now() WHERE org=${org} AND id=${contact} RETURNING id`,
      );
    }
    async function note(contact: string, text: string) {
      await q(
        sql`INSERT INTO "Note"(org,contact,id,actor,body) VALUES(${org},${contact},${uuid()},${uid},${text}) RETURNING id`,
      );
      await record(contact, "Note · " + text.slice(0, 160));
    }
    async function assignment(
      contact: string,
      prev: string | null,
      next: string | null,
    ) {
      if (prev === next) return;
      await log(q,uid,"assignment.lead · "+contact+" → "+(next||"unassigned"),org)
      await member(next);
      await q(
        sql`INSERT INTO "AssignmentHistory"(org,id,actor,contact,previous,assigned) VALUES(${org},${uuid()},${uid},${contact},${prev},${next}) RETURNING id`,
      );
      const key = "lead:" + contact;
      await q(
        sql`DELETE FROM "Notification" WHERE org=${org} AND key=${key} RETURNING key`,
      );
      if (next)
        await q(
          sql`INSERT INTO "Notification"(org,uid,key,body) SELECT org,${next},${key},'Lead assigned · '||(data->>'name') FROM "Contact" WHERE org=${org} AND id=${contact} AND NOT EXISTS(SELECT 1 FROM "UserPreference" WHERE org=${org} AND uid=${next} AND NOT jsonb_exists(data,'Assignments')) ON CONFLICT DO NOTHING RETURNING key`,
        );
      const [p] = await q<{ name: string }>(
        sql`SELECT data->>'fullName' name FROM "Onboarding" WHERE uid=${next}`,
      );
      await record(
        contact,
        next
          ? "Assigned to " + (p?.name || "workspace member")
          : "Moved to unassigned queue",
      );
    }
    async function rescore(contact: string, f: number[], weights: number[]) {
      const n = score(f, weights);
      await q(
        sql`UPDATE "Lead" SET factors=${JSON.stringify(f)}::jsonb,score=${n}::int WHERE org=${org} AND contact=${contact} RETURNING contact`,
      );
      await q(
        sql`INSERT INTO "LeadScore"(org,contact,actor,id,score,breakdown) VALUES(${org},${contact},${uid},${uuid()},${n}::int,${JSON.stringify({ factors: f, weights })}::jsonb) RETURNING id`,
      );
      await record(contact, "Rule-based score · " + n + "/100");
    }
    async function dictionary(d: Details) {
      for (const [table, values] of [
        [sql`"Company"`, [d.company]],
        [sql`"LeadSource"`, [d.source]],
        [sql`"Tag"`, d.tags],
      ] as const) {
        const v = values.filter(Boolean);
        if (v.length)
          await q(
            sql`INSERT INTO ${table}(org,name) VALUES ${Prisma.join(v.map((t) => sql`(${org},${t})`))} ON CONFLICT DO NOTHING RETURNING name`,
          );
      }
    }
    async function duplicate(d: Details, except = "") {
      const em = d.email.toLowerCase(),
        ph = normalize(d.phone);
      const [match] = await q(
        sql`SELECT id FROM "Contact" WHERE org=${org} AND merged IS NULL AND id<>${except} AND ((email<>'' AND email=${em}) OR (phone<>'' AND phone=${ph})) LIMIT 1`,
      );
      return !!match;
    }
    async function write(
      l: z.infer<typeof lead>,
      old?: Person,
      photo?: string,
    ) {
      const { data: d, owner, stage: st, status, factors } = l;
      stage(st);
      await member(owner);
      const key = old?.id ?? uuid();
      await dictionary(d);
      if (old) {
        await q(
          sql`UPDATE "Contact" SET data=${JSON.stringify(d)}::jsonb,photo=coalesce(${photo ?? null},photo),email=${d.email.toLowerCase()},phone=${normalize(d.phone)},owner=${owner},version=version+1 WHERE org=${org} AND id=${key} RETURNING id`,
        );
        await q(
          sql`UPDATE "Lead" SET stage=${st},status=${status} WHERE org=${org} AND contact=${key} RETURNING contact`,
        );
        await record(key, "Contact updated · " + d.name);
        if (old.stage !== st)
          await record(key, old.stageName + " → " + stage(st).name);
      } else {
        await q(
          sql`INSERT INTO "Contact"(id,org,data,photo,email,phone,owner) VALUES(${key},${org},${JSON.stringify(d)}::jsonb,${photo ?? ""},${d.email.toLowerCase()},${normalize(d.phone)},${owner}) RETURNING id`,
        );
        await q(
          sql`INSERT INTO "Lead"(org,contact,stage,status,factors,score) VALUES(${org},${key},${st},${status},'[]'::jsonb,0) RETURNING contact`,
        );
        await record(key, "Contact created · " + d.name);
      }
      if (!old || JSON.stringify(old.factors) !== JSON.stringify(factors))
        await rescore(key, factors, config.weights);
      await assignment(key, old?.owner ?? null, owner);
      return key;
    }
    if (kind === "save") {
      const old = a.id ? await get(a) : undefined;
      const l = lead.parse(a);
      if (
        (!old ||
          old.email !== l.data.email.toLowerCase() ||
          old.phone !== normalize(l.data.phone)) &&
        (await duplicate(l.data, old?.id)) &&
        !(a.confirmDuplicate === true && !s.agent)
      )
        throw new Problem(
          "Duplicate email or phone. Review existing contacts first.",
          409,
        );
      const photo = z
        .string()
        .max(150000)
        .regex(/^$|^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/)
        .optional()
        .parse(a.photo);
      const key = await write(l, old, photo);
      if (a.note) await note(key, body.parse(a.note));
      return { id: key };
    }
    if (kind === "view") {
      const label = name.parse(a.name);
      if (a.remove === true)
        await q(
          sql`DELETE FROM "SavedFilter" WHERE org=${org} AND uid=${uid} AND name=${label} RETURNING name`,
        );
      else
        await q(
          sql`INSERT INTO "SavedFilter"(org,uid,name,data) VALUES(${org},${uid},${label},${JSON.stringify(filters.parse(a.filter))}::jsonb) ON CONFLICT(org,uid,name) DO UPDATE SET data=excluded.data RETURNING name`,
        );
      return {};
    }
    if (kind === "settings") {
      await manage();
      if (config.version !== version.parse(a.version)) throw conflict();
      if (a.weights) {
        const weights = ratings.parse(a.weights);
        if (weights.reduce((n, x) => n + x, 0) !== 100)
          throw new Problem("Weights must total 100.");
        await q(
          sql`UPDATE "CrmConfig" SET weights=${JSON.stringify(weights)}::jsonb WHERE org=${org} RETURNING org`,
        );
        await q(
          sql`UPDATE "Lead" SET score=round((SELECT sum(v::numeric * (${JSON.stringify(weights)}::jsonb->>((i-1)::int))::numeric)/100 FROM jsonb_array_elements_text(factors) WITH ORDINALITY x(v,i)))::int WHERE org=${org} RETURNING score`,
        );
        await q(
          sql`INSERT INTO "LeadScore"(org,id,contact,actor,score,breakdown) SELECT org,gen_random_uuid()::text,contact,${uid},score,jsonb_build_object('weights',${JSON.stringify(weights)}::jsonb,'factors',factors) FROM "Lead" WHERE org=${org} RETURNING id`,
        );
        await q(
          sql`INSERT INTO "CrmEvent"(org,id,contact,actor,body) SELECT org,gen_random_uuid()::text,contact,${uid},'Scoring rules updated · '||score||'/100' FROM "Lead" WHERE org=${org} RETURNING id`,
        );
      }
      if (a.fields)
        for (const field of z
          .array(z.string().regex(/^[\p{L}\d][\p{L}\d _-]{0,59}$/u))
          .max(50)
          .parse(a.fields))
          await q(
            sql`INSERT INTO "CustomField"(org,name) VALUES(${org},${field}) ON CONFLICT DO NOTHING RETURNING name`,
          );
      if (a.stages) {
        const next = z
          .array(z.object({ id: z.string().min(1).max(50), name }))
          .min(7)
          .max(25)
          .parse(a.stages);
        if (
          new Set(next.map((x) => x.id)).size !== next.length ||
          new Set(next.map((x) => x.name.toLowerCase())).size !== next.length
        )
          throw new Problem("Stage names must be distinct.");
        for (const st of stages)
          if (!next.some((v) => v.id === st.id)) {
            if (!id.safeParse(st.id).success || a.confirm !== true)
              throw new Problem(
                "Default stages are protected. Confirm custom stage removal.",
              );
            const removed = await q(
              sql`DELETE FROM "PipelineStage" WHERE org=${org} AND id=${st.id} AND NOT EXISTS(SELECT 1 FROM "Lead" WHERE org=${org} AND stage=${st.id}) AND NOT EXISTS(SELECT 1 FROM "Deal" WHERE org=${org} AND stage=${st.id}) RETURNING id`,
            );
            if (!removed.length)
              throw new Problem(
                "Move linked leads and deals before deleting this stage.",
              );
          }
        await q(
          sql`UPDATE "PipelineStage" SET name=gen_random_uuid()::text WHERE org=${org} RETURNING id`,
        );
        for (const [i, x] of next.entries()) {
          if (!stages.some((t) => t.id === x.id)) id.parse(x.id);
          await q(
            sql`INSERT INTO "PipelineStage"(org,id,name,position) VALUES(${org},${x.id},${x.name},${i}::int) ON CONFLICT(org,id) DO UPDATE SET name=excluded.name,position=excluded.position RETURNING id`,
          );
        }
      }
      await q(
        sql`UPDATE "CrmConfig" SET version=version+1 WHERE org=${org} RETURNING org`,
      );
      return {};
    }

    if (kind === "import" || kind === "preview") {
      await assign();
      const rows = z.array(z.unknown()).min(1).max(100).parse(a.rows),
        seen = new Set<string>();
      const errors: { row: number; reason: string }[] = [];
      for (const [i, row] of rows.entries()) {
        const parsed = details.safeParse({
          ...blank,
          ...z.record(z.string(), z.unknown()).parse(row),
        });
        if (!parsed.success) {
          errors.push({
            row: i + 2,
            reason: parsed.error.issues
              .map((x) => x.path.join(".") + " · " + x.message)
              .join("; "),
          });
          continue;
        }
        const d = parsed.data;
        const keys = [d.email.toLowerCase(), normalize(d.phone)].filter(
          Boolean,
        );
        if (keys.some((k) => seen.has(k)) || (await duplicate(d))) {
          errors.push({ row: i + 2, reason: "Duplicate email or phone" });
          continue;
        }
        keys.forEach((k) => seen.add(k));
        if (kind === "import")
          await write({
            data: d,
            owner: null,
            stage: "new",
            status: "Open",
            factors: [0, 0, 0, 0, 0, 0],
          });
      }
      const accepted = rows.length - errors.length;
      if (kind === "import")
        await q(
          sql`INSERT INTO "ImportHistory"(org,id,actor,accepted,rejected) VALUES(${org},${uuid()},${uid},${accepted}::int,${errors.length}::int) RETURNING id`,
        );
      return { accepted, errors };
    }
    if (kind === "bulk") {
      const operation = z
        .enum(["tag", "assign", "round", "archive", "restore"])
        .parse(a.operation);
      const items = z.array(ref).min(1).max(100).parse(a.items);
      if (operation === "assign" || operation === "round") await assign();
      const reps =
        operation === "round"
          ? await q<{ uid: string }>(
              sql`SELECT uid FROM "Membership" WHERE org=${org} AND active AND available AND NOT ('CRM'=ANY(denied)) AND role<>'VIEWER' ORDER BY CASE WHEN role='AGENT' THEN 0 ELSE 1 END,uid`,
            )
          : [];
      if(operation==="round"&&!reps.length)throw new Problem("No available representatives.");let cursor = config.cursor;
      for (const item of items) {
        const old = await get(item);
        if (operation === "tag") {
          const tag = name.parse(a.value);
          const tags = z
            .array(name)
            .max(40)
            .parse([...new Set([...old.data.tags, tag])]);
          await q(
            sql`INSERT INTO "Tag"(org,name) VALUES(${org},${tag}) ON CONFLICT DO NOTHING RETURNING name`,
          );
          await q(
            sql`UPDATE "Contact" SET data=jsonb_set(data,'{tags}',${JSON.stringify(tags)}::jsonb) WHERE org=${org} AND id=${old.id} RETURNING id`,
          );
          await record(old.id, "Tag added · " + tag);
        } else if (operation === "archive" || operation === "restore") {
          await q(
            sql`UPDATE "Contact" SET archived=${operation === "archive"} WHERE org=${org} AND id=${old.id} RETURNING id`,
          );
          await record(
            old.id,
            operation === "archive" ? "Contact archived" : "Contact restored",
          );
        } else {
          const owner =
            operation === "round"
              ? reps[cursor++ % reps.length].uid
              : id.nullable().parse(a.value);
          await member(owner);
          await q(
            sql`UPDATE "Contact" SET owner=${owner} WHERE org=${org} AND id=${old.id} RETURNING id`,
          );
          await assignment(old.id, old.owner, owner);
        }
        await touch(old.id);
      }
      if (cursor !== config.cursor)
        await q(
          sql`UPDATE "CrmConfig" SET cursor=${cursor}::int WHERE org=${org} RETURNING org`,
        );
      return {};
    }
    const c = await get(a),
      contact = c.id;
    if (kind === "merge") {
      await manage();
      const second = await get(a.secondary);
      if (
        a.confirm !== true ||
        second.id === contact ||
        !(
          (c.email && c.email === second.email) ||
          (c.phone && c.phone === second.phone)
        )
      )
        throw new Problem("Confirm two matching contacts.");
      const data = {
        ...second.data,
        ...Object.fromEntries(Object.entries(c.data).filter(([, v]) => !!v)),
        tags: [...new Set([...second.data.tags, ...c.data.tags])],
        custom: { ...second.data.custom, ...c.data.custom },
      };
      if (second.data.consent === "Declined") data.consent = "Declined";
      if (second.data.preference === "Do not contact")
        data.preference = "Do not contact";
      await write({ ...c, data: details.parse(data) }, c);
      for (const table of [
        sql`"Deal"`,
        sql`"Note"`,
        sql`"CrmEvent"`,
        sql`"AssignmentHistory"`,
        sql`"LeadScore"`,
        sql`"Task"`,
        sql`"FollowUp"`,
        sql`"BotThread"`,
      ])
        await q(
          sql`UPDATE ${table} SET contact=${contact} WHERE org=${org} AND contact=${second.id} RETURNING contact`,
        );
      await q(
        sql`UPDATE "Activity" SET data=jsonb_set(data,'{contact}',to_jsonb(${contact}::text)) WHERE org=${org} AND data->>'contact'=${second.id} RETURNING id`,
      );
      await q(
        sql`UPDATE "Contact" SET archived=true,merged=${contact},version=version+1 WHERE org=${org} AND id=${second.id} RETURNING id`,
      );
      await q(
        sql`DELETE FROM "Notification" WHERE org=${org} AND key=${"lead:" + second.id} RETURNING key`,
      );
      await record(
        contact,
        "Merged duplicate · " + second.data.name + " · " + second.id,
      );
      return { id: contact };
    }
    if (kind === "note") await note(contact, body.parse(a.text));
    else if (kind === "deal") {
      const d = sale.parse(a.deal),
        st = stage(d.stage);
      await member(d.owner);
      if (st.id === "lost" && !d.reason)
        throw new Problem("Provide the lost reason.");
      const probability =
        st.id === "won" ? 100 : st.id === "lost" ? 0 : d.probability;
      const reason = st.id === "lost" ? d.reason : "";
      if (a.dealId) {
        const key = id.parse(a.dealId),
          v = version.parse(a.dealVersion);
        const [old] = await q<Deal>(
          sql`SELECT * FROM "Deal" WHERE org=${org} AND contact=${contact} AND id=${key} AND version=${v}::int FOR UPDATE`,
        );
        if (!old) throw conflict();
        if (s.agent && old.owner !== uid)
          throw new Problem("Deal access denied", 403);
        await q(
          sql`UPDATE "Deal" SET name=${d.name},amount=${d.amount}::int,owner=${d.owner},stage=${d.stage},closing=${d.closing},probability=${probability}::int,reason=${reason},version=version+1,modified=now() WHERE org=${org} AND id=${key} RETURNING id`,
        );
        await record(
          contact,
          "Deal · " +
            d.name +
            " · " +
            stage(old.stage).name +
            " → " +
            st.name +
            (reason ? " · " + reason : "") +
            (old.owner !== d.owner ? " · owner changed" : ""),
        );
      } else {
        await q(
          sql`INSERT INTO "Deal"(org,id,contact,name,amount,owner,stage,closing,probability,reason) VALUES(${org},${uuid()},${contact},${d.name},${d.amount}::int,${d.owner},${d.stage},${d.closing},${probability}::int,${reason}) RETURNING id`,
        );
        await record(
          contact,
          "Deal created · " +
            d.name +
            " · " +
            st.name +
            (reason ? " · " + reason : ""),
        );
      }
      await q(
        sql`UPDATE "Lead" SET stage=(SELECT stage FROM "Deal" WHERE org=${org} AND contact=${contact} ORDER BY (stage='won') DESC,(stage='lost'),modified DESC LIMIT 1) WHERE org=${org} AND contact=${contact} RETURNING contact`,
      );
    } else if (kind === "task" || kind === "follow") {
      await authorize(q,uid,org,"reply","Tasks");
      const t = z
        .object({
          title: name,
          description: z.string().max(3000),
          due: z.iso.date(),
          assignee: id,
          time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
          reminder: z.int().refine((n) => [-1, 0, 15, 60, 1440].includes(n)),
          state: z.enum(["Open", "Complete", "Cancel"]),
        })
        .parse(a.task);
      await member(t.assignee);
      const key = a.taskId ? id.parse(a.taskId) : uuid();
      const done = t.state !== "Open";
      if (a.taskId) {
        const v = version.parse(a.taskVersion);
        const [old] = await q<{
          assignee: string;
          due: string;
          done: boolean;
          time: string;
          reminder: number;
        }>(
          sql`SELECT t.assignee,t.due,t.done,f.time,f.reminder FROM "Task" t JOIN "FollowUp" f ON f.org=t.org AND f.task=t.id WHERE t.org=${org} AND t.contact=${contact} AND t.id=${key} AND t.version=${v}::int FOR UPDATE`,
        );
        if (!old || kind !== "follow") throw conflict();
        if (s.agent && old.assignee !== uid)
          throw new Problem("Assignment denied", 403);
        await q(
          sql`UPDATE "Task" SET title=${t.title},description=${t.description},due=${t.due},assignee=${t.assignee},done=${done},version=version+1 WHERE org=${org} AND id=${key} RETURNING id`,
        );
        if (
          old.due !== t.due ||
          old.time !== t.time ||
          old.done !== done ||
          old.assignee !== t.assignee ||
          old.reminder !== t.reminder
        )
          await q(
            sql`DELETE FROM "Notification" WHERE org=${org} AND key=${"follow:" + key} RETURNING key`,
          );
      } else
        await q(
          sql`INSERT INTO "Task"(id,org,contact,title,description,due,assignee,done,priority) VALUES(${key},${org},${contact},${t.title},${t.description},${t.due},${t.assignee},${done},'Normal') RETURNING id`,
        );
      if (kind === "follow")
        await q(
          sql`INSERT INTO "FollowUp"(org,contact,task,time,reminder,cancelled) VALUES(${org},${contact},${key},${t.time},${t.reminder}::int,${t.state === "Cancel"}) ON CONFLICT(org,task) DO UPDATE SET time=excluded.time,reminder=excluded.reminder,cancelled=excluded.cancelled RETURNING task`,
        );
      await record(
        contact,
        (kind === "task"
          ? "Task created · " + t.title
          : "Follow-up " +
            (done
              ? t.state === "Cancel"
                ? "cancelled"
                : "completed"
              : a.taskId
                ? "rescheduled"
                : "scheduled")) +
          " · " +
          t.due +
          " " +
          (kind === "follow" ? t.time : ""),
      );
      await q(
        sql`INSERT INTO "Activity"(id,org,kind,data) VALUES(${uuid()},${org},${a.taskId ? "update" : "create"},${JSON.stringify({ contact, id: key, uid })}::jsonb) RETURNING id`,
      );
      if (!done)
        await q(
          sql`INSERT INTO "Notification"(org,uid,key,body) SELECT ${org},${t.assignee},${"assigned:" + key},"Task".title||' assigned to you' FROM "Task" WHERE id=${key} AND org=${org} AND NOT EXISTS(SELECT 1 FROM "UserPreference" WHERE org=${org} AND uid=${t.assignee} AND NOT jsonb_exists(data,'Assignments')) ON CONFLICT DO NOTHING RETURNING key`,
        );
    } else throw new Problem("Unknown CRM action.");
    await touch(contact);
    return { id: contact };
  });
}
