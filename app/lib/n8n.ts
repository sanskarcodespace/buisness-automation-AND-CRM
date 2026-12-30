import {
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
      sql`SELECT secret,live,enabled,target,checks FROM "N8nConnection" WHERE org=${org}`,
    )
  )[0];
}
async function post(
  org: string,
  secret: string,
  payload: ReturnType<typeof envelope>,
) {
  const token = open(org, secret);
  try {
    const r = await fetch(host + "/webhook/" + path(org, payload.route), {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(7000),
      headers: {
        "Content-Type": "application/json",
        "X-Relay-Key": token,
        "Idempotency-Key": payload.id,
      },
      body: JSON.stringify(payload),
    });
    await r.body?.cancel();
    if (!r.ok)
      throw new Problem(
        "n8n returned HTTP " +
          r.status +
          ". Check the published path and header authentication.",
      );
    return "HTTP " + r.status + " accepted";
  } catch (e) {
    if (e instanceof Problem) throw e;
    throw new Problem(
      "n8n unreachable or timed out. Check execution history before retrying.",
    );
  }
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
  await authorize(q, uid, org, "manage");
  await q(
    sql`INSERT INTO "N8nConnection"(org) VALUES(${org}) ON CONFLICT DO NOTHING RETURNING org`,
  );
  const c = await connection(q, org);
  const options = await q<{ id: string; name: string }>(
    sql`SELECT id,name FROM "Workflow" WHERE org=${org} AND kind='Webhook' AND state='Active' AND NOT graph->'nodes' @> '[{"type":"n8n"}]' ORDER BY name`,
  );
  if (a.kind === "provision") {
    const {
      RELAY_N8N_ORG: id,
      RELAY_N8N_OUTBOUND: out,
      RELAY_N8N_INBOUND: incoming,
    } = process.env;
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
  if (a.kind === "target") {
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
        result = r + " · " + (await post(org, c.secret, fixture));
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
    configured: !!v?.secret,
    live: !!v?.live,
    target: v?.target ?? null,
    checks: v?.checks ?? [],
    options,
  };
}
