import { randomUUID } from "node:crypto";
import { sql, type Query, type Database } from "./db";
import { Problem, log } from "./auth";
import { schema, draft, defaults, type FormDataShape } from "./fields";
export type Role = "OWNER" | "ADMIN" | "MANAGER" | "AGENT" | "VIEWER";
const permissions = {
  read: ["OWNER", "ADMIN", "MANAGER", "AGENT", "VIEWER"],
  manage: ["OWNER", "ADMIN"],
  assign: ["OWNER", "ADMIN", "MANAGER"],
  reply: ["OWNER", "ADMIN", "MANAGER", "AGENT"],
  ownership: ["OWNER"],
};
export async function authorize(
  q: Query,
  uid: string,
  org: string,
  action: keyof typeof permissions, area?:import("./team-model").Area,
) {
  const [m] = await q<{ role: Role }>(
    sql`SELECT role::text AS role FROM "Membership" WHERE uid=${uid} AND org=${org} AND active AND org IN (SELECT id FROM "Organisation" WHERE NOT archived) AND NOT (coalesce(${area??null}::text,'')=ANY(denied))`,
  );
  if (!m || !permissions[action].includes(m.role))
    throw new Problem("Workspace access denied.", 403);
  return m.role;
}
export async function platformAdmin(q: Query, uid: string) {
  if (
    !(await q(sql`SELECT id FROM "User" WHERE id=${uid} AND "superAdmin"=true`))
      .length
  )
    throw new Problem("Administrator access required.", 403);
}
export async function progress(q: Query, uid: string) {
  const [row] = await q<{ data: FormDataShape; step: number; version: number }>(
    sql`SELECT data,step,version FROM "Onboarding" WHERE uid=${uid}`,
  );
  return row || { data: defaults, step: 0, version: 0 };
}
export async function save(
  db: Database,
  uid: string,
  version: number,
  step: number,
  input: unknown,
  finish: boolean,
) {
  const data = finish ? schema.parse(input) : draft.parse(input);
  if (
    !Number.isInteger(step) ||
    step < 0 ||
    step > 5 ||
    !Number.isSafeInteger(version)
  )
    throw new Problem("Invalid progress.");
  return db.transaction(async (q) => {
    await q(
      sql`INSERT INTO "Onboarding"(uid,data) VALUES(${uid},'{}'::jsonb) ON CONFLICT(uid) DO NOTHING RETURNING uid`,
    );
    const [result] = await q<{ version: number }>(
      sql`UPDATE "Onboarding" SET data=${JSON.stringify(data)}::jsonb, step=${step}::integer,version=version+1 WHERE uid=${uid} AND version=${version}::integer AND completed IS NULL RETURNING version`,
    );
    if (!result)
      throw new Problem(
        "Progress changed in another tab. Refresh to resume.",
        409,
      );
    if (finish) {
      const { workspace, slug, fullName, photo, job, ...business } =
        schema.parse(data);
      const org = randomUUID();
      if (
        !(
          await q(
            sql`INSERT INTO "Organisation"(id,name,slug) VALUES(${org},${workspace},${slug}) ON CONFLICT(slug) DO NOTHING RETURNING id`,
          )
        ).length
      )
        throw new Problem("That workspace slug is taken. Choose another.", 409);
      await q(
        sql`INSERT INTO "Membership"(uid,org,role) VALUES(${uid},${org},'OWNER') RETURNING uid`,
      );
      await q(
        sql`INSERT INTO "BusinessProfile"(org,data) VALUES(${org},${JSON.stringify(business)}::jsonb) RETURNING org`,
      );
      await q(
        sql`UPDATE "Onboarding" SET completed=now(),org=${org},step=5 WHERE uid=${uid} RETURNING uid`,
      );
      await log(q, uid, "workspace_created", org);
    }
    return result;
  });
}
export async function dashboard(q: Query, uid: string, requested?: string) {
  const list = await q<{ id: string; name: string; slug: string }>(
    sql`SELECT o.id,o.name,o.slug FROM "Organisation" o JOIN "Membership" m ON o.id=m.org WHERE m.uid=${uid} AND m.active AND NOT o.archived ORDER BY o.created`,
  );
  const org = requested ?? list[0]?.id;
  if (!org) throw new Problem("No workspace membership.", 403);
  const role = await authorize(q, uid, org, "read");
  const [profile] = await q<{
    currency?:string; dateFormat?:string; personalZone?:string; locale?:string; restricted?:string[]; openNow?:boolean;
    business: string;
    color: string;
    logo: string;
    zone: string;
  }>(
    sql`SELECT m.denied AS restricted,m.preferences->>'zone' AS "personalZone",m.preferences->>'language' AS locale,
    CASE WHEN b.data ? 'days' THEN (b.data->>'available')::boolean
      AND (b.data->'days') ? to_char(now() AT TIME ZONE (b.data->>'zone'),'Dy')
      AND NOT ((b.data->'holidays') ? to_char(now() AT TIME ZONE (b.data->>'zone'),'YYYY-MM-DD'))
      AND (b.data->>'opens'='' OR (to_char(now() AT TIME ZONE (b.data->>'zone'),'HH24:MI')>=b.data->>'opens' AND to_char(now() AT TIME ZONE (b.data->>'zone'),'HH24:MI')<b.data->>'closes'))
      ELSE NULL END AS "openNow",b.data->>'currency' AS currency,b.data->>'dateFormat' AS "dateFormat",b.data->>'business' AS business,b.data->>'color' AS color,b.data->>'logo' AS logo,b.data->>'zone' AS zone FROM "BusinessProfile" b JOIN "Membership" m ON b.org=m.org WHERE b.org=${org} AND m.uid=${uid}`,
  );
  if (!profile) throw new Problem("Workspace unavailable.", 403);
  const { data } = await progress(q, uid);
  return { list, org, role, profile, name: data.fullName, photo: data.photo };
}
