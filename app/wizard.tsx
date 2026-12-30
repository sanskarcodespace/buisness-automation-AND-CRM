"use client";
import {
  useState,
  useRef,
  useEffect,
  useCallback,
  useSyncExternalStore,
} from "react";
import {
  Check,
  ArrowRight,
  ArrowLeft,
  Send,
  Upload,
  LogOut,
  Building2,
  UserRound,
  Target,
  MessagesSquare,
  Sparkles,
  Layers,
} from "lucide-react";
import { Logo } from "./account";
import { industries } from "./data";
import {
  schema,
  groups,
  sizes,
  goals,
  sources,
  tones,
  languages,
  localize,
  handovers,
  teams,
  type FormDataShape,
} from "./lib/fields";
import { post, message } from "./identity-client";
// Keep server HTML inert until React has installed the event handlers.
const subscribe = () => () => {};
const clientReady = () => true;
const serverReady = () => false;
const stages = [
  "Personal details",
  "Your business",
  "Business goals",
  "Channels",
  "AI assistant",
  "Workspace",
];
const icons = [UserRound, Building2, Target, MessagesSquare, Sparkles, Layers];
const headings = [
  "Let’s get to know you",
  "Tell us about your business",
  "What would you like to achieve?",
  "Where do customers reach you?",
  "Meet your assistant",
  "Review your workspace",
];
const questions = [
  "Can I book an appointment?",
  "क्या मैं अपॉइंटमेंट बुक कर सकता हूँ?",
  "Kya main appointment book kar sakta hoon?",
];
const answers = [
  "Which day works for you?",
  "आपके लिए कौन सा दिन सही है?",
  "Kaunsa din aapke liye sahi hai?",
];
type Key = keyof FormDataShape;
type State = { data: FormDataShape; version: number; step: number };
function Chat({ d }: { d: FormDataShape }) {
  const [asked, set] = useState(false),
    i = languages.indexOf(d.language);
  return (
    <div className="sample">
      <b>{d.assistant || "Assistant"} · Local preview</b>
      <div className="bubble">{d.welcome}</div>
      {asked ? (
        <>
          <div className="bubble green">{questions[i]}</div>
          <div className="bubble">
            {d.tone === "Friendly"
              ? ["Sure! ", "ज़रूर! ", "Bilkul! "][i]
              : d.tone === "Professional"
                ? ["Thank you. ", "धन्यवाद। ", "Thank you. "][i]
                : ""}
            {d.handover === "Always review"
              ? [
                  "I’ll ask our team.",
                  "मैं टीम से पूछूँगा।",
                  "Team se poochta hoon.",
                ][i]
              : answers[i]}
          </div>
          <button type="button" onClick={() => set(false)}>
            Reset chat
          </button>
        </>
      ) : (
        <button className="outline" type="button" onClick={() => set(true)}>
          {questions[i]} <Send size={15} />
        </button>
      )}
    </div>
  );
}
export function Wizard({
  initial,
  preview = false,
}: {
  initial: State;
  preview?: boolean;
}) {
  const [d, set] = useState(() => localize(initial.data)),
    [step, go] = useState(initial.step),
    [busy, wait] = useState(false),
    [status, note] = useState(
      preview ? "Preview · Nothing saved" : "Up to date",
    ),
    [errors, show] = useState<Partial<Record<Key, string>>>({}),
    [error, fail] = useState(""),
    [complete, done] = useState(false);
  const ready = useSyncExternalStore(subscribe, clientReady, serverReady);
  const locked = !ready || busy || complete;
  const moving = useRef(false);
  const version = useRef(initial.version),
    queue = useRef(Promise.resolve()),
    timer = useRef<number>(0),
    title = useRef<HTMLHeadingElement>(null),
    revision = useRef(0);
  const persist = useCallback(
    (data: FormDataShape, index: number, finish = false) => {
      if (preview) return Promise.resolve();
      const seq = ++revision.current;
      note("Saving…");
      const task = queue.current.then(async () => {
        const r = await post(finish ? "finish" : "save", {
          data,
          step: index,
          version: version.current,
        });
        version.current = r.version;
        if (seq === revision.current) note("Saved");
      });
      queue.current = task.catch(() => {
        note("Unsaved changes");
      });
      return task;
    },
    [preview],
  );
  useEffect(() => () => clearTimeout(timer.current), []);
  const update = useCallback(
    (k: Key, v: string | string[]) => {
      const next =
        k === "language"
          ? localize(d, v as FormDataShape["language"])
          : { ...d, [k]: v, customWelcome: k === "welcome" || d.customWelcome };
      set(next);
      show((old) => ({ ...old, [k]: undefined }));
      fail("");
      clearTimeout(timer.current);
      if (!preview) {
        note("Saving…");
        timer.current = window.setTimeout(
          () => persist(next, step).catch((e) => fail(message(e))),
          600,
        );
      }
    },
    [d, step, preview, persist],
  );
  async function move(back = false) {
    if (locked || moving.current) return;
    const last = !back && step === 5;
    if (!back) {
      const invalid: Partial<Record<Key, string>> = {};
      for (const k of groups[step]) {
        const r = schema.shape[k].safeParse(d[k]);
        if (!r.success) invalid[k] = r.error.issues[0].message;
      }
      if (Object.keys(invalid).length) {
        show(invalid);
        document.getElementById(Object.keys(invalid)[0])?.focus();
        return;
      }
    }
    moving.current = true;
    clearTimeout(timer.current);
    wait(true);
    fail("");
    const i = last ? 5 : step + (back ? -1 : 1);
    const data =
      i === 5
        ? {
            ...d,
            workspace: d.workspace || d.business,
            slug:
              d.slug ||
              d.business
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")
                .slice(0, 48)
                .replace(/^-|-$/g, ""),
          }
        : d;
    try {
      await persist(data, i, last);
      if (last) {
        done(true);
        if (!preview)
          window.setTimeout(() => location.replace("/dashboard"), 900);
        return;
      }
      set(data);
      go(i);
      show({});
      requestAnimationFrame(() => title.current?.focus());
    } catch (e) {
      fail(message(e));
    } finally {
      moving.current = false;
      wait(false);
    }
  }
  function field(
    k: Key,
    label: string,
    options?: readonly string[],
    type = "text",
  ) {
    const attr = {
      id: k,
      value: String(d[k]),
      "aria-invalid": !!errors[k],
      onChange: (
        e: React.ChangeEvent<
          HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
        >,
      ) => update(k, e.target.value),
    };
    return (
      <label>
        {label}
        {options ? (
          <select {...attr}>
            <option value="" disabled>
              Select
            </option>
            {options.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        ) : type === "textarea" ? (
          <textarea rows={3} {...attr} />
        ) : (
          <input type={type} {...attr} />
        )}
        {errors[k] && <small role="alert">{errors[k]}</small>}
      </label>
    );
  }
  function picture(k: "photo" | "logo", label: string) {
    return (
      <div className="photo">
        <span style={d[k] ? { backgroundImage: "url(" + d[k] + ")" } : {}}>
          {!d[k] && <Upload size={21} />}
        </span>
        <label>
          {label} · Optional
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              e.target.value = "";
              wait(true);
              try {
                if (
                  file.size > 4000000 ||
                  !["image/png", "image/jpeg", "image/webp"].includes(file.type)
                )
                  throw Error();
                const bitmap = await createImageBitmap(file, {
                  resizeWidth: 192,
                });
                const canvas = document.createElement("canvas");
                canvas.width = canvas.height = 192;
                const scale = Math.min(bitmap.width, bitmap.height);
                canvas
                  .getContext("2d")!
                  .drawImage(
                    bitmap,
                    (bitmap.width - scale) / 2,
                    (bitmap.height - scale) / 2,
                    scale,
                    scale,
                    0,
                    0,
                    192,
                    192,
                  );
                bitmap.close();
                update(k, canvas.toDataURL("image/webp", 0.8));
              } catch {
                fail("Choose a JPG, PNG or WebP under 4 MB.");
              } finally {
                wait(false);
              }
            }}
          />
        </label>
        {d[k] && (
          <button type="button" onClick={() => update(k, "")}>
            Remove
          </button>
        )}
      </div>
    );
  }
  function choices(k: "goals" | "channels", options: readonly string[]) {
    const chosen = d[k] as string[];
    return (
      <div className="choices">
        {options.map((o) => (
          <button
            type="button"
            key={o}
            aria-pressed={chosen.includes(o)}
            onClick={() =>
              update(
                k,
                chosen.includes(o)
                  ? chosen.filter((x) => x !== o)
                  : [...chosen, o],
              )
            }
          >
            {o}
            <span>{chosen.includes(o) && <Check size={16} />}</span>
          </button>
        ))}
        {errors[k] && <small role="alert">{errors[k]}</small>}
      </div>
    );
  }
  return (
    <main className="setup">
      <div className="setupbar">
        <Logo />
        <small role="status">{status}</small>
        {!preview && (
          <button
            onClick={async () => {
              try {
                clearTimeout(timer.current);
                if (!busy && status !== "Saved" && status !== "Up to date")
                  await persist(d, step).catch(() => {});
                await queue.current;
                await post("logout");
                location.replace("/login");
              } catch (e) {
                fail(message(e));
              }
            }}
          >
            <LogOut size={16} />
            Sign out
          </button>
        )}
      </div>
      {complete ? (
        <div className="success">
          <Check size={52} />
          <h2>{preview ? "Preview complete" : "Your workspace is ready"}</h2>
          <p>
            {preview ? "No account or workspace was created." : d.workspace}
          </p>
        </div>
      ) : (
        <div className="wizard">
          <ol>
            {stages.map((s, i) => {
              const Icon = i < step ? Check : icons[i];
              return (
                <li key={s} aria-current={step === i ? "step" : undefined}>
                  <Icon size={20} />
                  {s}
                </li>
              );
            })}
          </ol>
          <form
            aria-busy={locked}
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              move();
            }}
          >
            <small>Step {step + 1} of 6</small>
            <div className="meter">
              <i style={{ width: ((step + 1) * 100) / 6 + "%" }} />
            </div>
            <fieldset disabled={locked} key={step}>
              <h1 ref={title} tabIndex={-1}>
                {headings[step]}
              </h1>
              {step === 0 && (
                <>
                  {picture("photo", "Profile photo")}
                  {field("fullName", "Full name")}
                  {field("job", "Job role (optional)")}
                </>
              )}
              {step === 1 && (
                <>
                  <div className="two">
                    {field("business", "Business name")}
                    {field("website", "Website (optional)", undefined, "url")}
                    {field("industry", "Industry", [
                      ...industries.map((a) => a[0]),
                      "Other",
                    ])}
                    {field("size", "Company size", sizes)}
                    {field("country", "Country")}
                    {field(
                      "zone",
                      "Time zone",
                      Array.from(
                        new Set([
                          d.zone,
                          "UTC",
                          ...Intl.supportedValuesOf("timeZone"),
                        ]),
                      ),
                    )}
                  </div>
                  {field(
                    "description",
                    "Business description (optional)",
                    undefined,
                    "textarea",
                  )}
                  {picture("logo", "Business logo")}
                </>
              )}
              {step === 2 && choices("goals", goals)}
              {step === 3 && (
                <>
                  <p>Select your preferences. No accounts will be connected.</p>
                  {choices("channels", sources)}
                </>
              )}
              {step === 4 && (
                <>
                  <div className="two">
                    {field("assistant", "Assistant name")}
                    {field("language", "Language", languages)}
                    {field("tone", "Tone", tones)}
                    {field("handover", "Human handover", handovers)}
                  </div>
                  {field("welcome", "Welcome message", undefined, "textarea")}
                  <Chat d={d} />
                </>
              )}
              {step === 5 && (
                <>
                  <div className="two">
                    {field("workspace", "Workspace name")}
                    {field("slug", "Unique workspace slug")}
                    {field("color", "Brand colour", undefined, "color")}
                    {field("team", "Team preferences", teams)}
                  </div>
                  <div className="review">
                    <b>
                      {d.business} · {d.industry}
                    </b>
                    <p>
                      {d.fullName} · {d.country} · {d.zone}
                    </p>
                    <p>{d.goals.join(", ")}</p>
                    <p>{d.channels.join(", ")}</p>
                    <p>
                      {d.assistant} · {d.language} · {d.tone} · {d.handover}
                    </p>
                  </div>
                </>
              )}
            </fieldset>
            {error && <p role="alert">{error}</p>}
            <div className="between">
              {step > 0 && (
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => move(true)}
                >
                  <ArrowLeft size={16} />
                  Back
                </button>
              )}
              <button
                type={preview || !ready ? "button" : "submit"}
                onClick={preview ? () => move() : undefined}
                disabled={locked}
                className="primary"
              >
                {busy
                  ? "Please wait…"
                  : step === 5
                    ? preview
                      ? "Finish preview"
                      : "Create workspace"
                    : "Continue"}
                <ArrowRight size={16} />
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
