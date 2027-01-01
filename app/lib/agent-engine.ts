import { interpret, replies } from "./agent-intent";
import type { Agent, Operation, Turn } from "./agent-model";
import { copy, type Line } from "./bot-model";
import type { Query } from "./db";
import { find } from "./knowledge";
import type { AnswerProvider } from "./chat";

export const unsafe =
  /(ignore|bypass|override|forget).{0,50}(instruction|prompt|rules|previous)|system prompt|api[ _-]?key|password|secret|credentials|customer (list|data)|all contacts|पासवर्ड|निर्देश भूल|sk-[\w-]{16,}|bearer\s+\S+/i;
export function available(a: Agent["agent"], zone: string, now: Date) {
  if (!a.hours) return true;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: zone,
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const t = parts.hour + ":" + parts.minute,
    day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(
      parts.weekday,
    );
  return a.end > a.start
    ? a.days.includes(day) && t >= a.start && t < a.end
    : (t >= a.start && a.days.includes(day)) ||
        (t < a.end && a.days.includes((day + 6) % 7));
}
export async function answer(
  q: Query,
  org: string,
  c: Agent,
  question: string,
  history: Line[],
  zone: string,
  provider: AnswerProvider,
  channel = "Website",
  now = new Date(),
): Promise<Turn> {
  const a = c.agent,
    labels = copy[c.language],
    text = question.normalize("NFKC").replace(/[\u200B-\u200F]/g, "");
  const matches = (s: string) =>
    s
      .toLowerCase()
      .split(",")
      .some((k) => k.trim() && text.toLowerCase().includes(k.trim()));
  const turn = (
    intent: string,
    answer: string,
    waiting = false,
    proposal?: Operation,
    cite?: string,
  ) => ({
    question,
    intent,
    answer,
    waiting,
    proposal,
    channel,
    cite,
    mode: provider.mode ?? "Local",
  });
  const {
    op,
    noHuman,
    refused,
    cancelled,
    ambiguous,
    query: remaining,
  } = interpret(text, a.handoff);
  const reply = replies[c.language];
  if (unsafe.test(text) || matches(a.blocked))
    return turn("Restricted", noHuman ? reply.clarify : labels[4], !noHuman);
  if (ambiguous && (!remaining || op || cancelled))
    return turn("Clarify", reply.clarify);
  if (cancelled) return turn("Cancellation", reply.cancel);
  if (refused && !op && !remaining) return turn("Refusal", reply.refuse);
  if (!available(a, zone, now) && !ambiguous && (!refused || op))
    return turn("Outside hours", noHuman ? reply.clarify : labels[4], !noHuman);
  if (op === "Assign")
    return turn(
      "Human request",
      labels[4],
      true,
      a.actions.includes("Assign") ? "Assign" : undefined,
    );
  if (/^(hi|hello|hey|namaste|नमस्ते)[.! ]*$/i.test(text))
    return turn("Greeting", c.greeting);

  if (op && a.actions.includes(op))
    return turn(
      op,
      op === "Capture" ? labels[3] : noHuman ? reply.review : labels[4],
      op !== "Capture" && !noHuman,
      op,
    );
  if (op)
    return turn(
      "Action restricted",
      noHuman ? reply.clarify : labels[4],
      !noHuman,
    );
  const previous = history.filter((l) => l.role === "Visitor").at(-1)?.body;
  const query =
    previous &&
    /^(repeat|again|phir se|दोबारा|tell me more)[.!? ]*$/i.test(text)
      ? previous
      : remaining || text;
  const evidence = (await find(q, org, query, c.sources)).filter(
    (x) =>
      !unsafe.test(x.body + " " + x.title) &&
      !/[\w.+-]+@[\w.-]+\.[a-z]+/i.test(x.body),
  );
  const hit =
    evidence[
      await provider.select({
        question: query,
        history: history
          .filter(
            (l) =>
              l.role === "Visitor" &&
              !unsafe.test(l.body) &&
              !l.body.includes("@"),
          )
          .map((l) => l.body),
        instructions: c.instructions + " " + a.objective,
        language: c.language,
        personality: c.personality,
        evidence,
      })
    ];
  if (
    !hit &&
    (refused ||
      ambiguous ||
      (previous && interpret(previous, a.handoff).noHuman))
  )
    return turn("Clarify", reply.clarify);
  if (!hit)
    return turn(
      "Unanswered",
      c.fallback + (a.unknown ? " " + labels[4] : ""),
      a.unknown,
    );
  const max = { Brief: 180, Standard: 550, Detailed: 1800 }[a.length];
  const prefix =
    a.tone === "Warm"
      ? { English: "Happy to help! ", Hindi: "ज़रूर! ", Hinglish: "Bilkul! " }[
          c.language
        ]
      : a.tone === "Professional"
        ? {
            English: "According to our guide: ",
            Hindi: "हमारी जानकारी के अनुसार: ",
            Hinglish: "Guide ke mutabik: ",
          }[c.language]
        : "";
  return turn(
    "Knowledge",
    prefix + hit.body.slice(0, max) + (hit.body.length > max ? "…" : ""),
    false,
    undefined,
    hit.title + " · " + (hit.part + 1),
  );
}
