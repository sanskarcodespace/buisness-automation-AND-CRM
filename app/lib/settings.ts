import {meter,feature} from "./entitlements";
import { randomBytes, randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { sql, type Database, type Query } from "./db";
import { authorize } from "./workspace";
import {
  Problem,
  log,
  digest,
  passwordMatches,
  hash,
  limit,
  selectWorkspace,
} from "./auth";
import { seed, seal, recoveryHash, verifyFactor } from "./factor";
import { slug, languages } from "./fields";
import { workflows } from "./flows";

const name = z.string().trim().min(2).max(90),
  text = z.string().trim().max(250);
const zone = z
  .string()
  .max(80)
  .refine((v) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: v });
      return true;
    } catch {
      return false;
    }
  }, "Invalid timezone");
const clock = z.union([
  z.literal(""),
  z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
]);
const image = z.union([
  z.literal(""),
  z
    .string()
    .max(150000)
    .regex(/^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+=*$/),
]);
const personal = z.object({
  fullName: name,
  job: text,
  phone: text,
  photo: image,
  language: z.enum(languages),
  zone,
});
const business = z.object({
  business: name,
  logo: image,
  color: z.string().regex(/^#[a-f0-9]{6}$/i),
  industry: text,
  address: text,
  phone: text,
  email: z.union([z.email(), z.literal("")]),
  website: z.union([z.url({ protocol: /^https?$/ }), z.literal("")]),
  zone,
  currency: z.enum(["INR", "USD", "GBP", "EUR", "AED"]),
  dateFormat: z.enum(["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"]),
  opens: clock,
  closes: clock,
  days: z
    .array(z.enum(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]))
    .max(7),
  holidays: z.array(z.iso.date()).max(365),
  available: z.boolean(),
});
const alerts = z.object({
  muted: z
    .array(z.enum(["Team", "Inbox", "Tasks", "Workflows", "Campaigns", "CRM"]))
    .max(6),
  from: clock,
  until: clock,
  frequency: z.enum(["Instant", "Hourly"]),
});
const json = JSON.stringify;
function requireOk(ok: unknown, msg = "Action unavailable."): asserts ok {
  if (!ok) throw new Problem(msg);
}
const tables = [
  "BusinessProfile",
  "Contact",
  "Company",
  "Tag",
  "CustomField",
  "LeadSource",
  "PipelineStage",
  "Lead",
  "Task",
  "FollowUp",
  "Deal",
  "Note",
  "LeadScore",
  "ImportHistory",
  "CrmEvent",
  "AssignmentHistory",
  "CrmConfig",
  "BotThread",
  "InboxFile",
  "SavedReply",
  "Chatbot",
  "KnowledgeSource",
  "Campaign",
  "CampaignReceipt",
  "CampaignAsset",
];
async function snapshot(q: Query, org: string, full: boolean) {
  const records: Record<string, unknown[]> = {};
  let bytes = 0;
  for (const table of tables) {
    // Only fixed table names are interpolated, never request data.
    const tableName = Prisma.raw('"' + table + '"');
    const [row] = await q<{ size: number; items: unknown[] }>(
      sql`SELECT coalesce(sum(pg_column_size(t)),0)::float8 AS size,${full ? sql`jsonb_agg(to_jsonb(t)-'secret'-'token'-'digest')` : sql`NULL`} AS items FROM ${tableName} t WHERE t.org=${org}`,
    );
    bytes += row.size;
    if (full) records[table] = row.items ?? [];
  }
  const contents = { version: 1, org, records };
  return { bytes, contents, checksum: digest(json(contents)) };
}
export function validateBackup(input: unknown, org: string) {
  const { contents, checksum } = z
    .object({
      contents: z.object({
        version: z.literal(1),
        org: z.literal(org),
        records: z.record(
          z.string(),
          z.array(z.looseObject({ org: z.literal(org) })),
        ),
      }),
      checksum: z.string(),
    })
    .parse(input);
  const records = contents.records;
  requireOk(
    tables.every((k) => Array.isArray(records[k])) &&
      Object.keys(records).length === tables.length &&
      checksum === digest(json((input as { contents: unknown }).contents)),
    "Backup is incomplete or changed.",
  );
  const ids = (table: string) => new Set(records[table].map((v) => v.id));
  const contacts = ids("Contact"),
    tasks = ids("Task"),
    stages = ids("PipelineStage");
  requireOk(
    records.BusinessProfile.length === 1 &&
      [...records.Lead, ...records.Deal].every(
        (v) => contacts.has(v.contact) && stages.has(v.stage),
      ) &&
      records.FollowUp.every(
        (v) => tasks.has(v.task) && contacts.has(v.contact),
      ),
    "Broken record links.",
  );
  return Object.values(records).reduce((n, r) => n + r.length, 0);
}
const scopes = ["workspace", "tasks", "contacts"] as const;
export async function apiRead(db: Database, token: string, resource: string) {
  const [key] = await db.query<{ uid: string; org: string; id: string }>(
    sql`SELECT id,org,uid FROM "AccessKey" WHERE hash=${digest(token)} AND scope=${resource} AND expires>now() AND revoked IS NULL`,
  );
  if (!key || !scopes.includes(resource as (typeof scopes)[number]))
    throw new Problem("Key unavailable or out of scope.", 403);
  const { org, uid } = key;
  await authorize(db.query, uid, org, "manage", "Integrations");
  await authorize(
    db.query,
    uid,
    org,
    "manage",
    resource === "tasks"
      ? "Tasks"
      : resource === "contacts"
        ? "CRM"
        : "Preferences",
  );
  await limit(db.query, "api:" + key.id, 300);
  await meter(db.query,org,"api");
  await db.query(
    sql`UPDATE "AccessKey" SET used=now() WHERE id=${key.id} RETURNING id`,
  );
  return db.query(
    resource === "tasks"
      ? sql`SELECT id,title,due,done FROM "Task" WHERE org=${org} ORDER BY created DESC LIMIT 100`
      : resource === "contacts"
        ? sql`SELECT id,data->>'name' AS name FROM "Contact" WHERE org=${org} AND NOT archived ORDER BY created DESC LIMIT 100`
        : sql`SELECT id,name,slug FROM "Organisation" WHERE id=${org}`,
  );
}
async function create(
  q: Query,
  uid: string,
  title: string,
  handle: string,
  timezone: string,
) {
  const id = randomUUID();
  requireOk(
    (
      await q(
        sql`INSERT INTO "Organisation"(id,name,slug) VALUES(${id},${title},${handle}) ON CONFLICT DO NOTHING RETURNING id`,
      )
    ).length,
    "Workspace address already taken.",
  );
  await q(
    sql`INSERT INTO "Membership"(org,uid,role) VALUES(${id},${uid},'OWNER') RETURNING org`,
  );
  await q(
    sql`INSERT INTO "BusinessProfile"(org,data) VALUES(${id},${json({ business: title, zone: timezone, color: "#007859", logo: "" })}::jsonb) RETURNING org`,
  );
  await log(q, uid, "workspace_created", id);
  return id;
}
export async function settings(
  db: Database,
  uid: string,
  value: string,
  raw: unknown,
) {
  const a = z.record(z.string(), z.unknown()).parse(raw),
    org = z.uuid().parse(a.org),
    kind = z.string().parse(a.kind),
    session = digest(value);
  const q = db.query;
  const role = await authorize(q, uid, org, "read");
  const admin = ["OWNER", "ADMIN"].includes(role);
  if (kind === "read") {
    const [info] = await q<{
      person: Record<string, string>;
      prefs: Record<string, string>;
      business: Record<string, string>;
      password: boolean;
      factor: boolean;
      remaining: number;
      denied: string[];
    }>(
      sql`SELECT jsonb_build_object('fullName',p.data->>'fullName','job',p.data->>'job','phone',p.data->>'phone','photo',p.data->>'photo','email',u.email) person,m.preferences prefs,b.data business,u.password IS NOT NULL password,u.factor IS NOT NULL factor,cardinality(u.recovery) remaining,m.denied FROM "Membership" m JOIN "User" u ON m.uid=u.id JOIN "Onboarding" p ON m.uid=p.uid JOIN "BusinessProfile" b ON m.org=b.org WHERE m.uid=${uid} AND m.org=${org}`,
    );
    const developer = admin && !info.denied.includes("Integrations");
    return {
      ...info,
      business:
        admin && !info.denied.includes("Preferences")
          ? info.business
          : { zone: info.business.zone, dateFormat: info.business.dateFormat },
      developer,
      sessions: await q(
        sql`SELECT sid,device,created AT TIME ZONE 'UTC' AS created,expires AT TIME ZONE 'UTC' AS expires,hash=${session} AS current FROM "Session" WHERE uid=${uid} AND expires>now() ORDER BY created DESC`,
      ),
      history: await q(
        sql`SELECT event,created AT TIME ZONE 'UTC' AS created FROM "AuditLog"  WHERE uid=${uid} AND (org IS NULL OR org=${org}) AND (event LIKE 'security.%' OR event IN ('signed_in','signed_out','password_reset','verified') OR event LIKE 'settings.%') ORDER BY created DESC LIMIT 60`,
      ),
      archived: await q(
        sql`SELECT o.id,o.name FROM "Organisation" o JOIN "Membership" m ON o.id=m.org WHERE o.archived AND m.uid=${uid} AND m.active AND role='OWNER'`,
      ),
      keys: developer
        ? await q(
            sql`SELECT id,uid,name,scope,hint,expires,expires<=now() AS expired,used,revoked FROM "AccessKey" WHERE org=${org} ORDER BY expires DESC`,
          )
        : [],
      hooks: developer
        ? await q(
            sql`SELECT id,name,state,version,digest IS NOT NULL AS enabled FROM "Workflow" WHERE org=${org} AND kind='Webhook'`,
          )
        : [],
      deliveries: developer
        ? await q(
            sql`SELECT w.name,r.created,r.state FROM "FlowRun" r JOIN "Workflow" w ON w.id=r.flow AND w.org=r.org WHERE r.org=${org} AND w.kind='Webhook' ORDER BY r.created DESC LIMIT 50`,
          )
        : [],
      lab:
        process.env.NODE_ENV === "development" &&
        !process.env.DATABASE_URL &&
        role === "OWNER",
    };
  }
  if (kind === "notifications")
    return {
      notes: await q(
        sql`SELECT key,body,category,seen,archived,created AT TIME ZONE 'UTC' AS created FROM "Notification" WHERE uid=${uid} AND org=${org} AND release<=now() ORDER BY created DESC`,
      ),
    };
  if (kind === "hook") {
    await authorize(q, uid, org, "manage", "Integrations");
    requireOk(a.confirm === true);
    const result = await workflows(db, uid, org, {
      kind: z.enum(["rotate", "revoke"]).parse(a.action),
      id: a.id,
      version: a.version,
    });
    await log(q, uid, "settings.webhook." + a.action, org);
    return result;
  }
  if (
    ["password", "prepare", "enable", "disable", "codes", "lab"].includes(kind)
  )
    await limit(q, "security:" + uid, 12);
  return db.transaction(async (q) => {
    const [user] = await q<{ password: string | null; factor: string | null }>(
      sql`SELECT password,factor FROM "User" WHERE id=${uid} AND EXISTS(SELECT 1 FROM "Session" WHERE hash=${session} AND uid=${uid} AND expires>now()) FOR UPDATE`,
    );
    if (!user) throw new Problem("Session expired.", 401);
    await authorize(q, uid, org, "read");
    const audit = (event: string) => log(q, uid, "settings." + event, org);
    const refresh = () =>
      q(
        sql`UPDATE "User" SET revision=revision+1 WHERE id=${uid} RETURNING id`,
      );
    if (kind === "lab") {
      await authorize(q, uid, org, "ownership");
      requireOk(
        process.env.NODE_ENV === "development" && !process.env.DATABASE_URL,
      );
      const id = randomUUID(),
        password = randomBytes(18).toString("base64url"),
        email = "security-" + id + "@relay.test";
      await q(
        sql`INSERT INTO "User"(id,email,password,verified) VALUES(${id},${email},${await hash(password)},now()) RETURNING id`,
      );
      const test = await create(
        q,
        id,
        "Security sandbox",
        "security-" + id,
        "Asia/Kolkata",
      );
      await q(
        sql`INSERT INTO "Onboarding"(uid,org,data,completed,step) VALUES(${id},${test},'{"fullName":"Security Tester","photo":""}',now(),5) RETURNING uid`,
      );
      await audit("lab");
      return { once: email + " / " + password };
    }
    if (kind === "revoke") {
      requireOk(a.confirm === true);
      requireOk(
        (
          await q(
            sql`DELETE FROM "Session" WHERE sid=${z.uuid().parse(a.sid)} AND uid=${uid} AND hash<>${session} RETURNING uid`,
          )
        ).length,
      );
      await log(q, uid, "security.revoked");
      return {};
    }
    if (["password", "prepare", "enable", "disable", "codes"].includes(kind)) {
      requireOk(
        a.confirm === true &&
          (await passwordMatches(
            z.string().max(128).parse(a.password),
            user.password,
          )),
        "Confirm your current password.",
      );
      const code = z
        .string()
        .max(64)
        .parse(a.code ?? "");
      const codes = Array.from({ length: 8 }, () =>
          randomBytes(10).toString("hex"),
        ),
        hashes = codes.map(recoveryHash);
      if (kind === "prepare") {
        requireOk(!user.factor);
        const secret = seed(),
          pending = await seal(
            uid,
            json({ secret, hashes, expiry: Date.now() + 600000 }),
          );
        await q(
          sql`UPDATE "User" SET pending=${pending},counter=-1 WHERE id=${uid} RETURNING id`,
        );
        return { secret, codes };
      }
      if (kind === "enable")
        requireOk(
          !user.factor && a.saved === true,
          "Save your recovery codes first.",
        );
      if (kind === "disable" || kind === "codes") requireOk(user.factor);
      requireOk(
        await verifyFactor(q, uid, code, kind === "enable"),
        "Invalid, expired or already used code.",
      );
      if (kind === "disable")
        await q(
          sql`UPDATE "User" SET factor=NULL,pending=NULL,recovery='{}',counter=-1 WHERE id=${uid} RETURNING id`,
        );
      if (kind === "password") {
        const encoded = await hash(z.string().parse(a.next));
        await q(
          sql`UPDATE "User" SET password=${encoded},pending=NULL WHERE id=${uid} RETURNING id`,
        );
        await q(
          sql`DELETE FROM "PasswordReset" WHERE uid=${uid} RETURNING uid`,
        );
      }
      if (kind === "codes")
        await q(
          sql`UPDATE "User" SET recovery=ARRAY(SELECT jsonb_array_elements_text(${json(hashes)}::jsonb)) WHERE id=${uid} RETURNING id`,
        );
      await q(
        sql`DELETE FROM "Session" WHERE uid=${uid} AND hash<>${session} RETURNING uid`,
      );
      await log(q, uid, "security." + kind);
      return kind === "codes" ? { codes } : {};
    }
    if (kind === "bulk") {
      const set = z.enum(["archive", "restore", "read", "unread"]).parse(a.set),
        keys = z.array(z.string().max(500)).min(1).max(500).parse(a.keys);
      await q(
        sql`UPDATE "Notification" SET ${set === "archive" || set === "restore" ? sql`archived=${set === "archive"}` : sql`seen=${set === "read"}`} WHERE org=${org} AND uid=${uid} AND release<=now() AND key IN (${Prisma.join(keys)}) RETURNING key`,
      );
      return {};
    }
    if (kind === "restore") {
      requireOk(a.confirm === true);
      const target = z.uuid().parse(a.target);
      requireOk(
        (
          await q(
            sql`UPDATE "Organisation" SET archived=false,revision=revision+1 WHERE id=${target} AND archived AND EXISTS(SELECT 1 FROM "Membership" WHERE org=${target} AND uid=${uid} AND active AND role='OWNER') RETURNING id`,
          )
        ).length,
      );
      await log(q, uid, "settings.restore", target);
      return { reload: true };
    }
    if (kind === "personal" || kind === "alerts") {
      await authorize(q, uid, org, "read", "Preferences");
      let prefs;
      if (kind === "personal") {
        const { language, zone, ...person } = personal.parse(a.data);
        prefs = { language, zone };
        await q(
          sql`UPDATE "Onboarding" SET data=data||${json(person)}::jsonb WHERE uid=${uid} RETURNING uid`,
        );
      } else {
        prefs = alerts.parse(a.data);
        requireOk(
          (!prefs.from && !prefs.until) ||
            (prefs.from && prefs.until && prefs.from !== prefs.until),
          "Choose two different quiet hours or clear both.",
        );
      }
      await q(
        sql`UPDATE "Membership" SET preferences=preferences||${json(prefs)}::jsonb WHERE uid=${uid} AND org=${org} RETURNING uid`,
      );
      await refresh();
      await audit(kind);
      return { reload: true };
    }
    if (kind === "create") {
      await authorize(q, uid, org, "manage", "Preferences");
      const target = await create(
        q,
        uid,
        name.parse(a.name),
        slug.parse(a.slug),
        zone.parse(a.zone),
      );
      await selectWorkspace(q, value, target);
      return { reload: true };
    }
    if (["archive", "rename", "business"].includes(kind)) {
      await authorize(
        q,
        uid,
        org,
        kind === "archive" ? "ownership" : "manage",
        "Preferences",
      );
      if (kind === "archive") {
        requireOk(a.confirm === true);
        requireOk(
          (
            await q(
              sql`SELECT 1 FROM "Membership" m JOIN "Organisation" o ON o.id=m.org WHERE m.uid=${uid} AND m.active AND NOT o.archived AND m.org<>${org}`,
            )
          ).length,
          "Create another workspace before archiving this one.",
        );
        await q(
          sql`UPDATE "Organisation" SET archived=true WHERE id=${org} RETURNING id`,
        );
      } else if (kind === "rename")
        await q(
          sql`UPDATE "Organisation" SET name=${name.parse(a.name)} WHERE id=${org} RETURNING id`,
        );
      else {
        const data = business.parse(a.data);
        requireOk(
          (!data.opens && !data.closes) ||
            (data.opens && data.closes && data.opens < data.closes),
          "Check business hours.",
        );
        await q(
          sql`UPDATE "BusinessProfile" SET data=data||${json(data)}::jsonb WHERE org=${org} RETURNING org`,
        );
      }
      await q(
        sql`UPDATE "Organisation" SET revision=revision+1 WHERE id=${org} RETURNING id`,
      );
      await audit(kind);
      return { reload: true };
    }
    if (["data", "backup", "validate"].includes(kind)) {
      await authorize(q, uid, org, "ownership");
      if (kind === "validate") return { count: validateBackup(a.backup, org) };
      const result = await snapshot(q, org, kind === "backup");
      if (kind === "backup") {
        requireOk(a.confirm === true);
        await audit(kind);
        return { backup: result };
      }
      return {
        bytes: result.bytes,
        imports: await q(
          sql`SELECT id,accepted,rejected,created AT TIME ZONE 'UTC' AS created FROM "ImportHistory" WHERE org=${org} ORDER BY created DESC LIMIT 100`,
        ),
      };
    }
    const keyRole = await authorize(q, uid, org, "manage", "Integrations");
    requireOk(a.confirm === true);
    const id = kind === "issue" ? randomUUID() : z.uuid().parse(a.id);
    const token = "rly_" + randomBytes(32).toString("base64url"),
      hint = token.slice(-5);
    if (kind === "issue") {
      await feature(q,org,"api");
      const scope = z.enum(scopes).parse(a.scope),
        days = z.coerce.number().int().min(1).max(365).parse(a.days);
      await authorize(
        q,
        uid,
        org,
        "manage",
        scope === "tasks"
          ? "Tasks"
          : scope === "contacts"
            ? "CRM"
            : "Preferences",
      );
      await q(
        sql`INSERT INTO "AccessKey"(id,org,uid,name,hash,hint,scope,expires) VALUES(${id},${org},${uid},${name.parse(a.name)},${digest(token)},${hint},${scope},now()+${days}::int*interval '1 day') RETURNING id`,
      );
    } else {
      requireOk(kind === "rotate" || kind === "retire");
      requireOk(
        (
          await q(
            sql`UPDATE "AccessKey" SET ${kind === "retire" ? sql`revoked=now()` : sql`hash=${digest(token)},hint=${hint}`} WHERE org=${org} AND id=${id} AND revoked IS NULL AND (uid=${uid} OR ${keyRole === "OWNER" && kind === "retire"}) AND (${kind === "retire"} OR expires>now()) RETURNING id`,
          )
        ).length,
      );
    }
    await audit(kind);
    return kind === "retire" ? {} : { once: token };
  });
}
