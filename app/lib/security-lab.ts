import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { current, hash, issue, login, Problem } from "./auth";
import { embedded, sql } from "./db";
import { totp } from "./factor";
import { apiRead, settings } from "./settings";

const scenarios = z.enum([
  "TOTP",
  "Recovery codes",
  "Session revocation",
  "API keys",
  "Backup validation",
]);
function check(ok: unknown) {
  if (!ok) throw new Problem("Unexpected security test result.", 500);
}
async function blocked(action: Promise<unknown>, status: number) {
  try {
    await action;
  } catch (e) {
    if (e instanceof Problem && e.status === status) return;
    throw e;
  }
  throw new Problem("Expected the operation to be rejected.", 500);
}

// No caller identifiers, workspace records, session cookies or credentials enter this database.
export async function securityLab(input: unknown) {
  if (process.env.NODE_ENV !== "development" || process.env.DATABASE_URL)
    throw new Problem("Unavailable", 403);
  const scenario = scenarios.parse(input);
  const db = await embedded(true);
  try {
    const q = db.query,
      uid = randomUUID(),
      org = randomUUID(),
      password = randomBytes(24).toString("hex"),
      email = uid + "@relay.test";
    await q(
      sql`INSERT INTO "Organisation"(id,name,slug) VALUES(${org},'Sandbox',${org}) RETURNING id`,
    );
    await q(
      sql`INSERT INTO "BusinessProfile"(org,data) VALUES(${org},'{"zone":"UTC","business":"Sandbox"}') RETURNING org`,
    );
    await q(
      sql`INSERT INTO "User"(id,email,password,verified) VALUES(${uid},${email},${await hash(password)},now()) RETURNING id`,
    );
    await q(
      sql`INSERT INTO "Membership"(org,uid,role) VALUES(${org},${uid},'OWNER') RETURNING uid`,
    );
    await q(
      sql`INSERT INTO "Onboarding"(uid,org,data,completed) VALUES(${uid},${org},'{"fullName":"Sandbox"}',now()) RETURNING uid`,
    );
    const cookie = (await issue(q, uid, false)).value;
    const run = (kind: string, extra: Record<string, unknown> = {}) =>
      settings(db, uid, cookie, { org, kind, confirm: true, ...extra });
    if (scenario === "Session revocation") {
      const second = await issue(q, uid, false);
      const { sessions } = z
        .object({
          sessions: z.array(
            z.object({ current: z.boolean(), sid: z.string() }),
          ),
        })
        .parse(await run("read"));
      check(await current(q, second.value));
      await run("revoke", { sid: sessions.find((s) => !s.current)?.sid });
      check(!(await current(q, second.value)) && (await current(q, cookie)));
      return "Second session revoked. Original session remains valid.";
    }
    if (scenario === "API keys") {
      const token = z.object({ once: z.string() });
      const key = token.parse(
        await run("issue", { scope: "workspace", days: 1, name: "Sandbox" }),
      ).once;
      const [{ id }] = await q<{ id: string }>(
        sql`SELECT id FROM "AccessKey" WHERE org=${org}`,
      );
      check((await apiRead(db, key, "workspace")).length === 1);
      await blocked(apiRead(db, key, "contacts"), 403);
      const replacement = token.parse(await run("rotate", { id })).once;
      await blocked(apiRead(db, key, "workspace"), 403);
      await apiRead(db, replacement, "workspace");
      await run("retire", { id });
      await blocked(apiRead(db, replacement, "workspace"), 403);
      const expired = token.parse(
        await run("issue", { scope: "tasks", days: 1, name: "Expired" }),
      ).once;
      await q(
        sql`UPDATE "AccessKey" SET expires=now() WHERE org=${org} RETURNING id`,
      );
      await blocked(apiRead(db, expired, "tasks"), 403);
      return "Scope enforced. Rotated, revoked and expired keys rejected.";
    }
    if (scenario === "Backup validation") {
      const out = await run("backup");
      if (!("backup" in out) || !out.backup) throw Error("Missing backup");
      const backup = JSON.parse(JSON.stringify(out.backup));
      await run("validate", { backup });
      backup.contents.records.BusinessProfile[0].data.business = "Changed";
      await blocked(run("validate", { backup }), 400);
      return "Original backup accepted. Changed record rejected. No restore performed.";
    }
    const { secret, codes } = z
      .object({ secret: z.string(), codes: z.array(z.string()) })
      .parse(await run("prepare", { password }));
    const code = totp(secret, Math.floor(Date.now() / 30000));
    await run("enable", { password, code, saved: true });
    const sign = (v: string) => login(db, email, password, false, v);
    if (scenario === "TOTP") {
      await blocked(sign(""), 401);
      await blocked(sign(code), 401);
      // Advance the synthetic authenticator by one allowed clock-skew step.
      const fresh = totp(secret, Math.floor(Date.now() / 30000) + 1);
      check(await current(q, (await sign(fresh)).value));
      return "Authenticator enrolled. Missing and replayed codes rejected. Fresh code accepted.";
    }
    check(await current(q, (await sign(codes[0])).value));
    await blocked(sign(codes[0]), 401);
    await run("codes", { password, code: codes[1] });
    await blocked(sign(codes[2]), 401);
    return "Recovery succeeded once. Reuse and codes from the previous set rejected.";
  } finally {
    await db.close();
  }
}
