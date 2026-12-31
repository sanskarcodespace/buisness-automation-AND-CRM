import {
  failure,
  reachability,
  workerStatus,
  supervise,
  routeStatus,
  loginDir,
  temporaryProxy,
} from "./n8n-health";
import {
  createPrivateKey,
  createHmac,
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
} from "node:crypto";
import { z } from "zod";
import { sql, type Query } from "./db";
import { authorize } from "./workspace";
import { digest, Problem } from "./auth";
import {
  routes,
  path,
  host,
  sample,
  defaults,
  envelope,
  type Route,
  type Status,
} from "./n8n-model";
type Connection = {
  secret: string | null;
  inbound: string | null;
  live: boolean;
  enabled: Date | null;
  target: string | null;
  checks: Status["checks"];
};
function master() {
  const key = Buffer.from(process.env.RELAY_N8N_KEY || "", "base64");
  if (key.length !== 32)
    throw new Problem("Set a 32-byte base64 RELAY_N8N_KEY on the server.");
  return key;
}
function seal(org: string, value: string) {
  const iv = randomBytes(12),
    c = createCipheriv("aes-256-gcm", master(), iv);
  c.setAAD(Buffer.from(org));
  return Buffer.concat([
    iv,
    c.update(value),
    c.final(),
    c.getAuthTag(),
  ]).toString("base64");
}
function open(org: string, secret: string) {
  try {
    const b = Buffer.from(secret, "base64"),
      d = createDecipheriv("aes-256-gcm", master(), b.subarray(0, 12));
    d.setAAD(Buffer.from(org));
    d.setAuthTag(b.subarray(-16));
    return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString();
  } catch {
    throw new Problem("Check the server encryption key and re-provision.");
  }
}
async function connection(q: Query, org: string) {
  return (
    await q<Connection>(
      sql`SELECT secret,inbound,live,enabled,target,checks FROM "N8nConnection" WHERE org=${org}`,
    )
  )[0];
}
function signingKey(value: string) {
  const key = createPrivateKey({
    key: Buffer.from(value, "base64"),
    type: "pkcs8",
    format: "der",
  });
  if (
    key.asymmetricKeyType !== "rsa" ||
    (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048
  )
    throw new Problem("Invalid RSA signing key.");
  return key;
}
async function post(
  org: string,
  secret: string,
  payload: ReturnType<typeof envelope>,
  probe: "unsigned" | "replay" | "normal" = "normal",
) {
  const token = open(org, secret);
  try {
    const signed = token.startsWith("rs256:");
    const auth: Record<string, string> = {};
    if (!signed) auth["X-Relay-Key"] = token;
    else if (probe !== "unsigned") {
      const { SignJWT } = await import("jose");
      auth.Authorization =
        "Bearer " +
        (await new SignJWT({ ...payload })
          .setProtectedHeader({ alg: "RS256", typ: "JWT" })
          .setIssuer("relay")
          .setAudience(path(org, payload.route))
          .setJti(payload.id)
          .setIssuedAt()
          .setExpirationTime("60s")
          .sign(signingKey(token.slice(6))));
    }
    const r = await fetch(host + "/webhook/" + path(org, payload.route), {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
      headers: {
        "Content-Type": "application/json",
        ...auth,
        "Idempotency-Key": payload.id,
      },
      body: JSON.stringify(signed ? {} : payload),
    });
    if (probe === "unsigned") {
      await r.body?.cancel();
      if (![401, 403].includes(r.status))
        throw new Problem(
          "Unsigned request returned HTTP " + r.status + " instead of 401/403.",
        );
      return "Unsigned rejected (" + r.status + ")";
    }
    if (signed && r.ok) {
      const ack = await r.json().catch(() => null);
      if (
        !ack ||
        !/^\d+$/.test(ack.execution) ||
        (ack.duplicate !== true &&
          (ack.id !== payload.id || (payload.test && ack.accepted !== true)))
      )
        throw new Problem("Missing n8n acknowledgement.");
      if (
        (probe === "replay" && !ack.duplicate) ||
        (payload.test && probe === "normal" && ack.duplicate)
      )
        throw new Problem("Unexpected duplicate status.");
      return (
        "HTTP " +
        r.status +
        " · execution #" +
        ack.execution +
        (ack.duplicate ? " skipped duplicate" : " accepted")
      );
    }
    await r.body?.cancel();
    if (!r.ok)
      throw new Problem(
        "n8n returned HTTP " +
          r.status +
          ". Check the published path and authentication.",
      );
    return "HTTP " + r.status + " accepted";
  } catch (e) {
    if (e instanceof Problem) throw e;
    throw new Problem(
      failure(e) + ". Check execution history before retrying.",
    );
  }
}
async function checkSigned(
  org: string,
  secret: string,
  fixture: ReturnType<typeof envelope>,
) {
  if (!fixture.test) throw new Problem("Synthetic checks only.");
  const rejected = await post(org, secret, fixture, "unsigned");
  const accepted = await post(org, secret, fixture);
  const duplicate = await post(org, secret, fixture, "replay");
  return (
    fixture.route +
    " · " +
    rejected +
    " · signed retry: " +
    accepted +
    " · " +
    duplicate
  );
}
// Local diagnostic worker only ever accepts signed requests for built-in fixtures.
function proof(text: string, key: string) {
  return createHmac("sha256", key)
    .update("relay-check-v1:" + text)
    .digest("hex");
}
async function workerCheck(
  org: string,
  secret: string,
  route: Route,
  id: string,
) {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.RELAY_N8N_ORG !== org
  )
    return;
  const fs = await import("node:fs/promises");
  const dir =
    (await workerStatus(loginDir)) !== "Offline" ? loginDir : ".relay";
  let health = await workerStatus(dir);
  for (let i = 0; i < 10 && health === "Offline"; i++) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    health = await workerStatus(dir);
  }
  if (health === "Offline") return;
  if (!/^(HTTPS reachable|Checking HTTPS|Network timeout|Testing)/.test(health))
    throw new Problem("Local worker: " + health + ". No event sent.");
  const at = Date.now(),
    key = open(org, secret);
  const base = dir + "/check-" + id;
  const input = JSON.stringify({ id, org, route, at });
  await fs.writeFile(
    base + ".tmp",
    JSON.stringify({ input, mac: proof(input, key) }),
    { mode: 0o600, flag: "wx" },
  );
  await fs.rename(base + ".tmp", base + ".request");
  try {
    while (Date.now() - at < 54000) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      const response = await fs
        .readFile(base + ".result", "utf8")
        .catch(() => null);
      if (!response) {
        if (Date.now() - at > 8000 && (await workerStatus(dir)) === "Offline")
          throw new Problem(
            "Worker stopped. Check n8n history before retrying.",
          );
        continue;
      }
      const { result, mac } = JSON.parse(response);
      if (typeof result !== "string" || mac !== proof(id + result, key))
        throw new Problem("Invalid local test response.");
      return (
        (dir === loginDir ? "Mac login worker · " : "Local worker · ") + result
      );
    }
    throw new Problem("Test worker timed out. Check n8n before retrying.");
  } finally {
    await Promise.all(
      [".request", ".result"].map((ext) =>
        fs.unlink(base + ext).catch(() => {}),
      ),
    );
  }
}
export async function processCheck(job: unknown) {
  const { input, mac } = z
    .object({ input: z.string().max(512), mac: z.string() })
    .parse(job);
  const key =
    "rs256:" + z.string().min(1).parse(process.env.RELAY_N8N_SIGNING_KEY);
  const { id, org, route, at } = z
    .object({
      id: z.uuid(),
      org: z.uuid(),
      route: z.enum(routes),
      at: z.number(),
    })
    .parse(JSON.parse(input));
  if (
    org !== process.env.RELAY_N8N_ORG ||
    Math.abs(Date.now() - at) > 10000 ||
    mac !== proof(input, key)
  )
    throw new Error("Invalid check");
  const fixture = envelope(
    route,
    defaults[route],
    sample,
    "connection.test",
    id,
    true,
  );
  const result = await checkSigned(org, seal(org, key), fixture).catch(
    (e) =>
      route +
      " · Failed · " +
      (e instanceof Problem ? e.message : "Connection error"),
  );
  return { result, mac: proof(id + result, key) };
}
export async function deliver(
  q: Query,
  org: string,
  created: Date,
  payload: ReturnType<typeof envelope>,
) {
  const c = await connection(q, org);
  if (!c?.live || !c.enabled || new Date(created) < new Date(c.enabled))
    return "Simulation · " + payload.route + " · no data sent";
  if (!c.secret) throw new Problem("n8n disconnected");
  return (
    "n8n · " + payload.route + " · " + (await post(org, c.secret, payload))
  );
}
export async function settings(
  q: Query,
  uid: string,
  workspace: unknown,
  raw: unknown,
): Promise<Status> {
  const org = z.uuid().parse(workspace),
    a = z
      .object({
        kind: z.enum([
          "read",
          "provision",
          "live",
          "simulate",
          "disconnect",
          "test",
          "local",
          "target",
        ]),
        route: z.enum(routes).optional(),
        target: z.uuid().nullable().optional(),
      })
      .parse(raw);
  await authorize(q, uid, org, "manage",a.kind==="read"?undefined:"Integrations");
  await q(
    sql`INSERT INTO "N8nConnection"(org) VALUES(${org}) ON CONFLICT DO NOTHING RETURNING org`,
  );
  const c = await connection(q, org);
  if (c.secret && !c.inbound && process.env.RELAY_N8N_ORG === org)
    await supervise();
  const options = await q<{ id: string; name: string }>(
    sql`SELECT id,name FROM "Workflow" WHERE org=${org} AND kind='Webhook' AND state='Active' AND NOT graph->'nodes' @> '[{"type":"n8n"}]' ORDER BY name`,
  );
  if (a.kind === "provision") {
    const {
      RELAY_N8N_ORG: id,
      RELAY_N8N_OUTBOUND: out,
      RELAY_N8N_INBOUND: incoming,
    } = process.env;
    const signing = process.env.RELAY_N8N_SIGNING_KEY;
    if (signing && id === org) {
      signingKey(signing);
      await q(
        sql`UPDATE "N8nConnection" SET secret=${seal(org, "rs256:" + signing)},inbound=NULL,target=NULL,live=false,enabled=NULL,checks='[]' WHERE org=${org} RETURNING org`,
      );
    } else {
      if (
        id !== org ||
        !out ||
        !incoming ||
        out === incoming ||
        ![out, incoming].every((t) => /^[a-f0-9]{64}$/.test(t))
      )
        throw new Problem(
          "Set RELAY_N8N_ORG to this workspace and supply two distinct 64-character lowercase hex tokens on the server.",
        );
      await q(
        sql`UPDATE "N8nConnection" SET secret=${seal(org, out)},inbound=${digest(incoming)}, live=false,enabled=NULL,checks='[]' WHERE org=${org} RETURNING org`,
      );
    }
  }
  if (a.kind === "target") {
    if (c.secret && !c.inbound)
      throw new Problem("Inbound is disabled for signed outbound delivery.");
    if (a.target && !options.some((o) => o.id === a.target))
      throw new Problem("Choose an active local webhook workflow.");
    await q(
      sql`UPDATE "N8nConnection" SET target=${a.target ?? null} WHERE org=${org} RETURNING org`,
    );
  }
  if (a.kind === "disconnect")
    await q(sql`DELETE FROM "N8nConnection" WHERE org=${org} RETURNING org`);
  if (a.kind === "simulate")
    await q(
      sql`UPDATE "N8nConnection" SET live=false,enabled=NULL WHERE org=${org} RETURNING org`,
    );
  if (a.kind === "live") {
    if (!c.secret) throw new Problem("Provision server credentials first.");
    open(org, c.secret);
    await q(
      sql`UPDATE "N8nConnection" SET live=true,enabled=now() WHERE org=${org} AND secret=${c.secret} RETURNING org`,
    );
  }
  if (a.kind === "local" || a.kind === "test") {
    const r: Route = a.route ?? "lead";
    const fixture = envelope(
      r,
      defaults[r],
      sample,
      "connection.test",
      randomUUID(),
      true,
    );
    let result =
      "Simulation · " +
      r +
      " · " +
      Object.keys(fixture.fields).length +
      " fields · no network";
    if (a.kind === "test") {
      if (!c.secret) throw new Problem("Provision server credentials first.");
      try {
        if (!c.inbound) {
          const direct =
            process.env.NODE_ENV !== "development" ||
            (!(
              temporaryProxy() && (await workerStatus(loginDir)) !== "Offline"
            ) &&
              (await reachability()) === "HTTPS reachable");
          const fallback = direct
            ? undefined
            : await workerCheck(org, c.secret, r, fixture.id);
          result = fallback ?? (await checkSigned(org, c.secret, fixture));
        } else result = r + " · " + (await post(org, c.secret, fixture));
      } catch (e) {
        result =
          r +
          " · Failed · " +
          (e instanceof Problem ? e.message : "Connection error");
      }
    }
    await q(
      sql`UPDATE "N8nConnection" SET checks=jsonb_build_array(${JSON.stringify({ at: new Date().toISOString(), result })}::jsonb)||(checks - 19) WHERE org=${org} RETURNING org`,
    );
  }
  const v = await connection(q, org);
  return {
    ...(process.env.NODE_ENV === "development" &&
    v?.secret &&
    !v.inbound &&
    process.env.RELAY_N8N_ORG === org
      ? {
          health: await routeStatus(),
        }
      : {}),
    signed: !!v?.secret && !v.inbound,
    configured: !!v?.secret,
    live: !!v?.live,
    target: v?.target ?? null,
    checks: v?.checks ?? [],
    options,
  };
}
