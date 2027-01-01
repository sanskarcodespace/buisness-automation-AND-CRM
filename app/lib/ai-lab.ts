import { assistant, settings } from "./ai-service";
import { blank, vendors } from "./ai-model";
import { adapter, type Transport } from "./ai-adapters";
import type { Query } from "./db";
import type { Agent } from "./agent-model";
import { answer } from "./agent-engine";
import { Problem } from "./auth";

export async function providerLab(
  q: Query,
  org: string,
  other: string,
  uid: string,
  bot: string,
  c: Agent,
  pass: (name: string, v: unknown) => void,
) {
  const zone = "Asia/Kolkata";
  const ok: Transport = async (url, init) => {
    if (init.method === "GET")
      return Response.json({ data: [{ id: "synthetic" }] });
    if (url.includes("googleapis"))
      return Response.json({
        candidates: [{ content: { parts: [{ text: "0" }] } }],
        usageMetadata: { promptTokenCount: 12, totalTokenCount: 15 },
      });
    if (url.includes("anthropic"))
      return Response.json({
        content: [{ text: "0" }],
        usage: { input_tokens: 12, output_tokens: 3 },
      });
    if (url.includes("127.0.0.1"))
      return Response.json({
        message: { content: "0" },
        prompt_eval_count: 12,
        eval_count: 3,
      });
    return Response.json({
      choices: [{ message: { content: "0" } }],
      usage: { prompt_tokens: 12, completion_tokens: 3 },
    });
  };
  const profile = { ...blank, model: "synthetic", input: 10, output: 20 };
  for (const vendor of vendors) {
    const result = await adapter(vendor, "synthetic", ok).generate(
      profile,
      "Test",
    );
    pass(
      "Simulated " + vendor + " usage",
      result.text === "0" && result.input === 12 && result.output === 3,
    );
  }
  const call = (kind: string, version: number, extra: object = {}) =>
    settings(
      q,
      org,
      uid,
      zone,
      { kind, vendor: "OpenAI", version, ...extra },
      ok,
    );
  const s = await call("configure", 0, {
    profile,
    key: "synthetic-credential",
  });
  pass(
    "Masked credential",
    s.keys.includes("OpenAI") &&
      !JSON.stringify(s).includes("synthetic-credential"),
  );
  const probe = await call("probe", 1);
  pass(
    "Simulated model discovery",
    probe.config.providers.OpenAI?.models[0] === "synthetic",
  );
  await call("configure", 2, {
    profile: { ...profile, enabled: true },
    confirm: true,
  });
  const policy = { primary: "OpenAI", daily: 10, monthly: 50, fallback: true };
  await call("policy", 3, { policy });
  const test = (transport: Transport) =>
    answer(
      q,
      org,
      c,
      "ऑर्किड वर्कशॉप कब शुरू होगी?",
      [],
      zone,
      assistant(q, org, bot, c, zone, "Playground", transport),
    );
  const r = await test(ok);
  pass(
    "Simulated multilingual selection",
    r.mode === "Simulated · OpenAI" && r.answer.includes("10 AM") && r.cite,
  );
  const totals = await call("providers", 4);
  pass(
    "Metered estimate",
    totals.usage[0]?.tokens === 15 && totals.month === 0.00018,
  );
  const isolated = await settings(
    q,
    other,
    uid,
    zone,
    { kind: "providers" },
    ok,
  );
  pass(
    "No cross-tenant keys or spend",
    !isolated.keys.length &&
      !isolated.usage.length &&
      isolated.config.primary === "Local",
  );
  const invalid = await test(async () => new Response(null, { status: 401 }));
  pass(
    "Invalid credentials → local",
    invalid.mode?.includes("Credentials rejected") && invalid.cite,
  );
  const timed = await test(async () => {
    throw new DOMException("Synthetic", "TimeoutError");
  });
  pass("Timeout → local", timed.mode?.includes("Timed out") && timed.cite);
  const rejected = await test(async () =>
    Response.json({ choices: [{ message: { content: "unverified prose" } }] }),
  );
  pass(
    "No arbitrary provider prose",
    rejected.intent === "Unanswered" && !rejected.answer.includes("unverified"),
  );
  const limited = await test(async () => new Response(null, { status: 429 }));
  pass("Rate limit fallback", limited.mode?.includes("Rate limited"));
  await call("policy", 4, { policy: { ...policy, daily: 0, fallback: false } });
  let called = false;
  const exceeded = await test(async () => {
    called = true;
    throw new Problem("Unexpected transport");
  });
  pass(
    "Budget cutoff without fallback",
    !called && exceeded.mode?.includes("Budget cutoff") && exceeded.waiting,
  );
}
