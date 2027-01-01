import {billing} from "../../../lib/billing"
import {quotaProblem} from "../../../lib/entitlements";
import { authorize } from "../../../lib/workspace";
import { team } from "../../../lib/team";
import { insights } from "../../../lib/insights";
import { campaigns } from "../../../lib/campaigns";
import { settings } from "../../../lib/n8n";
import { workflows } from "../../../lib/flows";
import { mail } from "../../../lib/mail";
import { studio } from "../../../lib/studio";
import { crm } from "../../../lib/crm";
import { mutate, notifications } from "../../../lib/board";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {settings as preferences} from "../../../lib/settings";
import sharp from "sharp";
import { database, sql } from "../../../lib/db";
import { email, token, password } from "../../../lib/fields";
import {
  selectWorkspace,
  signup,
  requestLink,
  consume,
  limit,
  login,
  logout,
  Problem,
  current,
} from "../../../lib/auth";
import { save } from "../../../lib/workspace";
import { cookieName, origin, sessionCookie } from "../../../lib/server";
const reply = (obj: object|null, status = 200) =>
  NextResponse.json(obj, { status, headers: { "Cache-Control": "no-store" } });
async function read(req: NextRequest, max: number) {
  const reader = req.body?.getReader();
  if (!reader) throw new Problem("Missing data.");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > max) {
      await reader.cancel();
      throw new Problem("Image or form is too large.", 413);
    }
    chunks.push(value);
  }
  return z
    .record(z.string(), z.unknown())
    .parse(JSON.parse(Buffer.concat(chunks).toString()));
}
async function deliver(address: string, key: string, reset: boolean) {
  const link =
    origin() + (reset ? "/reset-password" : "/verify-email") + "#token=" + key;
  const subject = reset ? "Reset your password" : "Verify your email";
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + process.env.RESEND_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.MAIL_FROM,
      to: address,
      subject,
      text:
        subject +
        " using this private link: " +
        link +
        "\nExpires in " +
        (reset ? "30 minutes." : "24 hours."),
    }),
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (!r?.ok)
    throw new Problem("Email delivery failed. Request a fresh link.", 503);
}
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ action: string }> },
) {
  try {
    if (
      req.headers.get("origin") !== origin() ||
      req.headers.get("content-type")?.split(";")[0] !== "application/json"
    )
      throw new Problem("Request rejected.", 403);
    const { action } = await params,
      body = await read(
        req,
        action === "settings" ? 16000000 : action === "studio" ? 3000000 : action === "inbox" ? 700000 : 350000,
      ),
      value = req.cookies.get(cookieName)?.value || "";
    const expected=req.headers.get("x-relay-revision")
    const identity=(action==="session"||expected)?await current((await database()).query,value):null
    if(action==="session")return reply(identity?{revision:identity.revision,workspace:identity.workspace,done:identity.done,remaining:Math.max(0,+new Date(identity.expires)-Date.now())}:null)
    if(expected&&identity?.revision!==expected)return reply({stale:true,error:"Session changed. Reopening workspace."},409)
    if (action === "logout") {
      await sessionCookie(null);
      if (value) await logout((await database()).query, value);
      return reply({ next: "/login" });
    }
    const db = await database(),
      q = db.query;
    if (
      [
        "agents",
        "billing",
        "settings",
        "workspace",
        "save",
        "finish",
        "logout-all",
        "board",
        "notifications",
        "crm",
        "team",
        "insights",
        "campaigns",
        "n8n",
        "flows",
        "studio",
        "inbox",
      ].includes(action)
    ) {
      const u = identity??await current(q, value);
      if(action==="workspace"&&u?.done){
        await selectWorkspace(q,value,z.uuid().parse(body.org))
        return reply({changed:true})
      }
      if (!u) throw new Problem("Sign in again to continue.", 401);
      if(action==="billing"){
        if(!u.done)throw new Problem("Complete onboarding first.",403)
        if(body.kind==="lab"){
          if(process.env.NODE_ENV!=="development"||process.env.DATABASE_URL||!["127.0.0.1","localhost"].includes(req.nextUrl.hostname))throw new Problem("Unavailable",403)
          await authorize(q,u.uid,z.uuid().parse(body.org),"ownership")
          await limit(q,"billing-lab:"+u.uid,40)
          const {billingLab}=await import("../../../lib/billing-lab")
          return reply(await billingLab(body.scenario))
        }
        return reply(await billing(db,u.uid,body))
      }
      if(action==="settings"){
        if(!u.done)throw new Problem("Complete onboarding first.",403)
        if((body.kind==="lab"||body.kind==="security-test")&&(process.env.NODE_ENV!=="development"||!["localhost","127.0.0.1"].includes(req.nextUrl.hostname)))throw new Problem("Unavailable",403)
        if(body.kind==="security-test"){
          if(process.env.NODE_ENV!=="development"||process.env.DATABASE_URL)throw new Problem("Unavailable",403)
          await authorize(q,u.uid,z.uuid().parse(body.org),"ownership")
          await limit(q,"security-lab:"+u.uid,30)
          const {securityLab}=await import("../../../lib/security-lab")
          return reply({result:await securityLab(body.scenario)})
        }
        return reply(await preferences(db,u.uid,value,body))
      }
      if (action === "logout-all") {
        await q(sql`DELETE FROM "Session" WHERE uid=${u.uid} RETURNING uid`);
        await sessionCookie(null);
        return reply({ next: "/login" });
      }
      if(action==="team"){
        if(!u.done)throw new Problem("Complete onboarding first.",403)
        await limit(q,"team:"+u.uid,1200)
        if(body.kind==="qa"){
          if(process.env.NODE_ENV!=="development"||!["localhost","127.0.0.1"].includes(req.nextUrl.hostname))throw new Problem("Unavailable",403)
          await limit(q,"team-lab:"+u.uid,4)
        }
        const result=await team(db,u.uid,body)
        if(body.kind==="accept")await selectWorkspace(q,value,z.uuid().parse(body.target))
        return reply(result)
      }
      if (action === "notifications") {
        if (!u.done) throw new Problem("Complete onboarding first.", 403);
        await limit(q, "notifications:" + u.uid, 1800);
        return reply({ notes: await notifications(q, u.uid, body.org) });
      }
      if(action==="insights"){if(!u.done)throw new Problem("Complete onboarding first.",403);await limit(q,"insights:"+u.uid,600);return reply(await insights(db,u.uid,body))}
      if(action==="campaigns"){
        if(!u.done)throw new Problem("Complete onboarding first.",403);
        await limit(q,"campaigns:"+u.uid,300)
        return reply(await campaigns(db,u.uid,body))
      }
      if (action === "n8n") {
        if (!u.done) throw new Problem("Complete onboarding first.", 403);
        await limit(q, "n8n-settings:" + u.uid, 120);
        return reply(await settings(q, u.uid, body.org, body.change));
      }
      if (action === "flows") {
        if (!u.done) throw new Problem("Complete onboarding first.", 403);
        await limit(q, "flows:" + u.uid, 900);
        return reply(await workflows(db, u.uid, body.org, body.change));
      }
      if (action === "inbox") {
        if (!u.done) throw new Problem("Complete onboarding first.", 403);
        const kind = (body.change as { kind?: string })?.kind;
        if (kind === "list" || kind === "badge")
          await limit(q, "inbox-read:" + u.uid, 1800);
        else await limit(q, "inbox-write:" + u.uid, 300);
        return reply(await mail(db, u.uid, body.org, body.change));
      }
      await limit(q, "save:" + u.uid, 300);
      if(action==="agents"){
        if(!u.done)throw new Problem("Complete onboarding first.",403)
        if((body.change as {kind?:string}|undefined)?.kind==="lab"){
          if(process.env.NODE_ENV!=="development"||!["127.0.0.1","localhost"].includes(req.nextUrl.hostname))throw new Problem("Unavailable",403)
          await authorize(q,u.uid,z.uuid().parse(body.org),"ownership","Studio")
          await limit(q,"agent-lab:"+u.uid,20)
          const {agentLab}=await import("../../../lib/agent-lab")
          return reply(await agentLab())
        }
        const {agents}=await import("../../../lib/agents")
        return reply(await agents(db,u.uid,body.org,body.change))
      }
      if (action === "studio") {
        if (!u.done) throw new Problem("Complete onboarding first.", 403);
        return reply(await studio(db, u.uid, body.org, body.change));
      }
      if (action === "crm") {
        if (!u.done) throw new Problem("Complete onboarding first.", 403);
        return reply(await crm(db, u.uid, body.org, body.change));
      }
      if (action === "board") {
        if (!u.done) throw new Problem("Complete onboarding first.", 403);
        return reply(await mutate(db, u.uid, body.org, body.change));
      }
      const data = z.record(z.string(), z.unknown()).parse(body.data);
      for (const k of ["logo", "photo"])
        if (data[k]) {
          const b = z
            .string()
            .max(150000)
            .regex(/^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/)
            .parse(data[k]);
          const info = await sharp(Buffer.from(b.split(",")[1], "base64"), {
            limitInputPixels: 256 * 256,
          })
            .metadata()
            .catch(() => null);
          if (info?.format !== "webp" || info.width > 256 || info.height > 256)
            throw new Problem("Choose a valid photo.");
        }
      return reply(
        await save(
          db,
          u.uid,
          z.number().int().parse(body.version),
          z.number().int().parse(body.step),
          data,
          action === "finish",
        ),
      );
    }
    if (
      !["signup", "login", "resend", "forgot", "reset", "verify"].includes(
        action,
      )
    )
      return reply({}, 404);
    const ip =
      process.env.TRUST_PROXY === "1"
        ? req.headers.get("x-real-ip") || "unknown"
        : "local";
    await limit(q, "ip:" + ip + ":" + action, 60);
    if (action === "verify" || action === "reset") {
      const s = await consume(
        db,
        token.parse(body.token),
        action === "reset" ? password.parse(body.password) : undefined,
      );
      await sessionCookie(s);
      return reply({ next: s ? "/onboarding" : "/login?changed=1" });
    }
    const address = email.parse(body.email);
    await limit(q, action + ":" + address, action === "login" ? 10 : 4);
    if (action === "login") {
      const s = await login(
        db,
        address,
        z.string().min(1).max(128).parse(body.password),
        body.remember === true, z.string().max(64).parse(body.code??""),req.headers.get("user-agent")??"",
      );
      await sessionCookie(s);
      return reply({
        next: (await current(q, s.value))?.done ? "/dashboard" : "/onboarding",
      });
    }
    // A local CLI can request delivery into a private, single-use inbox.
    // The verification token never goes into an HTTP response.
    if (
      process.env.NODE_ENV === "development" &&
      !process.env.DATABASE_URL &&
      origin() === "http://127.0.0.1:3030" &&
      action === "signup" &&
      /^qa-[a-f0-9]{16}@relay\.test$/.test(address)
    ) {
      const { open } = await import("node:fs/promises");
      const inbox = await open(`.relay/${address}/token`, "wx", 0o600).catch(
        () => null,
      );
      if (!inbox) throw new Problem("Local QA inbox unavailable.", 403);
      try {
        const key = await signup(db, address, password.parse(body.password));
        if (key) await inbox.writeFile(key);
      } finally {
        await inbox.close();
      }
      return reply({ message: "Check the local QA inbox." });
    }
    if (!process.env.RESEND_API_KEY || !process.env.MAIL_FROM)
      throw new Problem(
        "Email delivery is not configured. No link was sent.",
        503,
      );
    const reset = action === "forgot";
    const key =
      action === "signup"
        ? await signup(db, address, password.parse(body.password))
        : await requestLink(db, address, reset);
    if (key) await deliver(address, key, reset);
    return reply({
      message: reset
        ? "If eligible, a reset link will arrive shortly."
        : "Check your inbox for a verification link. If already registered, sign in or request a new link.",
    });
  } catch (e) {
    if (
      e instanceof z.ZodError &&
      ["crm", "agents", "studio", "inbox", "flows"].includes((await params).action)
    ) {
      const issue = e.issues[0];
      return reply(
        { error: issue.path.join(" ") + " · " + issue.message },
        400,
      );
    }
    const quota=quotaProblem(e);if(quota)return reply({error:quota.message},quota.status);
    if (e instanceof Problem) return reply({ error: e.message }, e.status);
    if (e instanceof z.ZodError || e instanceof SyntaxError)
      return reply({ error: "Check the fields or request a new link." }, 400);
    return reply(
      { error: "Service unavailable. Please try again later." },
      503,
    );
  }
}
