import {feature} from "./entitlements";
import { randomUUID, createHash } from "node:crypto";
import { z } from "zod";
import { sql, type Database, type Query } from "./db";
import { log, Problem } from "./auth";
import { graph } from "./flow-model";
import { authorize } from "./workspace";
import {
  fresh,
  schema,
  segment,
  render,
  message,
  mapping,
  type Person,
  type Campaign,
  type Receipt,
  type Config,
} from "./campaign-model";

const dev = () => process.env.NODE_ENV === "development";
const json = JSON.stringify;
function check(ok: unknown, msg: string): asserts ok {
  if (!ok) throw new Problem(msg);
}
type Job = Campaign & {
  org: string;
  actor: string;
  audience: { id: string; inbound: number }[];
  zone: string;
};
async function people(q: Query, org: string, qa: boolean) {
  const muted = new Set(
    (
      await q<{ name: string }>(
        sql`SELECT name FROM "CampaignAsset" WHERE org=${org} AND kind='Mute'`,
      )
    ).map((x) => x.name),
  );
  const list = qa
    ? Array.from({ length: 18 }, (_, i) => ({
        id: "sample-" + i,
        name:
          ["Anya", "Kabir", "Tara", "Dev", "Mira", "Ishan"][i % 6] +
          " " +
          (i + 1),
        phone: "90000000" + String(i).padStart(2, "0"),
        whatsapp: "",
        email: "sample" + i + "@example.invalid",
        custom: {
          Instagram: "demo" + i,
          Messenger: "demo" + i,
          Interest: i % 2 ? "Villa" : "Flat",
        },
        location: i % 2 ? "Faridabad" : "Delhi",
        tags: [i % 3 ? "Buyer" : "Investor"],
        stage: i % 3 ? "New lead" : "Qualified",
        score: i * 5,
        engagement: i,
        inbound: 0,
        last: "2026-12-01",
        consent: i === 16 ? "Declined" : "Granted",
        preference: "No preference",
        blocked: i === 17,
      }))
    : await q<Person>(sql`SELECT c.id,c.data->>'name' name,c.data->>'location' location,c.data->'tags' tags,c.data->'custom' custom,c.data->>'consent' consent,c.data->>'preference' preference,c.data->>'whatsapp' whatsapp,c.email,c.phone,s.name stage,l.score,b.inbound,b.inbound engagement,coalesce(to_char(b.last,'YYYY-MM-DD'),'') AS last,b.blocked
 FROM "Contact" c JOIN "Lead" l ON l.org=c.org AND l.contact=c.id JOIN "PipelineStage" s ON s.org=l.org AND s.id=l.stage
 CROSS JOIN LATERAL (SELECT coalesce(sum(t.inbound),0)::int inbound,max(t.modified) AS last,bool_or(t.status='Blocked' OR 'Blocked'=ANY(t.labels) OR EXISTS(SELECT 1 FROM jsonb_array_elements(t.messages) m WHERE m->>'role'='Visitor' AND lower(trim(m->>'body')) IN ('stop','unsubscribe'))) blocked FROM "BotThread" t WHERE t.org=c.org AND t.contact=c.id) b
 WHERE c.org=${org} AND NOT c.archived AND c.merged IS NULL ORDER BY c.id`);
  return list.map((p) => ({ ...p, blocked: !!p.blocked || muted.has(p.id) }));
}
// A dedicated fixture graph cannot subscribe to ordinary campaign events.
const proofGraph = {
  qaFixture: true,
  ...graph.parse({
    trigger: "Campaign completed",
    nodes: [
      { id: "start", type: "Trigger", x: 40, y: 80, next: "proof" },
      {
        id: "proof",
        type: "Simulate message",
        value: "campaign.completed · {score} synthetic sends",
        x: 290,
        y: 80,
      },
    ],
  }),
};
const action = z.object({
  org: z.uuid(),
  kind: z.enum([
    "read",
    "workflowTest",
    "save",
    "launch",
    "duplicate",
    "archive",
    "delete",
    "pause",
    "resume",
    "cancel",
    "retry",
    "advance",
    "Audience",
    "Template",
    "mute",
    "unmute",
  ]),
  known: z.string().max(64).optional(),
  config: schema.optional(),
  id: z.string().max(100).optional(),
  version: z.number().int().optional(),
  label: z.string().trim().min(1).max(100).optional(),
});
function validate(c: Config) {
  check(!c.qa || dev(), "Samples are development only");
  check(c.qa || (!c.fail && !c.fast), "Use sample contacts for test controls");
  check(
    c.rules.every(
      (r) => r.value.trim() && (r.field !== "custom" || r.key.trim()),
    ),
    "Complete your audience filters",
  );
  check(
    c.blocks.every(
      (b) =>
        b.type === "Text" ||
        (/^https:\/\/[^\s]+$/i.test(b.url) && URL.canParse(b.url)),
    ),
    "Media and links require HTTPS",
  );
  check(
    c.channel !== "SMS" ||
      c.blocks.every((b) => b.type === "Text" || b.type === "Link"),
    "SMS supports text and links only",
  );
}
export async function campaigns(db: Database, uid: string, raw: unknown) {
  const a = action.parse(raw),
    { org, kind: k, id, config: c } = a;
  return db.transaction(async (q) => {
    await authorize(q, uid, org, "assign",k==="read"?undefined:"Campaigns");
    if (k === "read")
      await q(sql`SELECT id FROM "Organisation" WHERE id=${org} FOR SHARE`);
    if (k !== "read") {
      await q(sql`SELECT id FROM "Organisation" WHERE id=${org} FOR UPDATE`);
      const [old] = await q<Job>(
        sql`SELECT * FROM "Campaign" WHERE org=${org} AND id=${id || ""} FOR UPDATE`,
      );
      const key = id || randomUUID();
      if (!["archive","delete","cancel","pause","mute","unmute"].includes(k)) await feature(q,org,"campaigns");
      if (c) validate(c);
      if (k === "workflowTest") {
        check(dev() && !id && !c, "Development only");
        await authorize(q, uid, org, "manage");
        const name = "QA · campaign.completed · " + key.slice(0, 6);
        const config: Config = {
          ...fresh,
          name,
          qa: true,
          limit: 100,
          blocks: [{ type: "Text", text: "Synthetic delivery", url: "" }],
        };
        const audience = segment(await people(q, org, true), config)
          .slice(0, 10)
          .map(({ id, inbound }) => ({ id, inbound }));
        check(audience.length, "No eligible sample contacts");
        await q(
          sql`INSERT INTO "Workflow"(org,id,actor,name,state,kind,graph) VALUES(${org},${key},${uid},${name},'Active','Campaign completed',${json(proofGraph)}::jsonb) RETURNING id`,
        );
        await q(
          sql`INSERT INTO "Campaign"(org,id,actor,config,state,due,audience) VALUES(${org},${key},${uid},${json(config)}::jsonb,'Running',now(),${json(audience)}::jsonb) RETURNING id`,
        );
      } else if (k === "Audience" || k === "Template") {
        check(c && a.label, "Name this preset");
        await q(
          sql`INSERT INTO "CampaignAsset" VALUES(${org},${k},${a.label},${json(c)}::jsonb) ON CONFLICT(org,kind,name) DO UPDATE SET data=excluded.data RETURNING name`,
        );
      } else if (k === "mute" || k === "unmute") {
        check(
          id &&
            (await people(q, org, dev() && id.startsWith("sample-"))).some(
              (p) => p.id === id,
            ),
          "Contact unavailable",
        );
        if (k === "mute")
          await q(
            sql`INSERT INTO "CampaignAsset" VALUES(${org},'Mute',${id},'{}') ON CONFLICT DO NOTHING RETURNING name`,
          );
        else
          await q(
            sql`DELETE FROM "CampaignAsset" WHERE org=${org} AND kind='Mute' AND name=${id} RETURNING name`,
          );
      } else {
        if (id)
          check(
            old && old.version === a.version,
            "Campaign changed. Refresh and try again.",
          );
        if (k === "save" || k === "launch") {
          check(
            c && (!id || old.state === "Draft"),
            "Only drafts are editable",
          );
          const launch = k === "launch";
          const members = launch
            ? segment(await people(q, org, c.qa), c).map(({ id, inbound }) => ({
                id,
                inbound,
              }))
            : [];
          if (launch) {
            check(members.length, "No eligible, consenting contacts");
            check(
              message(c).trim() &&
                c.blocks.every((b) => b.type !== "Text" || b.text.trim()),
              "Write your message",
            );
            check(
              !c.start || Number.isFinite(Date.parse(c.start)),
              "Invalid schedule",
            );
          }
          const due = launch ? new Date(c.start || Date.now()) : null;
          const state = !due
            ? "Draft"
            : due.getTime() > Date.now()
              ? "Scheduled"
              : "Running";
          await q(sql`INSERT INTO "Campaign"(org,id,actor,config,state,due,audience) VALUES(${org},${key},${uid},${json(c)}::jsonb,${state},${due},${json(members)}::jsonb)
 ON CONFLICT(id) DO UPDATE SET actor=excluded.actor,config=excluded.config,state=excluded.state,due=excluded.due,audience=excluded.audience,version="Campaign".version+1,modified=now() WHERE "Campaign".org=excluded.org RETURNING id`);
        } else {
          check(old, "Campaign unavailable");
          const active = ["Running", "Scheduled"].includes(old.state);
          if (k === "duplicate")
            await q(
              sql`INSERT INTO "Campaign"(org,id,actor,config,state) VALUES(${org},${randomUUID()},${uid},${json({ ...old.config, name: (old.config.name + " copy").slice(0, 100), start: "" })}::jsonb,'Draft') RETURNING id`,
            );
          else if (k === "delete") {
            check(old.state === "Archived", "Archive first");
            await q(
              sql`DELETE FROM "Campaign" WHERE org=${org} AND id=${key} RETURNING id`,
            );
          } else {
            const state =
              k === "archive" && !active
                ? "Archived"
                : k === "pause" && active
                  ? "Paused"
                  : k === "cancel" && (active || old.state === "Paused")
                    ? "Cancelled"
                    : k === "resume" && old.state === "Paused" && !old.issue
                      ? "Running"
                      : k === "retry" && old.issue && old.state === "Paused"
                        ? "Running"
                        : k === "advance" && active && dev() && old.config.qa
                          ? "Running"
                          : "";
            check(state, "Unavailable transition");
            await q(
              sql`UPDATE "Campaign" SET state=${state},due=CASE WHEN ${k === "advance" || k === "retry"} THEN now() ELSE due END,issue='',version=version+1,modified=now() WHERE org=${org} AND id=${key} RETURNING id`,
            );
          }
        }
      }
      await log(q, uid, "campaign." + k + "." + key, org);
    }
    const proofs = dev()
      ? await q(
          sql`SELECT w.id,w.name,c.state AS campaign,r.state,r.logs FROM "Workflow" w JOIN "Campaign" c ON c.org=w.org AND c.id=w.id LEFT JOIN "FlowRun" r ON r.org=w.org AND r.flow=w.id AND r.event='campaign:'||c.id WHERE w.org=${org} AND w.kind='Campaign completed' AND w.graph->>'qaFixture'='true' ORDER BY w.started DESC LIMIT 5`,
        )
      : [];
    // Campaign updates and receipt writes commit together under the organisation lock.
    const versions = await q(
      sql`SELECT id,version,due FROM "Campaign" WHERE org=${org} ORDER BY id`,
    );
    const assets = await q(
      sql`SELECT kind,name,data FROM "CampaignAsset" WHERE org=${org} ORDER BY kind,name`,
    );
    const revision = createHash("sha256")
      .update(json([versions, assets, proofs]))
      .digest("hex");
    if (k === "read" && a.known === revision) return { unchanged: true };
    const items = await q(
      sql`SELECT id,config,state,version,due,step,cycle,issue FROM "Campaign" WHERE org=${org} ORDER BY modified DESC`,
    );
    const receipts = await q(
      sql`SELECT campaign,recipient,cycle,step,result,created FROM "CampaignReceipt" WHERE org=${org} ORDER BY created DESC`,
    );
    return {
      proofs,
      revision,
      items,
      assets,
      receipts,
      people: await people(q, org, false),
      samples: dev() ? await people(q, org, true) : [],
    };
  });
}

