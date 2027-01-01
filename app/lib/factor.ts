import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { sql, type Query } from "./db";

async function key() {
  const configured = process.env.RELAY_SECURITY_KEY;
  if (configured && Buffer.from(configured, "base64").length === 32)
    return Buffer.from(configured, "base64");
  if (
    configured ||
    process.env.NODE_ENV === "production" ||
    process.env.DATABASE_URL
  )
    throw Error("Configure RELAY_SECURITY_KEY");
  await mkdir(".relay", { recursive: true, mode: 0o700 });
  const path = ".relay/security.key";
  try {
    await writeFile(path, randomBytes(32), { flag: "wx", mode: 0o600 });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  return readFile(path);
}
export async function seal(uid: string, secret: string) {
  const iv = randomBytes(12),
    c = createCipheriv("aes-256-gcm", await key(), iv);
  c.setAAD(Buffer.from(uid));
  return Buffer.concat([
    iv,
    c.update(secret),
    c.final(),
    c.getAuthTag(),
  ]).toString("base64");
}
export async function open(uid: string, value: string) {
  const b = Buffer.from(value, "base64"),
    d = createDecipheriv("aes-256-gcm", await key(), b.subarray(0, 12));
  d.setAAD(Buffer.from(uid));
  d.setAuthTag(b.subarray(-16));
  return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString();
}
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const seed = () =>
  Array.from(randomBytes(32), (v) => alphabet[v & 31]).join("");
export const recoveryHash = (v: string) =>
  createHash("sha256").update(v).digest("hex");
export function totp(secret: string, step: number) {
  const bits = Array.from(secret, (c) =>
    alphabet.indexOf(c).toString(2).padStart(5, "0"),
  ).join("");
  const raw = Buffer.from(bits.match(/.{8}/g)!.map((s) => parseInt(s, 2))),
    counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", raw).update(counter).digest();
  return String(
    (mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1000000,
  ).padStart(6, "0");
}
export async function verifyFactor(
  q: Query,
  uid: string,
  code: string,
  enrolling = false,
) {
  const [row] = await q<{
    factor: string | null;
    pending: string | null;
    counter: string;
    recovery: string[];
  }>(
    sql`SELECT factor,pending,counter::text,recovery FROM "User" WHERE id=${uid} FOR UPDATE`,
  );
  if (!row) return false;
  if (!enrolling && !row.factor) return true;
  if (!enrolling && row.recovery.includes(recoveryHash(code))) {
    await q(
      sql`UPDATE "User" SET recovery=array_remove(recovery,${recoveryHash(code)}) WHERE id=${uid} RETURNING id`,
    );
    return true;
  }
  const encrypted = enrolling ? row.pending : row.factor;
  if (!encrypted || !/^\d{6}$/.test(code)) return false;
  const data = JSON.parse(await open(uid, encrypted)) as {
    secret: string;
    expiry: number;
    hashes: string[];
  };
  if (enrolling && data.expiry < Date.now()) return false;
  const now = Math.floor(Date.now() / 30000);
  for (const step of [now, now - 1, now + 1]) {
    if (
      step > Number(row.counter) &&
      timingSafeEqual(Buffer.from(code), Buffer.from(totp(data.secret, step)))
    ) {
      await q(
        enrolling
          ? sql`UPDATE "User" SET counter=${step},factor=pending,pending=NULL,recovery=ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(data.hashes)}::jsonb)) WHERE id=${uid} RETURNING id`
          : sql`UPDATE "User" SET counter=${step} WHERE id=${uid} RETURNING id`,
      );
      return true;
    }
  }
  return false;
}
