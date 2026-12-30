"use client";
import { useState, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import {
  ArrowRight,
  ChevronDown,
  Menu,
  X,
  Play,
  Sparkles,
  ArrowUpRight,
  MessagesSquare,
} from "lucide-react";
import { brand, channels, menus, routes, faq } from "./data";
import { Mark, Channel, Box } from "./inbox";
import { Astra, Commerce } from "./sales";
const Demos = dynamic(() => import("./demos"));
const extras: Record<string, string[]> = {
  Company: ["About", "Book a Demo"],
  Legal: ["Privacy", "Terms"],
  Social: ["LinkedIn", "Instagram", "Facebook"],
};
const info: Record<string, string> = {
  "Book a Demo":
    "Scheduling is coming soon. Take the self-guided product tour here, starting with the shared inbox.",
  About:
    brand +
    " is a prototype for teams managing sales and customer service through text.",
  Privacy:
    "Demo chats stay in this tab. Account and onboarding information is saved to your workspace. Verification and recovery emails use the configured email service.",
  Terms:
    "This interactive concept uses fictional records and estimated pricing. No service agreement or payment is created.",
};
export default function Page() {
  const [menu, set] = useState(""),
    [mobile, open] = useState(false),
    [modal, pop] = useState(""),
    [industry, choose] = useState(0),
    [agent, select] = useState(0),
    [channel, filter] = useState(-1);
  const dialog = useRef<HTMLDialogElement>(null);
  function close() {
    set("");
    open(false);
  }
  useEffect(() => {
    function out(e: PointerEvent) {
      if (!(e.target as Element).closest("header")) close();
    }
    document.addEventListener("pointerdown", out);
    return () => document.removeEventListener("pointerdown", out);
  }, []);
  function preview(s: string) {
    if(s==="Sign In"||s==="Start Free"){ window.location.assign(s==="Sign In"?"/login":"/signup");return }
    pop(s);
    dialog.current?.showModal();
    close();
  }
  function links(group: string) {
    return (menus[group] || extras[group]).map((name, i) => {
      const id = routes[group]?.split(" ")[i] || "industries";
      return extras[group] ? (
        <button key={name} onClick={() => preview(name)}>
          {name}
        </button>
      ) : (
        <a
          key={name}
          href={"#" + id}
          onClick={() => {
            if (group === "Industries") choose(i);
            if (group === "Solutions") select([2, 0, 1, 3, 5, 4][i]);
            if (id === "inbox")
              filter(group === "Product" && i < 6 ? i - 2 : -1);
            close();
          }}
        >
          {name}
          <ArrowUpRight size={14} />
        </a>
      );
    });
  }
  const logo = (
    <a className="logo" href="#top" onClick={close}>
      <Mark />
      {brand}
    </a>
  );
  const actions = (
    <>
      <button onClick={() => preview("Sign In")}>Sign In</button>
      <button className="outline" onClick={() => preview("Book a Demo")}>
        Book a Demo
      </button>
      <button className="primary" onClick={() => preview("Start Free")}>
        Start Free <ArrowRight size={16} />
      </button>
    </>
  );
  return (
    <div id="top">
      <header
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) close();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            const t = e.currentTarget.querySelector<HTMLButtonElement>(
              "[aria-expanded=true]:not(.mobile)",
            );
            if (menu) {
              set("");
              t?.focus();
            } else {
              close();
              e.currentTarget
                .querySelector<HTMLButtonElement>("button[aria-label=Menu]")
                ?.focus();
            }
          }
        }}
      >
        <div className="wrap row">
          {logo}
          <nav className={mobile ? "open" : ""}>
            {[
              "Product",
              "Solutions",
              "Industries",
              "Integrations",
              "Resources",
              "Pricing",
            ].map((g) =>
              menus[g] ? (
                <div key={g}>
                  <button
                    aria-expanded={menu === g}
                    onClick={() => set(menu === g ? "" : g)}
                  >
                    {g}
                    <ChevronDown size={14} />
                  </button>
                  {menu === g && <div className="mega">{links(g)}</div>}
                </div>
              ) : (
                <a key={g} onClick={close} href={"#" + g.toLowerCase()}>
                  {g}
                </a>
              ),
            )}
            <div className="mobile">{actions}</div>
          </nav>
          <div className="actions">{actions}</div>
          <button
            className="mobile"
            aria-label="Menu"
            aria-expanded={mobile}
            onClick={() => {
              if (!mobile)
                requestAnimationFrame(() => {
                  document
                    .querySelector<HTMLButtonElement>("header nav.open button")
                    ?.focus();
                });
              open(!mobile);
              set("");
            }}
          >
            {mobile ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      <main>
        <div className="hero">
          <div className="intro">
            {channels.map((c, i) => (
              <div key={c} className={"orbit o" + i}>
                <Channel i={i} />
              </div>
            ))}
            <span className="badge">
              <Sparkles size={15} /> AI-powered business automation
            </span>
            <h1>
              Turn every conversation <br />
              into a <span>customer.</span>
            </h1>
            <p>
              Automate conversations, capture leads and grow your business
              across WhatsApp, Instagram, Facebook and your website with one
              AI-powered platform.
            </p>
            <div className="row center">
              <button className="primary" onClick={() => preview("Start Free")}>
                Start Free <ArrowRight size={19} />
              </button>
              <a className="outline" href="#demo">
                <Play size={16} fill="currentColor" />
                Explore Live Demo
              </a>
            </div>
          </div>
          <div id="demo" className="frame">
            <Box />
          </div>
          <small>Interactive preview · Fictional contacts and messages</small>
        </div>
        <section id="integrations">
          <h2>One place for your tools</h2>
          <p>Planned integrations · No live connections</p>
          <div className="tiles">
            {[
              ...channels,
              "Shopify",
              "Google Sheets",
              "Google Calendar",
              "HubSpot",
              "Zoho CRM",
              "Gmail",
            ].map((c, i) => (
              <span key={c}>
                {i < 4 ? (
                  <Channel i={i} />
                ) : (
                  <b
                    style={{
                      color: [
                        "#669721",
                        "#178549",
                        "#3167cb",
                        "#ff6240",
                        "#d44343",
                        "#cc3222",
                      ][i - 4],
                    }}
                  >
                    {["S", "▤", "31", "⚙", "Z", "M"][i - 4]}
                  </b>
                )}
                {c}
              </span>
            ))}
          </div>
        </section>
        <Demos
          channel={channel}
          industry={industry}
          choose={choose}
          agent={agent}
          select={select}
        />
        <Commerce preview={preview} />
        <section id="faq">
          <h2>Frequently asked questions</h2>
          {faq.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
        <section className="end">
          <MessagesSquare size={42} />
          <h2>Ready to meet your next customer?</h2>
          <button className="primary" onClick={() => preview("Start Free")}>
            Start Free <ArrowRight />
          </button>
        </section>
      </main>
      <footer className="wrap">
        {logo}
        <div className="foot">
          {Object.keys({ ...menus, ...extras }).map((g) => (
            <div key={g}>
              <b>{g}</b>
              {links(g)}
              {g === "Resources" && (
                <>
                  <a href="#pricing">Pricing</a>
                  <a href="#integrations">Integrations</a>
                </>
              )}
            </div>
          ))}
        </div>
      </footer>
      <Astra />
      <dialog ref={dialog}>
        <button
          className="close"
          aria-label="Close"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
        <Mark />
        <h3>{modal}</h3>
        <p>
          {info[modal] ||
            (modal.includes("plan")
              ? "This proposed plan is available for exploration only. No subscription will be created."
              : brand +
                " has no published " +
                modal +
                " profile yet. Explore the product here.")}
        </p>
        <a
          className="primary"
          href="#inbox"
          onClick={() => dialog.current?.close()}
        >
          Try the inbox <ArrowRight size={16} />
        </a>
      </dialog>
    </div>
  );
}
