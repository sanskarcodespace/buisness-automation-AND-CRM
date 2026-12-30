import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { database } from "./db";
import { current, Problem } from "./auth";
export const production = process.env.NODE_ENV === "production";
export const cookieName = production ? "__Host-relay" : "relay-session";
export function origin() {
  const url = new URL(process.env.APP_ORIGIN || "http://127.0.0.1:3030");
  if (production && (!process.env.APP_ORIGIN || url.protocol !== "https:"))
    throw new Problem("HTTPS application URL required.", 503);
  return url.origin;
}
export function googleReady() {
  return !!(
    process.env.AUTH_GOOGLE_ID &&
    process.env.AUTH_GOOGLE_SECRET &&
    (process.env.AUTH_SECRET?.length ?? 0) >= 32
  );
}
export async function sessionCookie(
  session: { value: string; seconds: number; remember: boolean } | null,
) {
  (await cookies()).set(cookieName, session?.value || "", {
    httpOnly: true,
    secure: production,
    sameSite: "lax",
    path: "/",
    maxAge: session ? (session.remember ? session.seconds : undefined) : 0,
  });
}
export async function viewer() {
  const v = (await cookies()).get(cookieName)?.value;
  return v ? current((await database()).query, v) : null;
}
export async function guard(page: "account" | "onboarding" | "dashboard") {
  const user = await viewer();
  if (!user) {
    if (page !== "account") redirect("/login");
    return null;
  }
  const destination = user.done ? "dashboard" : "onboarding";
  if (page !== destination) redirect("/" + destination);
  return user;
}
