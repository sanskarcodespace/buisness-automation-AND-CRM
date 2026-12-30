import { Auth } from "@auth/core";
import Google from "@auth/core/providers/google";
import { googleReady, origin, sessionCookie } from "../../../lib/server";
import { database } from "../../../lib/db";
import { googleLogin } from "../../../lib/auth";
async function oauth(request: Request) {
  if (!googleReady())
    return Response.json(
      { error: "Google sign-in is not configured." },
      { status: 503 },
    );
  const base = origin(),
    url = new URL(request.url);
  if (
    url.origin !== base ||
    (request.method === "POST" && request.headers.get("origin") !== base)
  )
    return new Response(null, { status: 403 });
  const allowed =
    request.method === "POST"
      ? ["/api/auth/signin/google"]
      : ["/api/auth/csrf", "/api/auth/callback/google"];
  if (!allowed.includes(url.pathname))
    return Response.redirect(base + "/login?error=oauth", 303);
  return Auth(request, {
    basePath: "/api/auth",
    trustHost: true,
    secret: process.env.AUTH_SECRET,
    providers: [
      Google({
        clientId: process.env.AUTH_GOOGLE_ID,
        clientSecret: process.env.AUTH_GOOGLE_SECRET,
        checks: ["pkce", "state", "nonce"],
      }),
    ],
    pages: { error: "/login" },
    logger: { error() {}, warn() {} },
    callbacks: {
      async signIn({ account, profile }) {
        if (
          account?.provider !== "google" ||
          profile?.email_verified !== true ||
          !profile.email ||
          !profile.sub
        )
          return false;
        const s = await googleLogin(
          await database(),
          profile.email,
          profile.sub,
        );
        await sessionCookie(s);
        return base + "/onboarding";
      },
      redirect({ url }) {
        return url === base + "/onboarding" ? url : base + "/login";
      },
    },
  });
}
export { oauth as GET, oauth as POST };
