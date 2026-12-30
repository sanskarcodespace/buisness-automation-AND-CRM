import { Prisma } from "@prisma/client";
import { z } from "zod";
import { type Query, sql } from "./db";
import { Problem } from "./auth";
import { localDay, shift } from "./board-model";
import {
  filters,
  normalize,
  initial,
  type Field,
  type Person,
  type Deal,
  type Snapshot,
  type Stage,
  type Result,
} from "./crm-model";
export type Scope = {
  q: Query;
  org: string;
  uid: string;
  agent: boolean;
  zone: string;
};
export const scope = ({ org, agent, uid }: Scope) =>
  sql`c.org=${org} AND (${!agent} OR c.owner=${uid})`;
const dateIn = (col: Prisma.Sql, zone: string) =>
  sql`(${col} AT TIME ZONE 'UTC' AT TIME ZONE ${zone})`;
export const refs = sql`c.id,c.email,c.phone,c.owner,c.archived,c.version,c.data,c.created AT TIME ZONE 'UTC' AS created,c.modified AT TIME ZONE 'UTC' AS modified,c.score,c.status,c.stage,c.factors,c."stageName",c.amount,c."nextDate",c.won,c.wins,c.losses,c.opened,c.qualified`;
export async function list(s: Scope, raw: unknown, download = false) {
  const { q, org, uid, zone } = s;
  const {
    filter: f,
    page,
    size,
    pipeline,
  } = z
    .object({
      filter: filters.default(initial),
      page: z.int().min(0).max(100000).default(0),
      size: z.int().min(1).max(100).default(25),
      pipeline: z.boolean().default(false),
    })
    .parse(raw);
  const cols: Record<Field, Prisma.Sql> = {
    name: sql`c.data->>'name'`,
    phone: sql`c.phone`,
    email: sql`c.email`,
    company: sql`c.data->>'company'`,
    source: sql`c.data->>'source'`,
    stage: sql`c."stageName"`,
    score: sql`c.score`,
    tags: sql`c.data->>'tags'`,
    owner: sql`coalesce(nullif(o.data->>'fullName',''),u.email,'Unassigned')`,
    location: sql`c.data->>'location'`,
    amount: sql`c.amount`,
    status: sql`c.status`,
    created: sql`${dateIn(sql`c.created`, zone)}::date`,
    modified: sql`${dateIn(sql`c.modified`, zone)}::date`,
    nextDate: sql`c."nextDate"`,
    wins: sql`c.wins`,
    losses: sql`c.losses`,
  };
  const rules = f.rules
    .filter((r) => r.value.trim())
    .map(({ field, op, value }) => {
      const col = cols[field],
        num = ["amount", "score", "wins", "losses"].includes(field);
      const x = num ? sql`${col}` : sql`lower((${col})::text)`;
      const v = num ? Number(value) : value.toLowerCase();
      if (num && !Number.isFinite(v))
        throw new Problem("Enter a valid numeric filter.");
      if (op === "is" && field === "tags")
        return sql`jsonb_exists(c.data->'tags',${value})`;
      return op === "contains"
        ? sql`strpos(lower((${col})::text),${value.toLowerCase()})>0`
        : op === "is"
          ? sql`${x}=${v}`
          : op === "≥"
            ? sql`${x}>=${v}`
            : sql`${x}<=${v}`;
    });
  const search = f.search.toLowerCase().trim();
  const where = sql`FROM "CrmRows" c LEFT JOIN "User" u ON u.id=c.owner LEFT JOIN "Onboarding" o ON o.uid=c.owner WHERE ${scope(s)} AND c.archived=${f.archived} AND ${rules.length ? sql`(${Prisma.join(rules, f.join === "OR" ? " OR " : " AND ")})` : sql`true`} AND (${!search} OR EXISTS(SELECT 1 FROM jsonb_each_text(c.data - 'custom'::text) f WHERE strpos(lower(f.value),${search})>0)
    OR EXISTS(SELECT 1 FROM jsonb_each_text(c.data->'custom') f WHERE strpos(lower(f.value),${search})>0) OR strpos(c.phone,${normalize(search) || "!"})>0 OR strpos(lower(${cols.owner}),${search})>0 OR EXISTS(SELECT 1 FROM "Deal" d WHERE d.org=c.org AND d.contact=c.id AND strpos(lower(d.name),${search})>0))`;
  const order = Prisma.join([
    ...f.sort.map(
      (r) =>
        sql`${r.field === "created" ? sql`c.created` : r.field === "modified" ? sql`c.modified` : cols[r.field]} ${r.desc ? sql`DESC` : sql`ASC`} NULLS LAST`,
    ),
    sql`c.id`,
  ]);
  const [{ count }] = await q<{ count: number }>(
    sql`SELECT count(*)::int AS count ${where}`,
  );
  const rows = await q<Person>(
    sql`SELECT ${refs} ${where} ORDER BY ${order} LIMIT ${size}::int OFFSET ${page * size}::int`,
  );
  if (download) return { rows, count };
  const stages = await q<Stage>(
    sql`SELECT id,name,position FROM "PipelineStage" WHERE org=${org} ORDER BY position,id`,
  );
  const [config] = await q<Result["config"]>(
    sql`SELECT weights,version FROM "CrmConfig" WHERE org=${org}`,
  );
  const fields = (
    await q<{ name: string }>(
      sql`SELECT name FROM "CustomField" WHERE org=${org} ORDER BY name`,
    )
  ).map((r) => r.name);
  const views = await q<Result["views"][number]>(
    sql`SELECT name,data FROM "SavedFilter" WHERE org=${org} AND uid=${uid} ORDER BY name`,
  );
  const imports = await q(
    sql`SELECT accepted,rejected,created AT TIME ZONE 'UTC' AS created FROM "ImportHistory" WHERE org=${org} AND actor=${uid} ORDER BY created DESC LIMIT 5`,
  );
  const deals = pipeline
    ? await q<Deal & { total: number }>(
        sql`SELECT d.*,c.data->>'name' customer,count(*) over()::int total FROM "Deal" d JOIN "Contact" c ON c.id=d.contact AND c.org=d.org WHERE ${scope(s)} AND NOT c.archived AND c.merged IS NULL AND (${!search} OR strpos(lower(d.name||' '||(c.data->>'name')),${search})>0) ORDER BY d.modified DESC,d.id LIMIT ${size}::int OFFSET ${page * size}::int`,
      )
    : [];
  return {
    rows,
    count,
    stages,
    config,
    views,
    fields,
    deals,
    dealCount: deals[0]?.total ?? 0,
    imports,
  };
}
export async function profile(s: Scope, id: string) {
  const { q, org } = s;
  const [item] = await q<Person & { photo: string }>(
    sql`SELECT ${refs},p.photo FROM "CrmRows" c JOIN "Contact" p ON p.id=c.id AND p.org=c.org WHERE ${scope(s)} AND c.id=${id}`,
  );
  if (!item) throw new Problem("Contact unavailable", 404);
  const duplicates = await q<Person>(
    sql`SELECT ${refs} FROM "CrmRows" c WHERE ${scope(s)} AND c.id<>${id} AND ((c.email<>'' AND c.email=${item.data.email.toLowerCase()}) OR (c.phone<>'' AND c.phone=${normalize(item.data.phone)})) LIMIT 10`,
  );
  const events = await q(
    sql`SELECT e.created AT TIME ZONE 'UTC' AS created,e.body,coalesce(o.data->>'fullName',u.email,'Former member') actor FROM "CrmEvent" e LEFT JOIN "User" u ON e.actor=u.id LEFT JOIN "Onboarding" o ON o.uid=e.actor WHERE e.org=${org} AND e.contact=${id} ORDER BY e.created DESC`,
  );
  const notes = await q(
    sql`SELECT body,created AT TIME ZONE 'UTC' AS created FROM "Note" WHERE org=${org} AND contact=${id} ORDER BY created DESC`,
  );
  const deals = await q(
    sql`SELECT * FROM "Deal" WHERE org=${org} AND contact=${id} ORDER BY modified DESC`,
  );
  const follow = await q(
    sql`SELECT f.*,t.due,t.description,t.assignee,t.done,t.version FROM "FollowUp" f JOIN "Task" t ON t.id=f.task AND t.org=f.org WHERE f.org=${org} AND f.contact=${id} ORDER BY t.due,f.time`,
  );
  const history = await q(
    sql`SELECT score,created AT TIME ZONE 'UTC' AS created,breakdown FROM "LeadScore" WHERE org=${org} AND contact=${id} ORDER BY created DESC`,
  );
  const communications = await q(
    sql`SELECT data->>'message' message,data->>'channel' channel,data->>'date' date FROM "Activity" WHERE org=${org} AND kind='conversation' AND data->>'contact'=${id} UNION ALL SELECT m->>'body','Website',coalesce(m->>'at',to_char(t.modified,'YYYY-MM-DD"T"HH24:MI:SS"Z"')) FROM "BotThread" t CROSS JOIN LATERAL jsonb_array_elements(t.messages) AS m WHERE t.org=${org} AND t.contact=${id} AND (${!s.agent} OR t.assignee IS NULL OR t.assignee=${s.uid}) ORDER BY date DESC`,
  );
  return {
    ...item,
    events,
    notes,
    deals,
    follow,
    history,
    communications,
    duplicates,
  };
}
export async function snapshot(s: Scope) {
  const { q, org, zone } = s;
  const dt = dateIn(sql`c.created`, zone);
  const cohorts = await q<Snapshot>(
    sql`SELECT to_char(${dt},'YYYY-MM-DD') AS "date",extract(hour FROM ${dt})::int AS "hour",c.owner,coalesce(nullif(c.data->>'source',''),'Unspecified') source,c.stage,c."stageName",c.qualified,sum(c.won)::float8 won,sum(c.opened)::float8 opened,count(*) FILTER(WHERE c.wins>0 OR c.stage='won')::int wins,sum(c.amount)::float8 amount,count(*)::int count FROM "CrmRows" c WHERE ${scope(s)} AND NOT c.archived GROUP BY 1,2,3,4,5,6,7`,
  );
  const recent = await q<{
    id: string;
    name: string;
    body: string;
    created: string;
  }>(
    sql`SELECT c.id,c.data->>'name' name,e.body,e.created AT TIME ZONE 'UTC' AS created FROM "CrmEvent" e JOIN "Contact" c ON c.org=e.org AND c.id=e.contact WHERE ${scope(s)} AND c.merged IS NULL ORDER BY e.created DESC LIMIT 6`,
  );
  const upcoming = await q<{
    id: string;
    name: string;
    due: string;
    time: string;
  }>(
    sql`SELECT c.id,c.data->>'name' name,t.due,f.time FROM "FollowUp" f JOIN "Task" t ON t.org=f.org AND t.id=f.task JOIN "Contact" c ON c.org=f.org AND c.id=f.contact WHERE ${scope(s)} AND NOT c.archived AND NOT t.done AND NOT f.cancelled ORDER BY t.due,f.time LIMIT 8`,
  );
  return { cohorts, recent, upcoming };
}
export async function askCrm(s: Scope, input: string) {
  const t = input.trim().toLowerCase(),
    today = localDay(s.zone),
    end = shift(today, (7 - new Date(today).getUTCDay()) % 7);
  const from = sql`FROM "CrmRows" c WHERE ${scope(s)} AND NOT c.archived`;
  let where: Prisma.Sql;
  const price = t.match(
    /(?:above|over|more than)\s*₹?\s*([\d,.]+)\s*(lakh|lac|crore|cr)?/,
  );
  const city = t.match(
    /(?:interested in|property in|customers in)\s+([^?]+)\??$/,
  );
  if (/won revenue|revenue won/.test(t)) {
    const [r] = await s.q<{ n: number }>(
      sql`SELECT coalesce(sum(c.won),0)::float8 n ${from}`,
    );
    return "Total won revenue · ₹" + r.n.toLocaleString("en-IN");
  }
  if (price || /closing this week/.test(t)) {
    const amount = price
      ? Number(price[1].replaceAll(",", "")) *
        ({ lakh: 1e5, lac: 1e5, crore: 1e7, cr: 1e7 }[price[2]] ?? 1)
      : 0;
    if (!Number.isFinite(amount)) return "Please enter a valid amount.";
    const rows = await s.q<{ name: string; amount: number; closing: string }>(
      sql`SELECT d.name,d.amount,d.closing FROM "Deal" d JOIN "Contact" c ON c.org=d.org AND c.id=d.contact WHERE ${scope(s)} AND NOT c.archived AND c.merged IS NULL AND ${price ? sql`d.amount>${amount}` : sql`d.stage NOT IN ('won','lost') AND d.closing BETWEEN ${today} AND ${end}`} ORDER BY d.amount DESC LIMIT 20`,
    );
    return (
      rows
        .map(
          (r) =>
            r.name +
            " · ₹" +
            r.amount.toLocaleString("en-IN") +
            " " +
            r.closing,
        )
        .join("\n") || "No matching deals."
    );
  }
  if (/hot lead/.test(t))
    where = sql`c.score>=75 AND (${!t.includes("my ")} OR c.owner=${s.uid})`;
  else if (/unassigned/.test(t)) where = sql`c.owner IS NULL`;
  else if (/follow.?up/.test(t) && /today/.test(t))
    where = sql`EXISTS(SELECT 1 FROM "Task" t JOIN "FollowUp" f ON t.org=f.org AND t.id=f.task WHERE t.org=c.org AND t.contact=c.id AND NOT t.done AND NOT f.cancelled AND t.due=${today})`;
  else if (city)
    where = sql`strpos(lower(c.data->'custom'->>'Preferred property location'),${city[1].trim()})>0`;
  else
    return "Unsupported query. Ask about hot or unassigned leads, today’s follow-ups, deal values, closings, preferred locations or won revenue.";
  const rows = await s.q<{ name: string }>(
    sql`SELECT c.data->>'name' name ${from} AND ${where} ORDER BY c.score DESC LIMIT 20`,
  );
  return rows.map((r) => r.name).join(", ") || "No matching contacts.";
}
