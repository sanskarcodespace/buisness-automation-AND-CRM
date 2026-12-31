import {
  randomBytes,
  randomUUID as id,
  scrypt,
  createHash,
  timingSafeEqual,
} from "node:crypto";
import { sql, type Database, type Query } from "./db";
import {verifyFactor} from "./factor";
import { email, password, token } from "./fields";
export class Problem extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export const digest = (s: string) =>
  createHash("sha256").update(s).digest("hex");
const secret = () => randomBytes(32).toString("hex");
const derive = (p: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(
      p,
      salt,
      64,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  );
export async function passwordMatches(value:string,encoded:string|null){
 if(!encoded)return false
 const [salt,key]=encoded.split(":")
 return timingSafeEqual(await derive(value,salt),Buffer.from(key,"hex"))
}
export async function hash(p: string) {
  const salt = secret();
  return salt + ":" + (await derive(password.parse(p), salt)).toString("hex");
}
export async function limit(q: Query, key: string, max: number) {
  const k = digest(key);
  const [row] = await q<{ hits: number }>(
    sql`INSERT INTO "RateLimit" ("key",hits,expires) VALUES (${k},1,now()+interval '15 minutes') ON CONFLICT ("key") DO UPDATE SET hits=CASE WHEN "RateLimit".expires<=now() THEN 1 ELSE "RateLimit".hits+1 END,expires=CASE WHEN "RateLimit".expires<=now() THEN excluded.expires ELSE "RateLimit".expires END RETURNING hits`,
  );
  if (row.hits > max)
    throw new Problem("Too many attempts. Try again in 15 minutes.", 429);
}
export async function log(
  q: Query,
  uid: string,
  event: string,
  org: string | null = null,
) {
  await q(
    sql`INSERT INTO "AuditLog"(id,uid,event,org) VALUES(${id()},${uid},${event},${org}) RETURNING id`,
  );
}
export async function issue(q: Query, uid: string, remember: boolean, device="") {
  const value = secret(),
    seconds = remember ? 2592000 : 43200;
  await q(
    sql`INSERT INTO "Session"(hash,uid,device,expires) VALUES(${digest(value)},${uid},${device.slice(0,240)},now()+${seconds}::integer*interval '1 second') RETURNING uid`,
  );
  await log(q, uid, "signed_in");
  return { value, seconds, remember };
}
export async function current(q: Query, value?: string) {
  if (!value) return null;
  const [user] = await q<{uid:string;email:string;done:boolean;workspace:string|null;expires:Date;access:string}>(
    sql`SELECT s.uid,u.email,p.completed IS NOT NULL AS done,s.expires AT TIME ZONE 'UTC' AS expires,
    (SELECT m.org FROM "Membership" m JOIN "Organisation" o ON o.id=m.org
     WHERE m.uid=s.uid AND m.active AND NOT o.archived ORDER BY (m.org=s.workspace) DESC,o.created,m.org LIMIT 1) AS workspace,
    coalesce((SELECT jsonb_agg(jsonb_build_array(m.org,m.role,m.denied,o.revision,o.archived,u.revision) ORDER BY m.org)::text
       FROM "Membership" m JOIN "Organisation" o ON o.id=m.org WHERE m.uid=s.uid AND m.active),'[]') AS access
    FROM "Session" s JOIN "User" u ON s.uid=u.id LEFT JOIN "Onboarding" p ON p.uid=s.uid
    WHERE s.hash=${digest(value)} AND s.expires>now() AND u.verified IS NOT NULL`)
  if(!user)return null
  const {access,...profile}=user
  // Non-authorising UI revision. Never serialize a cookie or its database lookup key.
  const revision=digest(JSON.stringify(["relay-ui-v1",value,user.uid,user.done,user.workspace,access]))
  return {...profile,revision}
}
export async function selectWorkspace(q:Query,value:string,org:string){
  const rows=await q(sql`UPDATE "Session" s SET workspace=${org} WHERE s.hash=${digest(value)}
    AND s.expires>now() AND EXISTS(SELECT 1 FROM "Membership" m JOIN "Organisation" o ON o.id=m.org WHERE m.uid=s.uid AND m.org=${org} AND m.active AND m.org IN (SELECT id FROM "Organisation" WHERE NOT archived)) RETURNING s.uid`)
  if(!rows.length)throw new Problem("Workspace unavailable.",403)
}
export async function logout(q: Query, value: string) {
  const [s] = await q<{ uid: string }>(
    sql`DELETE FROM "Session" WHERE hash=${digest(value)} RETURNING uid`,
  );
  if (s) await log(q, s.uid, "signed_out");
}
export async function signup(db: Database, address: string, p: string) {
  const mail = email.parse(address),
    encoded = await hash(p);
  return db.transaction(async (q) => {
    const [row] = await q<{ id: string }>(
      sql`INSERT INTO "User"(id,email,password) VALUES(${id()},${mail},${encoded}) ON CONFLICT(email) DO NOTHING RETURNING id`,
    );
    if (!row) return null;
    await log(q, row.id, "registered");
    return makeLink(q, row.id, false);
  });
}
async function makeLink(q: Query, uid: string, reset: boolean) {
  const value = secret(),
    h = digest(value);
  await q(
    reset
      ? sql`INSERT INTO "PasswordReset"(hash,uid,expires) VALUES(${h},${uid},now()+interval '30 minutes') ON CONFLICT(uid) DO UPDATE SET hash=excluded.hash, expires=excluded.expires RETURNING uid`
      : sql`INSERT INTO "VerificationToken"(hash,uid,expires) VALUES(${h},${uid},now()+interval '24 hours') ON CONFLICT(uid) DO UPDATE SET hash=excluded.hash, expires=excluded.expires RETURNING uid`,
  );
  return value;
}
export async function requestLink(
  db: Database,
  address: string,
  reset: boolean,
) {
  return db.transaction(async (q) => {
    const [u] = await q<{ id: string; verified: Date | null }>(
      sql`SELECT id,verified FROM "User" WHERE email=${email.parse(address)} AND password IS NOT NULL FOR UPDATE`,
    );
    return u && !!u.verified === reset ? makeLink(q, u.id, reset) : null;
  });
}
export async function consume(
  db: Database,
  value: string,
  newPassword?: string,
) {
  const h = digest(token.parse(value)),
    encoded = newPassword === undefined ? null : await hash(newPassword);
  return db.transaction(async (q) => {
    const [row] = await q<{ uid: string }>(
      encoded
        ? sql`DELETE FROM "PasswordReset" WHERE hash=${h} AND expires>now() RETURNING uid`
        : sql`DELETE FROM "VerificationToken" WHERE hash=${h} AND expires>now() RETURNING uid`,
    );
    if (!row)
      throw new Problem(
        "This link expired or was already used. Request another link.",
      );
    const uid = row.uid;
    if (encoded) {
      await q(
        sql`UPDATE "User" SET password=${encoded} WHERE id=${uid} RETURNING id`,
      );
      await q(sql`DELETE FROM "Session" WHERE uid=${uid} RETURNING uid`);
      await log(q, uid, "password_reset");
      return null;
    }
    await q(sql`UPDATE "User" SET verified=now() WHERE id=${uid} RETURNING id`);
    await log(q, uid, "verified");
    return issue(q, uid, false);
  });
}
export async function login(
  db: Database,
  address: string,
  p: string,
  remember: boolean, code="", device="",
) {
  const [u] = await db.query<{
    id: string;
    password: string | null;
    verified: Date | null;
  }>(
    sql`SELECT id,password,verified FROM "User" WHERE email=${email.parse(address)}`,
  );
  const [salt, key] = (u?.password || secret() + ":" + "0".repeat(128)).split(
    ":",
  );
  if (
    !timingSafeEqual(await derive(p, salt), Buffer.from(key, "hex")) ||
    !u?.password
  )
    throw new Problem("Email or password is incorrect.", 401);
  if (!u.verified)
    throw new Problem("Verify your email before signing in.", 403);
  return db.transaction(async (q) => {
    if (
      !(
        await q(
          sql`SELECT id FROM "User" WHERE id=${u.id} AND password=${u.password} FOR UPDATE`,
        )
      ).length
    )
      throw new Problem("Please sign in again.", 401);
    if(!await verifyFactor(q,u.id,code)) throw new Problem("Enter a valid authenticator or unused recovery code.",401);
    return issue(q, u.id, remember,device);
  });
}
export async function googleLogin(
  db: Database,
  address: string,
  subject: string,
) {
  const mail = email.parse(address);
  return db.transaction(async (q) => {
    const [account] = await q<{ uid: string }>(
      sql`SELECT uid FROM "Account" WHERE provider='google' AND subject=${subject}`,
    );
    if (account) return issue(q, account.uid, false);
    const uid = id();
    if (
      !(
        await q(
          sql`INSERT INTO "User"(id,email,verified) VALUES(${uid},${mail},now()) ON CONFLICT(email) DO NOTHING RETURNING id`,
        )
      ).length
    )
      throw new Problem("Use the original sign-in method.");
    await q(
      sql`INSERT INTO "Account"(provider,subject,uid) VALUES('google',${subject},${uid}) RETURNING uid`,
    );
    return issue(q, uid, false);
  });
}
