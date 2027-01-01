import {feature,meter,quotaProblem} from "./entitlements";
import { deliver } from "./n8n";
import { envelope } from "./n8n-model";
import { randomUUID as uuid, randomBytes } from "node:crypto";
import { z } from "zod";
import { sql, type Database, type Query } from "./db";
import { authorize } from "./workspace";
import { Problem, digest, limit } from "./auth";
import {
  graph,
  check,
  type Graph,
  type Step,
  type Flow,
  type Run,
} from "./flow-model";
import { blank, type Person } from "./crm-model";
import { crm, event } from "./crm";
import { website } from "./knowledge";
import { localDay } from "./board-model";

const input = z
  .object({
    name: z.string().max(120).optional(),
    email: z.email().optional(),
    score: z.number().min(0).max(100).optional(),
    message: z.string().max(1000).optional(),
    stage: z.string().max(160).optional(),
    source: z.string().max(160).optional(),
    location: z.string().max(160).optional(),
    "inactive days": z.number().nonnegative().optional(),
  })
  .strict();
type Payload = z.infer<typeof input> & { contact?: string };
type Job = {
  metered:boolean;
  created: Date;
  event: string;
  id: string;
  org: string;
  actor: string;
  graph: Graph;
  step: string;
  payload: Payload;
  logs: string[];
};
const json = JSON.stringify;
const safe = (e: unknown) =>
  e instanceof Problem
    ? e.message
    : e instanceof z.ZodError
      ? "Invalid action fields. Check the configured values."
      : "Step failed. Check the record and retry.";
