import { randomUUID, randomBytes } from "node:crypto";
import { z } from "zod";
import { sql, type Database, type Query } from "./db";
import { hash, log, Problem } from "./auth";
import { authorize } from "./workspace";
import { email } from "./fields";
import { crm } from "./crm";
import {
  roles,
  modules,
  type Person,
  type Unit,
  type Work,
  type Directory,
} from "./team-model";

function check(ok: unknown, msg = "Workspace access denied."): asserts ok {
  if (!ok) throw new Problem(msg, 403);
}
const id = z.uuid(),
  short = z.string().trim().max(60),
  roleType = z.enum(roles);
async function directory(
  q: Query,
  org: string,
  manager: boolean,
  viewer: string,
) {
  const members = await q<Person>(
    sql`SELECT m.uid,m.role::text role,m.active,m.available,m.alias,m.department,m.squad,m.visited,coalesce(nullif(m.alias,''),nullif(o.data->>'fullName',''),u.email) name,CASE WHEN ${manager} THEN u.email ELSE '' END email,CASE WHEN ${manager} OR m.uid=${viewer} THEN m.denied ELSE '{}'::text[] END denied,0 AS load FROM "Membership" m JOIN "User" u ON m.uid=u.id LEFT JOIN "Onboarding" o ON o.uid=m.uid WHERE m.org=${org} ORDER BY m.uid`,
  );
  const work = manager
    ? await q<Work>(sql`SELECT c.id,c.data->>'name' AS name,c.owner,'CRM' kind FROM "Contact" c JOIN "Lead" l ON c.org=l.org AND c.id=l.contact WHERE c.org=${org} AND NOT c.archived AND l.stage NOT IN ('won','lost')
UNION ALL SELECT t.id,t.title,t.assignee,'Tasks' FROM "Task" t WHERE t.org=${org} AND NOT t.done AND NOT EXISTS(SELECT 1 FROM "FollowUp" f WHERE f.org=t.org AND f.task=t.id AND f.cancelled)
UNION ALL SELECT id,'Website · '||left(id,8),assignee,'Inbox' FROM "BotThread" WHERE org=${org} AND status<>'Resolved' ORDER BY 2,1`)
    : [];
  const people = new Map(members.map((p) => [p.uid, p]));
  for (const w of work) {
    const p = people.get(w.owner || "");
    if (p) p.load++;
  }
  return { members, work };
}
async function notify(
  q: Query,
  org: string,
  uid: string,
  key: string,
  body: string,
) {
  await q(
    sql`INSERT INTO "Notification"(org,uid,key,body) VALUES(${org},${uid},${key},${body}) ON CONFLICT DO NOTHING RETURNING key`,
  );
}
async function qaUsers(q: Query) {
  const result = [];
  const org = randomUUID(),
    other = randomUUID();
  for (const target of [org, other]) {
    await q(
      sql`INSERT INTO "Organisation"(id,name,slug) VALUES(${target},${target === org ? "Team lab" : "Isolation lab"},${"lab-" + target.slice(0, 12)}) RETURNING id`,
    );
    await q(
      sql`INSERT INTO "BusinessProfile"(org,data) VALUES(${target},'{"business":"Team lab","zone":"Asia/Kolkata","color":"#008762","logo":""}') RETURNING org`,
    );
  }
  for (const role of roles) {
    const uid = randomUUID(),
      password = randomBytes(18).toString("base64url"),
      address = "lab-" + uid + "@relay.test";
    await q(
      sql`INSERT INTO "User"(id,email,password,verified) VALUES(${uid},${address},${await hash(password)},now()) RETURNING id`,
    );
    await q(
      sql`INSERT INTO "Onboarding"(uid,org,data,completed,step) VALUES(${uid},${org},${JSON.stringify({ fullName: "QA " + role, photo: "" })}::jsonb,now(),5) RETURNING uid`,
    );
    await q(
      sql`INSERT INTO "Membership"(uid,org,role) VALUES(${uid},${org},${role}::"Role") RETURNING uid`,
    );
    if (role === "OWNER")
      await q(
        sql`INSERT INTO "Membership"(uid,org,role) VALUES(${uid},${other},'OWNER') RETURNING uid`,
      );
    if (role === "AGENT")
      await q(
        sql`INSERT INTO "Task"(org,id,title,description,priority,due,assignee) VALUES(${org},${randomUUID()},'QA · welcome','Synthetic task','Normal','',${uid}) RETURNING id`,
      );
    result.push({ email: address, password, role });
  }
  return result;
}
export async function team(
  db: Database,
  uid: string,
  raw: unknown,
): Promise<Directory> {
  const a = z.record(z.string(), z.unknown()).parse(raw),
    org = id.parse(a.org),
    kind = z
      .enum([
        "read",
        "invite",
        "accept",
        "revoke",
        "edit",
        "transfer",
        "unit",
        "post",
        "route",
        "qa",
        "availability",
      ])
      .parse(a.kind);
  return db.transaction(async (q) => {
    const [space] = await q<{ rotation: number; units: Unit[] }>(
      sql`SELECT rotation,units FROM "Organisation" WHERE id=${org} ${kind === "read" ? sql`` : sql`FOR UPDATE`}`,
    );
    const role = await authorize(q, uid, org, "read"),
      admin = role === "OWNER" || role === "ADMIN",
      manager = admin || role === "MANAGER";
    const audit = (event: string) => log(q, uid, event, org);
    let qa: Directory["qa"];
    if (["invite", "revoke", "edit", "transfer", "unit"].includes(kind))
      await authorize(q, uid, org, "manage", "Team");
    if (kind === "qa") {
      check(
        process.env.NODE_ENV === "development" &&
          !process.env.DATABASE_URL &&
          role === "OWNER",
      );
      qa = await qaUsers(q);
      await audit("team.qa.created");
    }
    if (kind === "availability") {
      await q(
        sql`UPDATE "Membership" SET available=${z.boolean().parse(a.available)} WHERE org=${org} AND uid=${uid} RETURNING uid`,
      );
      await audit("team.availability · " + String(a.available));
    }
    if (kind === "accept") {
      const target = id.parse(a.target);
      const [accepted] = await q<{ role: string }>(
        sql`UPDATE "Invitation" SET accepted=now() WHERE org=${target} AND org IN (SELECT id FROM "Organisation" WHERE NOT archived) AND email=(SELECT email FROM "User" WHERE id=${uid} AND verified IS NOT NULL) AND role<>'OWNER' AND accepted IS NULL AND revoked IS NULL AND expires>now() RETURNING role::text role`,
      );
      check(accepted, "Invitation unavailable.");
      check(
        (
          await q(
            sql`INSERT INTO "Membership"(uid,org,role) VALUES(${uid},${target},${accepted.role}::"Role") ON CONFLICT DO NOTHING RETURNING uid`,
          )
        ).length,
        "Already a member. Contact your administrator.",
      );
      await log(q, uid, "team.accepted · " + accepted.role, target);
    }
    if (kind === "invite" || kind === "revoke") {
      const address = email.parse(a.email);
      if (kind === "invite") {
        const rank = roleType.parse(a.role);
        check(rank !== "OWNER" && (role === "OWNER" || rank !== "ADMIN"));
        check(
          !(
            await q(
              sql`SELECT uid FROM "Membership" m JOIN "User" u ON u.id=m.uid WHERE m.org=${org} AND u.email=${address}`,
            )
          ).length,
          "Member already exists.",
        );
        check(
          (
            await q(
              sql`INSERT INTO "Invitation"(hash,org,email,role,expires) VALUES(${randomUUID()},${org},${address},${rank}::"Role",now()+interval '7 days') ON CONFLICT(org,email) DO UPDATE SET hash=excluded.hash,role=excluded.role,expires=excluded.expires,revoked=NULL WHERE "Invitation".accepted IS NULL AND ("Invitation".revoked IS NOT NULL OR "Invitation".expires<=now()) RETURNING org`,
            )
          ).length,
          "Invitation already pending.",
        );
        await audit("team.invite · " + address + " · " + rank);
      } else {
        check(
          (
            await q(
              sql`UPDATE "Invitation" SET revoked=now() WHERE org=${org} AND email=${address} AND revoked IS NULL AND accepted IS NULL AND (${role === "OWNER"} OR role NOT IN ('ADMIN','OWNER')) RETURNING org`,
            )
          ).length,
        );
        await audit("team.revoked · " + address);
      }
    }
    if (kind === "unit") {
      const type = z.enum(["department", "squad"]).parse(a.type),
        name = short.min(1).parse(a.name),
        remove = a.remove === true;
      const units = space.units.filter(
        (u) => u.name !== name || u.type !== type,
      );
      if (remove)
        check(
          !(
            await q(
              sql`SELECT uid FROM "Membership" WHERE org=${org} AND (CASE WHEN ${type}::text='squad' THEN squad ELSE department END)=${name}`,
            )
          ).length,
          "Reassign members first.",
        );
      else {
        check(units.length === space.units.length, "Already exists.");
        units.push({ name, type });
      }
      await q(
        sql`UPDATE "Organisation" SET units=${JSON.stringify(units)}::jsonb WHERE id=${org} RETURNING id`,
      );
      await audit(
        "team." + type + (remove ? ".deleted" : ".added") + " · " + name,
      );
    }
    if (kind === "edit" || kind === "transfer") {
      const target = id.parse(a.target);
      const [old] = await q<Person>(
        sql`SELECT role::text role,active,denied FROM "Membership" WHERE org=${org} AND uid=${target} FOR UPDATE`,
      );
      check(old && old.role !== "OWNER" && uid !== target);
      if (kind === "transfer") {
        check(role === "OWNER" && old.active && a.confirm === true);
        await q(
          sql`UPDATE "Membership" SET role=CASE WHEN uid=${uid} THEN 'ADMIN' ELSE 'OWNER' END::"Role",denied='{}' WHERE org=${org} AND uid IN (${uid},${target}) RETURNING uid`,
        );
        await audit("team.ownership · " + target);
      } else {
        const rank = roleType.parse(a.role),
          active = z.boolean().parse(a.active),
          available = z.boolean().parse(a.available),
          alias = short.parse(a.alias),
          department = short.parse(a.department),
          squad = short.parse(a.squad);
        check(
          rank !== "OWNER" &&
            (role === "OWNER" ||
              (old.role !== "ADMIN" &&
                rank !== "ADMIN" &&
                roles.indexOf(rank) >= roles.indexOf(old.role))),
        );
        for (const type of ["department", "squad"] as const) {
          const name = type === "department" ? department : squad;
          check(
            !name ||
              space.units.some((u) => u.type === type && u.name === name),
            "Unknown group.",
          );
        }
        const denied =
          role === "OWNER"
            ? z.array(z.enum(modules)).max(modules.length).parse(a.denied)
            : old.denied;
        await q(
          sql`UPDATE "Membership" SET role=${rank}::"Role",active=${active},available=${available},alias=${alias},department=${department},squad=${squad},denied=ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(denied)}::jsonb)) WHERE uid=${target} AND org=${org} RETURNING uid`,
        );
        await audit(
          "team.member · " +
            target +
            " · " +
            old.role +
            " → " +
            rank +
            " · " +
            (active ? "active" : "inactive") +
            " · permissions denied: " +
            (denied.join(", ") || "none"),
        );
      }
    }
    if (kind === "post") {
      await authorize(q, uid, org, "reply", "Discussion");
      const key = randomUUID(),
        body = z.string().trim().min(1).max(2000).parse(a.body),
        mentions = [...new Set(z.array(id).max(20).parse(a.mentions))],
        parent = id.nullable().parse(a.parent);
      const targets = new Set(mentions);
      if (parent) {
        const [root] = await q<{ uid: string }>(
          sql`SELECT uid FROM "TeamPost" WHERE org=${org} AND id=${parent} AND parent IS NULL`,
        );
        check(root);
        targets.add(root.uid);
      }
      for (const person of targets) {
        if (person === uid) continue;
        if (mentions.includes(person)) await authorize(q, person, org, "read");
        if (
          (
            await q(
              sql`SELECT uid FROM "Membership" WHERE uid=${person} AND org=${org} AND active`,
            )
          ).length
        )
          await notify(
            q,
            org,
            person,
            "discussion:" + key,
            mentions.includes(person)
              ? "You were mentioned in Team Members"
              : "New reply in Team Members",
          );
      }
      await q(
        sql`INSERT INTO "TeamPost"(org,id,uid,body,parent,mentions) VALUES(${org},${key},${uid},${body},${parent},ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(mentions)}::jsonb))) RETURNING id`,
      );
      await audit(parent ? "discussion.reply" : "discussion.note");
    }
    if (kind === "route") {
      await authorize(q, uid, org, "assign", "Team");
      const mode = z.enum(["round", "load", "manual"]).parse(a.mode),
        items = z
          .array(
            z.object({
              id,
              kind: z.enum(["CRM", "Inbox", "Tasks"]),
              owner: id.nullable(),
            }),
          )
          .min(1)
          .max(100)
          .parse(a.items);
      const { members, work } = await directory(q, org, true, uid);
      let cursor = space.rotation;
      for (const item of items) {
        const index = work.findIndex(
          (w) =>
            w.id === item.id && w.kind === item.kind && w.owner === item.owner,
        );
        check(index >= 0, "Work changed. Refresh selection.");
        const w = work.splice(index, 1)[0];
        await authorize(q, uid, org, "assign", w.kind);
        const pool = members.filter(
          (m) =>
            m.active &&
            m.available &&
            m.role !== "VIEWER" &&
            !m.denied.includes(w.kind) &&
            (!a.squad || m.squad === a.squad),
        );
        check(pool.length, "No available member.");
        const next =
          mode === "manual"
            ? pool.find((m) => m.uid === a.target)
            : mode === "round"
              ? pool[cursor++ % pool.length]
              : pool.sort((a, b) => a.load - b.load)[0];
        check(next, "Select an available member.");
        if (w.owner === next.uid) continue;
        const prev = members.find((m) => m.uid === w.owner);
        if (prev) prev.load--;
        next.load++;
        if (w.kind === "CRM") {
          const [ref] = await q(
            sql`SELECT id,version FROM "Contact" WHERE org=${org} AND id=${w.id} AND owner IS NOT DISTINCT FROM ${w.owner}::text FOR UPDATE`,
          );
          check(ref, "Lead changed.");
          await crm(
            { query: q, transaction: (fn) => fn(q), close: async () => {} },
            uid,
            org,
            {
              kind: "bulk",
              operation: "assign",
              items: [ref],
              value: next.uid,
            },
          );
        } else {
          const updated = await q(
            w.kind === "Inbox"
              ? sql`UPDATE "BotThread" SET assignee=${next.uid},modified=now() WHERE org=${org} AND id=${w.id} AND status<>'Resolved' AND assignee IS NOT DISTINCT FROM ${w.owner}::text RETURNING id`
              : sql`UPDATE "Task" SET assignee=${next.uid},version=version+1 WHERE org=${org} AND id=${w.id} AND assignee=${w.owner} AND NOT done RETURNING id`,
          );
          check(updated.length, "Assignment changed.");
          if (w.kind === "Tasks")
            await q(
              sql`DELETE FROM "Notification" WHERE org=${org} AND uid=${w.owner} AND (key LIKE ${"due:" + w.id + ":%"} OR key=${"follow:" + w.id}) RETURNING key`,
            );
          await notify(
            q,
            org,
            next.uid,
            "assigned:" + randomUUID(),
            w.kind + " assigned · " + w.name,
          );
        }
        await audit("assignment." + w.kind + " · " + w.id + " → " + next.uid);
      }
      await q(
        sql`UPDATE "Organisation" SET rotation=${cursor}::int WHERE id=${org} RETURNING id`,
      );
    }
    return {
      ...(await directory(q, org, manager, uid)),
      qa,
      units: space.units,
      incoming: await q<Directory["incoming"][number]>(
        sql`SELECT i.org,o.name,i.role::text role FROM "Invitation" i JOIN "Organisation" o ON i.org=o.id JOIN "User" u ON u.email=i.email WHERE u.id=${uid} AND i.accepted IS NULL AND i.revoked IS NULL AND i.expires>now()`,
      ),
      invites: admin
        ? await q<Directory["invites"][number]>(
            sql`SELECT email,role::text role,expires AT TIME ZONE 'UTC' AS expires,CASE WHEN accepted IS NOT NULL THEN 'Accepted' WHEN revoked IS NOT NULL THEN 'Revoked' WHEN expires<=now() THEN 'Expired' ELSE 'Pending' END status FROM "Invitation" WHERE org=${org} ORDER BY expires DESC`,
          )
        : [],
      posts: await q<Directory["posts"][number]>(
        sql`SELECT id,uid,parent,mentions,body,created FROM "TeamPost" WHERE org=${org} ORDER BY created DESC`,
      ),
      audit: admin
        ? await q<Directory["audit"][number]>(
            sql`SELECT id,uid,event,created AT TIME ZONE 'UTC' AS created FROM "AuditLog" WHERE org=${org} ORDER BY created DESC`,
          )
        : [],
    };
  });
}