async function execute(q: Query, j: Job) {
  const { org, id, config: c, cycle, step } = j;
  await authorize(q, j.actor, org, "assign","Campaigns");
  validate(c);
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      hourCycle: "h23",
      timeZone: j.zone,
    }).format(new Date()),
  );
  if (
    c.quiet < c.until
      ? hour >= c.quiet && hour < c.until
      : c.quiet > c.until && (hour >= c.quiet || hour < c.until)
  ) {
    await q(
      sql`UPDATE "Campaign" SET due=now()+interval '1 minute' WHERE id=${id} RETURNING id`,
    );
    return;
  }
  const roster = new Map(j.audience.map((x) => [x.id, x.inbound]));
  const eligible = segment(await people(q, org, c.qa), c);
  const prior = await q<Receipt & { campaign: string }>(
    sql`SELECT * FROM "CampaignReceipt" WHERE org=${org} AND (campaign=${id} OR created>now()-interval '1 day')`,
  );
  const count = new Map<string, number>(),
    last = new Map<string, Receipt>(),
    stop = new Set<string>();
  for (const r of prior) {
    if (
      !r.result.failed &&
      Date.now() - new Date(r.created).getTime() < 86400000
    )
      count.set(r.recipient, (count.get(r.recipient) || 0) + 1);
    if (r.campaign === id) {
      if (r.result.replied) stop.add(r.recipient);
      if (r.cycle === cycle && r.step === step - 1) last.set(r.recipient, r);
    }
  }
  let failed = 0,
    sent = 0;
  const follow = c.follow[step - 1];
  for (const p of eligible) {
    if (
      roster.get(p.id) !== p.inbound ||
      stop.has(p.id) ||
      (count.get(p.id) || 0) >= c.limit
    )
      continue;
    const prev = last.get(p.id)?.result;
    if (
      follow &&
      (!prev ||
        prev.failed ||
        (follow.when === "Unread" && prev.read) ||
        (follow.when === "Read" && !prev.read) ||
        (follow.when === "Clicked" && !prev.clicked) ||
        (follow.when === "Not clicked" && prev.clicked))
    )
      continue;
    const hash = createHash("sha256")
      .update(id + p.id)
      .digest();
    const arm = c.variant && hash[0] % 2 ? "B" : "A";
    const body = render(
      follow?.text ?? (arm === "B" ? c.variant : message(c)),
      p,
    );
    const n = (hash[1] + cycle + step) % 100;
    const read = n < 72,
      clicked = read && n < 38 && /https:\/\//i.test(body);
    const result = {
      body,
      arm,
      stage: p.stage,
      channel: c.channel,
      failed: c.fail,
      read: !c.fail && read,
      clicked: !c.fail && clicked,
      replied: !c.fail && n < 16,
      revenue: !c.fail && clicked && n < 9 ? 500 : 0,
    };
    await q(sql`INSERT INTO "CampaignReceipt" (org,campaign,recipient,cycle,step,result) VALUES(${org},${id},${p.id},${cycle}::int,${step}::int,${json(result)}::jsonb)
 ON CONFLICT(campaign,recipient,cycle,step) DO UPDATE SET result=excluded.result,created=now() WHERE "CampaignReceipt".result->>'failed'='true' RETURNING recipient`);
    if (c.fail) failed++;
    else sent++;
  }
  if (failed) {
    await q(
      sql`UPDATE "Campaign" SET config=config||'{"fail":false}'::jsonb,state='Paused',issue='Injected failure. Retry this batch.',version=version+1 WHERE id=${id} RETURNING id`,
    );
    await log(q, j.actor, "campaign.failed." + id, org);
    return;
  }
  const next = c.follow[step],
    done = !next && cycle + 1 >= c.repeat;
  const seconds = next
    ? next.after * (c.fast ? 1 : 60)
    : c.interval * (c.fast ? 5 : 86400);
  if (done && (!c.qa || dev())) {
    const payload = {
      name: c.name,
      source: mapping.event,
      message: "Simulation completed",
      score: sent,
      campaignId: id,
      channel: c.channel,
      cycle,
      sent,
      failed,
      simulated: true,
    };
    await q(
      sql`INSERT INTO "FlowRun"(org,flow,event,graph,actor,payload) SELECT org,id,${"campaign:" + id},graph,actor,${json(payload)}::jsonb FROM "Workflow" w WHERE org=${org} AND kind='Campaign completed' AND ((${!c.qa} AND graph->>'qaFixture' IS NULL) OR (${c.qa} AND id=${id} AND graph=${json(proofGraph)}::jsonb)) AND state='Active'  AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(w.graph->'nodes') n WHERE n->>'type' NOT IN ('Trigger','Condition','Notify','Delay','Simulate message')) ON CONFLICT DO NOTHING RETURNING id`,
    );
  }
  await q(
    sql`UPDATE "Campaign" SET state=${done ? "Completed" : "Running"},due=CASE WHEN ${done} THEN NULL ELSE now()+${seconds}::int*interval '1 second' END,step=${next ? step + 1 : 0}::int,cycle=${next ? cycle : cycle + 1}::int,version=version+1,modified=now() WHERE id=${id} RETURNING id`,
  );
  await log(
    q,
    j.actor,
    "campaign.simulated." + id + "." + cycle + "." + step + "." + sent,
    org,
  );
}
// A development hot reload can leave an older worker finishing a new fixture.
// Repair only the fixed test graph, never replay its deliveries or fan out.
export async function recoverCampaignTests(db: Database) {
  if (!dev()) return;
  await db.query(sql`INSERT INTO "FlowRun"(org,flow,event,graph,actor,payload)
    SELECT w.org,w.id,'campaign:'||c.id,w.graph,w.actor,
      jsonb_build_object('source','campaign.completed','campaignId',c.id,'simulated',true,
      'message','Simulation completed','score',stats.sent,'sent',stats.sent,'failed',0,'channel','Email','cycle',0)
    FROM "Workflow" w JOIN "Campaign" c ON c.org=w.org AND c.id=w.id
    CROSS JOIN LATERAL (SELECT count(*)::int sent FROM "CampaignReceipt" r
      WHERE r.org=c.org AND r.campaign=c.id AND r.recipient LIKE 'sample-%' AND r.result->>'failed'='false') stats
    WHERE w.kind='Campaign completed' AND w.state='Active' AND w.graph=${json(proofGraph)}::jsonb
      AND c.config->>'qa'='true' AND c.state='Completed'
      AND NOT EXISTS(SELECT 1 FROM "FlowRun" f WHERE f.flow=w.id AND f.event='campaign:'||c.id)
    ON CONFLICT DO NOTHING RETURNING id`);
}
export async function campaignTick(db: Database) {
  return db.transaction(async (q) => {
    const [j] = await q<Job>(
      sql`SELECT c.*,b.data->>'zone' zone FROM "Campaign" c JOIN "BusinessProfile" b ON b.org=c.org JOIN "Organisation" o ON o.id=c.org WHERE NOT o.archived AND c.state IN ('Running','Scheduled') AND c.due<=now() ORDER BY c.due LIMIT 1 FOR UPDATE OF o,c SKIP LOCKED`,
    );
    if (!j) return;
    await q(sql`SAVEPOINT campaign_batch`);
    try {
      await feature(q,j.org,"campaigns");
      await execute(q, j);
    } catch (e) {
      await q(sql`ROLLBACK TO SAVEPOINT campaign_batch`);
      await q(
        sql`UPDATE "Campaign" SET state='Paused',issue=${e instanceof Problem ? e.message : "Batch rolled back. Retry safely."},version=version+1 WHERE id=${j.id} RETURNING id`,
      );
      await log(q, j.actor, "campaign.error." + j.id, j.org);
      if (process.env.NODE_ENV === "test") throw e;
    }
  });
}
