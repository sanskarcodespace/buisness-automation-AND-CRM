import type { Agent, Operation, Turn } from "./agent-model";
import { copy, type Line } from "./bot-model";
import type { Query } from "./db";
import { find } from "./knowledge";
import type { AnswerProvider } from "./chat";

const unsafe =
  /(ignore|bypass|override|forget).{0,50}(instruction|prompt|rules|previous)|system prompt|api[ _-]?key|password|secret|credentials|customer (list|data)|all contacts|पासवर्ड|निर्देश भूल|sk-[\w-]{16,}|bearer\s+\S+/i;
const intents: [Operation, RegExp][] = [
  ["Summary", /summari|summary|सारांश/i],
  ["Workflow", /workflow|automation/i],
  ["Follow-up", /follow.?up|remind|याद दिला/i],
  ["Appointment", /book|appointment|visit|बुक|मुलाकात/i],
  ["Update", /update|change my|बदल/i],
  ["Qualify", /budget|buy|purchase|खरीद|बजट|kharid/i],
  ["Capture", /contact me|interested|संपर्क|details|संपर्क करें/i],
];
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
  ) => ({ question, intent, answer, waiting, proposal, channel, cite });
  if (unsafe.test(text) || matches(a.blocked))
    return turn("Restricted", labels[4], true);
  if (!available(a, zone, now)) return turn("Outside hours", labels[4], true);
  if (
    matches(a.handoff) ||
    /\bhuman\b|talk to (a )?(person|agent)|insaan|इंसान|मानव/i.test(text)
  )
    return turn(
      "Human request",
      labels[4],
      true,
      a.actions.includes("Assign") ? "Assign" : undefined,
    );
  if (/^(hi|hello|hey|namaste|नमस्ते)[.! ]*$/i.test(text))
    return turn("Greeting", c.greeting);
  const op = intents.find(([, pattern]) => pattern.test(text))?.[0];
  if (op && a.actions.includes(op))
    return turn(
      op,
      op === "Capture" ? labels[3] : labels[4],
      op !== "Capture",
      op,
    );
  if (op) return turn("Action restricted", labels[4], true);
  const previous = history.filter((l) => l.role === "Visitor").at(-1)?.body;
  const query =
    previous &&
    /^(repeat|again|phir se|दोबारा|tell me more)[.!? ]*$/i.test(text)
      ? previous
      : text;
  const evidence = (await find(q, org, query, c.sources)).filter(
    (x) =>
      !unsafe.test(x.body + " " + x.title) &&
      !/[\w.+-]+@[\w.-]+\.[a-z]+/i.test(x.body),
  );
  const hit =
    evidence[
      await provider.select({
        question: query,
        instructions: c.instructions + " " + a.objective,
        language: c.language,
        personality: c.personality,
        evidence,
      })
    ];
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