// Provider boundary. Only administrator-approved, fixed public GET targets.
interface Provider {
  request(url: string): Promise<void>;
}
const http: Provider = {
  async request(url) {
    if (
      !process.env.RELAY_WORKFLOW_GET_URLS?.split(",").includes(url) ||
      !/^https:\/\/[^?#]+$/.test(url)
    )
      throw new Problem("GET URL is not on the server allowlist.");
    await website(url, 3);
  },
};
function trace(n: Step, p: Payload) {
  const value = n.value
    .replace(
      /\{(name|message|score|stage|source|location|email)\}/g,
      (_, k: keyof Payload) => String(p[k] ?? ""),
    )
    .slice(0, 500);
  const v = p[n.field];
  const yes =
    v != null &&
    (n.op === "contains"
      ? String(v).toLowerCase().includes(value.toLowerCase())
      : n.op === "equals"
        ? String(v) === value
        : n.op === "≥"
          ? Number(v) >= Number(value)
          : Number(v) <= Number(value));
  const branch = n.type === "Condition";
  return {
    value,
    next: branch && !yes ? n.no : n.next,
    log:
      n.type +
      (branch
        ? " · " +
          n.field +
          " " +
          n.op +
          " " +
          value +
          " → " +
          (yes ? "Yes" : "No")
        : n.type === "Delay"
          ? " · " + value + " min"
          : value
            ? " · " + value
            : ""),
  };
}
function preview(g: Graph, p: Payload) {
  const logs: string[] = [];
  let id: string | undefined = "start";
  while (id) {
    const n: Step = g.nodes.find((s) => s.id === id)!;
    const t = trace(n, p);
    logs.push(n.type === "Trigger" ? g.trigger : t.log);
    if (n.type === "Create contact") p.name = t.value;
    if (n.type === "Update contact") p.location = t.value;
    id = t.next;
  }
  return { logs };
}
export async function workflows(
  db: Database,
  uid: string,
  workspace: unknown,
  raw: unknown,
) {
  const org = z.uuid().parse(workspace),
    a = z.record(z.string(), z.unknown()).parse(raw),
    q = db.query;
  await authorize(q, uid, org, "manage",["list","runs","sync"].includes(String(a.kind))?undefined:"Workflows");
  if (a.kind === "runs" || a.kind === "list" || a.kind === "sync") {
    const runs = await q<Run>(
      sql`SELECT id,flow,state,logs,created,due FROM "FlowRun" WHERE org=${org} ORDER BY created DESC LIMIT 80`,
    );
    if (a.kind === "runs") return { runs };
    // Every workflow mutation advances version. Skip graph downloads on unchanged polls.
    if (a.kind === "sync" && typeof a.known === "string") {
      const [current] = await q<{ stamp: string }>(
        sql`SELECT coalesce(string_agg(id||':'||version, ',' ORDER BY id COLLATE "C"),'') AS stamp FROM "Workflow" WHERE org=${org}`,
      );
      if (current.stamp === a.known) return { runs };
    }
    return {
      runs,
      flows: await q<Flow>(
        sql`SELECT id,name,state,graph,version,digest IS NOT NULL AS connected FROM "Workflow" WHERE org=${org} ORDER BY modified DESC`,
      ),
    };
  }
  if (a.kind === "test" || a.kind === "save") {
    const g = graph.parse(a.graph);
    const state = z
      .enum(["Draft", "Paused", "Active"])
      .parse(a.state ?? "Draft");
    if (state === "Active" || a.kind === "test") {
      try {
        check(g);
      } catch (e) {
        throw new Problem((e as Error).message);
      }
      for (const m of new Set(g.nodes.map((n) => n.member)))
        if (m) await authorize(q, m, org, "read");
    }
    if (a.kind === "test") return preview(g, input.parse(a.payload));
    const name = z.string().trim().min(1).max(90).parse(a.name);
    return db.transaction(async (tx) => {
      if(state==="Active")await feature(tx,org,"runs");
      if (!a.id) {
        const id = uuid();
        await tx(
          sql`INSERT INTO "Workflow"(org,id,actor,name,state,kind,graph) VALUES(${org},${id},${uid},${name},${state},${g.trigger},${json(g)}::jsonb) RETURNING id`,
        );
        await tx(
          sql`INSERT INTO "Activity"(org,id,kind,data) VALUES(${org},${uuid()},'automation_created','{}') RETURNING id`,
        );
        return { id, version: 0 };
      }
      const id = z.uuid().parse(a.id),
        v = z.int().parse(a.version);
      const [row] = await tx(
        sql`UPDATE "Workflow" SET digest=CASE WHEN kind=${g.trigger} THEN digest ELSE NULL END,graph=${json(g)}::jsonb,actor=${uid},name=${name},state=${state},kind=${g.trigger},modified=now(),started=CASE WHEN state<>'Active' THEN now() ELSE started END,version=version+1 WHERE org=${org} AND id=${id} AND version=${v}::int AND state<>'Active' RETURNING version`,
      );
      if (!row)
        throw new Problem(
          "Pause active workflows or reload the latest version.",
          409,
        );
      return { id, version: v + 1 };
    });
  }
  const id = z.uuid().parse(a.id);
  if (a.kind === "retry") {
    const [row] = await q(
      sql`UPDATE "FlowRun" r SET state='Queued',due=now() FROM "Workflow" w WHERE r.org=${org} AND r.id=${id} AND r.state='Failed' AND w.id=r.flow AND w.state='Active' RETURNING r.id`,
    );
    if (!row)
      throw new Problem("Retry requires a failed run and active workflow.");
    return { id };
  }
  const v = z.int().parse(a.version);
  if (a.kind === "rotate" || a.kind === "revoke") {
    const key = a.kind === "rotate" ? randomBytes(32).toString("hex") : "";
    if (
      !(
        await q(
          sql`UPDATE "Workflow" SET digest=${key ? digest(key) : null},version=version+1 WHERE org=${org} AND id=${id} AND version=${v}::int AND kind='Webhook' RETURNING id`,
        )
      ).length
    )
      throw new Problem("Refresh workflow settings.");
    return { key, version: v + 1 };
  }
  if (a.kind === "pause" || a.kind === "delete") {
    const rows =
      a.kind === "pause"
        ? await q(
            sql`UPDATE "Workflow" SET state='Paused',version=version+1 WHERE org=${org} AND id=${id} AND version=${v}::int RETURNING id`,
          )
        : await q(
            sql`DELETE FROM "Workflow" WHERE org=${org} AND id=${id} AND version=${v}::int AND state<>'Active' RETURNING id`,
          );
    if (rows.length) return { id, version: v + 1 };
  }
  throw new Problem("Action unavailable. Refresh the workflow.");
}
export async function receive(
  q: Query,
  key: string,
  eventId: string,
  body: unknown,
  test = false,
  n8n = false,
) {
  if (!/^[a-f0-9]{64}$/.test(key) || !/^[\w.-]{1,100}$/.test(eventId))
    throw new Problem("Check bearer token and Idempotency-Key.", 401);
  const d = digest(key);
  if (n8n) {
    const [link] = await q<{ org: string; target: string }>(
      sql`SELECT org,target FROM "N8nConnection" WHERE inbound=${d} AND live AND target IS NOT NULL`,
    );
    if (!link) throw new Problem("Connection unavailable.", 403);
    await limit(q, "n8n:" + link.org, 120);
    const p = input.parse(body);
    const [row] = await q<{ graph: Graph }>(
      sql`SELECT graph FROM "Workflow" WHERE org IN (SELECT id FROM "Organisation" WHERE NOT archived) AND id=${link.target} AND org=${link.org} AND kind='Webhook' AND state='Active' AND NOT graph->'nodes' @> '[{"type":"n8n"}]'`,
    );
    if (!row) throw new Problem("Inbound workflow unavailable.", 409);
    if (test) return { valid: true };
    const inserted =
      await q(sql`INSERT INTO "FlowRun"(org,flow,event,graph,actor,payload)
    SELECT w.org,w.id,${"n8n:" + eventId},w.graph,w.actor,${json(p)}::jsonb FROM "Workflow" w JOIN "N8nConnection" c ON c.org=w.org AND c.target=w.id WHERE w.org=${link.org} AND w.id=${link.target} AND c.live AND c.inbound=${d} AND w.kind='Webhook' AND w.state='Active' AND NOT w.graph->'nodes' @> '[{"type":"n8n"}]' ON CONFLICT DO NOTHING RETURNING id`);
    return { queued: !!inserted.length };
  }
  const [w] = await q<{ id: string; graph: Graph }>(
    sql`SELECT id,graph FROM "Workflow" WHERE org IN (SELECT id FROM "Organisation" WHERE NOT archived) AND digest=${d} AND kind='Webhook' AND (state='Active' OR ${test})`,
  );
  if (!w) throw new Problem("Webhook unavailable.", 403);
  await limit(q, "flow:" + w.id, 120);
  const p = input.parse(body);
  if (test) {
    const g = graph.parse(w.graph);
    try {
      check(g);
    } catch {
      throw new Problem("Finish connecting the workflow before testing.");
    }
    return preview(g, p);
  }
  const result = await q(
    sql`INSERT INTO "FlowRun"(org,flow,event,graph,actor,payload) SELECT org,id,${"hook:" + eventId},graph,actor,${json(p)}::jsonb FROM "Workflow" WHERE id=${w.id} AND digest=${d} AND kind='Webhook' AND state='Active' ON CONFLICT DO NOTHING RETURNING id`,
  );
  return { queued: !!result.length };
}

async function execute(q: Query, j: Job, provider: Provider) {
  const { org, actor, graph: g, payload: p } = j;
  await authorize(q, actor, org, "manage","Workflows");
  const n = g.nodes.find((x) => x.id === j.step)!;
  // Exercise the real rollback and retry path without contacting a provider.
  if (
    process.env.NODE_ENV === "development" &&
    n.id === "qa-fail-once" &&
    !j.logs.includes("Failed · QA transient failure")
  )
    throw new Problem("QA transient failure");
  if(n.type==="Create task")await authorize(q,actor,org,"reply","Tasks")
  if(n.type==="n8n")await authorize(q,actor,org,"manage","Integrations")
  const member = n.member || actor;
  await authorize(q, member, org, "read");
  const [c] = p.contact
    ? await q<Person & { days: number }>(
        sql`SELECT id,data,version,score,stage,owner,status,factors, greatest(0,extract(day FROM now()-modified)::int) AS days FROM "CrmRows" WHERE org=${org} AND id=${p.contact} AND NOT archived`,
      )
    : [];
  if (p.contact && !c) throw new Problem("Contact unavailable.");
  if (c)
    Object.assign(p, {
      name: c.data.name,
      email: c.data.email,
      location: c.data.location,
      source: c.data.source,
      "inactive days": c.days,
    });
  if (n.type === "Trigger" && c) {
    if (g.trigger !== "Score changed") p.score = c.score;
    if (g.trigger !== "Stage changed") p.stage = c.stage;
  }
  const { value, next, log } = trace(n, p);
  const call = (change: object) =>
    crm(
      { query: q, transaction: (fn) => fn(q), close: async () => {} },
      actor,
      org,
      change,
    );
  if (n.type === "Create contact") {
    const result = (await call({
      kind: "save",
      data: {
        ...blank,
        name: value,
        email: n.email || p.email || "",
        source: "Workflow",
      },
      stage: "new",
      status: "Open",
      factors: [0, 0, 0, 0, 0, 0],
      owner: member,
    })) as { id: string };
    p.contact = result.id;
  } else if (n.type === "Update contact" || n.type === "Assign lead") {
    if (!c) throw new Problem("This event needs a linked CRM contact.");
    if (n.type === "Assign lead")
      await call({
        kind: "bulk",
        operation: "assign",
        items: [{ id: c.id, version: c.version }],
        value: member,
      });
    else
      await call({ ...c, kind: "save", data: { ...c.data, location: value } });
  } else if (n.type === "Create task") {
    const id = uuid();
    const [b] = await q<{ zone: string }>(
      sql`SELECT data->>'zone' zone FROM "BusinessProfile" WHERE org=${org}`,
    );
    await q(
      sql`INSERT INTO "Task"(id,org,title,description,due,priority,assignee,done,contact) VALUES(${id},${org},${value.slice(0, 140)},'Created by Relay Workflows',${localDay(b.zone)},'Normal',${member},false,${c?.id ?? null}) RETURNING id`,
    );
    if (c) await event(q, org, actor, c.id, "Workflow task · " + value);
    await q(
      sql`INSERT INTO "Activity"(org,id,kind,data) VALUES(${org},${uuid()},'create',${json({ id, uid: actor, done: false })}::jsonb) RETURNING id`,
    );
  }
  if (n.type === "Notify" || n.type === "Create task")
    await q(
      sql`INSERT INTO "Notification"(uid,org,key,body) VALUES(${member},${org},${"workflow:" + j.id + ":" + n.id},${n.type === "Notify" ? value : "Task assigned · " + value}) ON CONFLICT DO NOTHING RETURNING key`,
    );
  if (n.type === "n8n" && n.route && n.map) {
    const thread =
      g.trigger === "Incoming message" ? j.event.split(":")[0] : undefined;
    const payload = envelope(
      n.route,
      n.map,
      { ...p, thread },
      g.trigger,
      j.id + "." + n.id,
      false,
    );
    return { next, delay: 0, log: await deliver(q, org, j.created, payload) };
  }
  if (n.type === "HTTP GET") await provider.request(n.value);
  return {
    next,
    log: n.type === "Trigger" ? g.trigger : log,
    delay: n.type === "Delay" ? Number(value) : 0,
  };
}

export async function tick(db: Database, provider = http) {
  await db.query(sql`INSERT INTO "FlowRun"(org,flow,event,graph,actor,payload)
SELECT w.org,w.id,'due:'||f.task||':'||t.due||':'||f.time,w.graph,w.actor,jsonb_build_object('contact',f.contact,'task',f.task,'due',t.due||' '||f.time)
FROM "Workflow" w JOIN "FollowUp" f ON f.org=w.org JOIN "Task" t ON t.org=f.org AND f.task=t.id JOIN "BusinessProfile" b ON b.org=w.org
WHERE w.org IN (SELECT id FROM "Organisation" WHERE NOT archived) AND w.state='Active' AND w.kind='Follow-up due' AND NOT t.done AND NOT f.cancelled AND ((nullif(t.due,'')||' '||f.time)::timestamp AT TIME ZONE (b.data->>'zone')) BETWEEN w.started AND now() ON CONFLICT DO NOTHING RETURNING id`);
  await db.query(sql`INSERT INTO "FlowRun"(org,flow,event,graph,actor,payload)
SELECT w.org,w.id,'scheduled:'||(w.graph->>'at')||coalesce(c.id,''),w.graph,w.actor,jsonb_build_object('contact',c.id)
FROM "Workflow" w LEFT JOIN "Contact" c ON c.org=w.org AND NOT c.archived AND w.graph->'nodes' @> '[{"type":"Condition","field":"inactive days"}]'
WHERE w.org IN (SELECT id FROM "Organisation" WHERE NOT archived) AND w.state='Active' AND w.kind='Scheduled' AND (w.graph->>'at')::timestamptz<=now()
AND (c.id IS NOT NULL OR NOT w.graph->'nodes' @> '[{"type":"Condition","field":"inactive days"}]')
AND NOT EXISTS(SELECT 1 FROM "FlowRun" r WHERE r.flow=w.id AND r.event LIKE 'scheduled:'||(w.graph->>'at')||'%')
ON CONFLICT DO NOTHING RETURNING id`);
  for (let i = 0; i < 60; i++) {
    const worked = await db.transaction(async (q) => {
      const [j] = await q<Job>(
        sql`SELECT r.* FROM "FlowRun" r JOIN "Workflow" w ON w.id=r.flow AND w.org=r.org WHERE w.org IN (SELECT id FROM "Organisation" WHERE NOT archived) AND w.state='Active' AND r.state='Queued' AND r.due<=now() ORDER BY r.due LIMIT 1 FOR UPDATE SKIP LOCKED`,
      );
      if (!j) return false;
      await q(sql`SELECT set_config('relay.processing','on',true)`);
      await q(sql`SAVEPOINT relay_step`);
      try {
        if (!j.metered) {
          await meter(q,j.org,"runs");
          await q(sql`UPDATE "FlowRun" SET metered=true WHERE id=${j.id} AND org=${j.org} RETURNING id`);
          await q(sql`RELEASE SAVEPOINT relay_step`);
          await q(sql`SAVEPOINT relay_step`);
        } else await feature(q,j.org,"runs");
        const { next, delay, log } = await execute(q, j, provider);
        await q(
          sql`UPDATE "FlowRun" SET logs=logs||${json([log])}::jsonb,state=${next ? "Queued" : "Completed"},step=${next || ""},payload=${json(j.payload)}::jsonb,due=now()+${delay}::int*interval '1 minute' WHERE id=${j.id} RETURNING id`,
        );
      } catch (e) {
        await q(sql`ROLLBACK TO SAVEPOINT relay_step`);
        await q(
          sql`UPDATE "FlowRun" SET state='Failed',logs=logs||${json(["Failed · " + safe(quotaProblem(e)??e)])}::jsonb WHERE id=${j.id} RETURNING id`,
        );
      }
      return true;
    });
    if (!worked) break;
  }
}
