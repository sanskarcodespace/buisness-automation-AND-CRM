"use client";
import { listen, sessionStatus, destination } from "./lib/session-sync";
import { useState, useEffect } from "react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  CheckCheck,
  MailCheck,
  Sparkles,
  CalendarDays,
  Check,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { brand } from "./data";
import { Mark, Channel } from "./inbox";
import { post, message } from "./identity-client";
const copy = {
  login: [
    "Welcome back",
    "Sign in to your " + brand + " workspace.",
    "Sign in",
  ],
  signup: [
    "Create your account",
    "Start with your work email. No card required.",
    "Create account",
  ],
  "forgot-password": [
    "Forgot your password?",
    "Enter your email to request a reset link.",
    "Send reset link",
  ],
  "reset-password": [
    "Choose a new password",
    "Use at least 12 characters.",
    "Update password",
  ],
  "verify-email": [
    "Verify your email",
    "Confirm your email to set up your business.",
    "Verify email",
  ],
};
export type Mode = keyof typeof copy;
export function Logo() {
  return (
    <Link href="/" className="logo">
      <Mark />
      {brand}
    </Link>
  );
}
function Showcase() {
  return (
    <div className="showcase">
      <div className="scene">
        <div className="mock">
          <div className="mockhead">
            <span className="avatar">
              AM
              <Channel i={0} />
            </span>
            <div>
              <b>Ananya Mehta</b>
              <small className="online">● Online</small>
            </div>
            <span className="tag">New lead</span>
          </div>
          <div className="exchange">Can I visit the apartment on Saturday?</div>
          <div className="exchange answer">
            <b>
              <Sparkles size={14} /> Astra
            </b>
            Of course! Would 11 am work for you? <CheckCheck size={15} />
          </div>
          <div className="exchange">Perfect, see you then!</div>
          <div className="event">
            <CalendarDays />
            <div>
              <b>Site visit confirmed</b>
              <small>Saturday · 11:00 am</small>
            </div>
            <Check size={18} />
          </div>
        </div>
        <h2>
          One conversation.
          <br />
          One step closer.
        </h2>
        <p>Keep every enquiry, follow-up and customer detail together.</p>
      </div>
    </div>
  );
}
export function Account({
  mode,
  google = false,
  preview = false,
}: {
  mode: Mode;
  google?: boolean;
  preview?: boolean;
}) {
  const [show, toggle] = useState(false),
    [pass, change] = useState(""),
    [busy, wait] = useState(false),
    [err, error] = useState(""),
    [notice, notify] = useState(""),
    [key, setKey] = useState<string | null>(null);
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    const token =
      new URLSearchParams(location.hash.slice(1)).get("token") || "";
    queueMicrotask(() => {
      setKey(old=>old??token);
      if (query.has("error"))
        error("Google sign-in failed. Try your original sign-in method.");
      if (query.has("changed"))
        notify("Password changed. Sign in with your new password.");
    });
    if (token) history.replaceState(null, "", location.pathname);
  }, []);
  useEffect(() => {
    if (mode !== "login") return;
    let pending: AbortController | undefined;
    const check = async () => {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      try {
        const identity = await sessionStatus(controller.signal);
        if (identity && !controller.signal.aborted)
          location.replace(destination(identity, new URLSearchParams(location.search).get("qa")));
      } catch { /* Stay on sign-in until the next check. */ }
    };
    const stop = listen(check);
    window.addEventListener("pageshow", check);
    window.addEventListener("focus", check);
    const timer = setInterval(() => { if (!document.hidden) void check() }, 4000);
    void check();
    return () => {
      pending?.abort();
      clearInterval(timer);
      stop();
      window.removeEventListener("pageshow", check);
      window.removeEventListener("focus", check);
    };
  }, [mode]);
  const login = mode === "login",
    sign = mode === "signup",
    verify = mode === "verify-email",
    reset = mode === "reset-password",
    resend = verify && !key;
  const strength =
    pass.length < 12 ? 1 : pass.length >= 16 && /[^a-zA-Z]/.test(pass) ? 3 : 2;
  const [title, desc, submit] = copy[mode];
  async function oauth() {
    if (preview || !google)
      return error("Google sign-in requires configuration.");
    wait(true);
    try {
      const r = await fetch("/api/auth/csrf");
      const { csrfToken } = await r.json();
      if (!csrfToken) throw Error();
      const form = document.createElement("form");
      form.method = "post";
      form.action = "/api/auth/signin/google";
      const el = document.createElement("input");
      el.type = "hidden";
      el.name = "csrfToken";
      el.value = csrfToken;
      form.append(el);
      document.body.append(form);
      form.submit();
    } catch {
      error("Unable to start Google sign-in.");
      wait(false);
    }
  }
  return (
    <main className="identity">
      <div className="account-pane">
        <Logo />
        <div className="account-inner">
          {(verify || reset) && <MailCheck size={38} color="var(--green)" />}
          <h1>{title}</h1>
          <p>
            {resend
              ? "Enter your email to request a new verification link."
              : desc}
          </p>
          {(login || sign) && (
            <>
              <button
                className="outline google"
                onClick={oauth}
                disabled={busy || !google || preview}
              >
                <b>G</b> Continue with Google
              </button>
              {!google && (
                <small>Google sign-in is awaiting configuration.</small>
              )}
              <div className="or">or use email</div>
            </>
          )}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (preview || busy) return;
              const form = new FormData(e.currentTarget);
              error("");
              notify("");
              if ((sign || reset) && !pass.trim())
                return error("Choose a password with non-space characters.");
              if (reset && pass !== form.get("confirm"))
                return error("Passwords do not match.");
              wait(true);
              try {
                const r = await post(
                  resend
                    ? "resend"
                    : verify
                      ? "verify"
                      : reset
                        ? "reset"
                        : mode === "forgot-password"
                          ? "forgot"
                          : mode,
                  {
                    email: form.get("email"),
                    password: pass,
                    remember: form.has("remember"),code: form.get("code") || "",
                    token: key,
                  },
                );
                if (r.next) {
                  location.replace(r.next);
                  return;
                }
                notify(r.message || "");
                change("");
              } catch (e) {
                error(message(e));
              }
              wait(false);
            }}
          >
            {!reset && (!verify || resend) && (
              <label>
                Work email
                <input
                  type="email"
                  name="email"
                  placeholder="you@company.com"
                  required
                  autoComplete="email"
                  maxLength={254}
                  readOnly={preview}
                />
              </label>
            )}
            {(login || sign || reset) && (
              <>
                <label htmlFor="pw">Password</label>
                <div className="password">
                  <input
                    id="pw"
                    type={show ? "text" : "password"}
                    value={pass}
                    onChange={(e) => change(e.target.value)}
                    required
                    placeholder={
                      login ? "Enter your password" : "At least 12 characters"
                    }
                    autoComplete={login ? "current-password" : "new-password"}
                    minLength={login ? 1 : 12}
                    maxLength={128}
                    readOnly={preview}
                  />
                  <button
                    type="button"
                    aria-label={show ? "Hide password" : "Show password"}
                    onClick={() => toggle(!show)}
                  >
                    {show ? <EyeOff /> : <Eye />}
                  </button>
                </div>
                {!login && (
                  <div className="strength">
                    <progress value={pass ? strength : 0} max={3} />
                    <small>
                      {pass
                        ? ["", "Too short", "Fair", "Strong"][strength]
                        : "Use 12 or more characters"}
                    </small>
                  </div>
                )}
              </>
            )}
            {reset && (
              <label>
                Confirm password
                <input
                  name="confirm"
                  type={show ? "text" : "password"}
                  required
                  autoComplete="new-password"
                  readOnly={preview}
                />
              </label>
            )}
            {login && <details open={err.includes("authenticator")||undefined}><summary>Two-factor authentication</summary><label>Authenticator or recovery code<input name="code" autoComplete="one-time-code" maxLength={64}/></label></details>}
            {login && (
              <div className="between">
                <label>
                  <input type="checkbox" name="remember" /> Remember me
                </label>
                <a href="/forgot-password">Forgot password?</a>
              </div>
            )}
            {err && <p role="alert">{err}</p>}
            {notice && <p role="status">{notice}</p>}
            {reset && key === "" && (
              <a href="/forgot-password">Request a new reset link</a>
            )}
            <button
              className="primary"
              disabled={busy || preview || key === null || (reset && !key)}
            >
              {busy ? "Please wait…" : resend ? "Resend verification" : submit}
              <ArrowRight size={18} />
            </button>
          </form>
          {login && (
            <a href="/verify-email" className="resend">
              Resend verification email
            </a>
          )}
          <p className="alternate">
            {login
              ? "New to " + brand + "? "
              : sign
                ? "Already have an account? "
                : ""}
            <a href={login ? "/signup" : "/login"}>
              {login ? "Create account" : "Sign in"}
            </a>
          </p>
        </div>
        <small className="security">
          <ShieldCheck size={16} />{" "}
          {preview
            ? "Interface preview · Credentials disabled"
            : "Secure workspace access"}
        </small>
      </div>
      <Showcase />
    </main>
  );
}
