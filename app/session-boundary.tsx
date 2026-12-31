"use client";
import { useEffect, useRef, useState } from "react";
import { destination, listen, sessionStatus } from "./lib/session-sync";
import { post } from "./identity-client";
export default function SessionBoundary({
  revision,
  children,
}: {
  revision: string;
  children?: React.ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const node = root.current!;
    let active = true,
      leaving = false,
      expiry = 0,
      request: AbortController | undefined;
    const lock = () => {
      node.hidden = true;
      node.inert = true;
    };
    async function check(block = true) {
      if (!active || leaving) return;
      if (block) lock();
      else if (request) return;
      request?.abort();
      const ctrl = new AbortController();
      request = ctrl;
      const started = performance.now();
      const timeout = setTimeout(() => ctrl.abort(), 8000);
      try {
        const state = await sessionStatus(ctrl.signal);
        if (!active || request !== ctrl) return;
        if (!state || state.revision !== revision || state.remaining <= 0) {
          lock();
          leaving = true;
          location.replace(
            destination(state, new URLSearchParams(location.search).get("qa")),
          );
          return;
        }
        clearTimeout(expiry);
        expiry = window.setTimeout(
          () => void check(),
          Math.max(
            50,
            Math.min(
              2_000_000_000,
              state.remaining - (performance.now() - started),
            ),
          ),
        );
        setOffline(false);
        node.hidden = false;
        node.inert = false;
      } catch {
        if (active && request === ctrl) {
          lock();
          setOffline(true);
        }
      } finally {
        clearTimeout(timeout);
        if (request === ctrl) request = undefined;
      }
    }
    const validate = () => void check();
    const hide = () => {
      request?.abort();
      request = undefined;
      lock();
    };
    const visibility = () => {
      if (document.hidden) hide();
      else validate();
    };
    const stop = listen(validate);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", validate);
    window.addEventListener("focus", validate);
    document.addEventListener("visibilitychange", visibility);
    const timer = setInterval(() => {
      if (!document.hidden) void check(false);
    }, 2000);
    validate();
    return () => {
      active = false;
      request?.abort();
      clearTimeout(expiry);
      clearInterval(timer);
      stop();
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", validate);
      window.removeEventListener("focus", validate);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [revision]);
  return (
    <>
      {offline && (
        <p role="alert">
          Unable to confirm your session.{" "}
          <button onClick={() => location.reload()}>Retry</button>
        </p>
      )}
      <div hidden ref={root} data-relay-revision={revision}>
        {children ?? (
          <main style={{ padding: 32 }}>
            No active workspace.{" "}
            <button
              onClick={async () => {
                await post("logout");
                location.replace("/login");
              }}
            >
              Sign out
            </button>
          </main>
        )}
      </div>
    </>
  );
}
