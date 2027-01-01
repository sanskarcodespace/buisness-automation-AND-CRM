import { z } from "zod";
import { modelId, type Vendor, type Connection } from "./ai-model";

const base = {
  OpenAI: "https://api.openai.com/v1",
  Gemini: "https://generativelanguage.googleapis.com/v1beta",
  Claude: "https://api.anthropic.com/v1",
  Groq: "https://api.groq.com/openai/v1",
  Ollama: "http://127.0.0.1:11434/api",
};
export type Transport = (url: string, init: RequestInit) => Promise<Response>;
export class ProviderError extends Error {}
const count = z.int().nonnegative().optional();
const result = z.object({
  choices: z
    .array(z.object({ message: z.object({ content: z.string().nullable() }) }))
    .optional(),
  content: z.array(z.object({ text: z.string().optional() })).optional(),
  message: z.object({ content: z.string() }).optional(),
  candidates: z
    .array(
      z.object({
        content: z
          .object({ parts: z.array(z.object({ text: z.string().optional() })) })
          .optional(),
      }),
    )
    .optional(),
  usage: z
    .object({
      prompt_tokens: count,
      completion_tokens: count,
      input_tokens: count,
      output_tokens: count,
      cache_read_input_tokens: count,
      cache_creation_input_tokens: count,
    })
    .optional(),
  usageMetadata: z
    .object({
      promptTokenCount: count,
      totalTokenCount: count,
      candidatesTokenCount: count,
      thoughtsTokenCount: count,
    })
    .optional(),
  prompt_eval_count: count,
  eval_count: count,
});
export function parse(v: Vendor, data: unknown) {
  const r = result.parse(data),
    u = r.usage,
    g = r.usageMetadata;
  if (v === "Gemini")
    return {
      text: r.candidates?.[0]?.content?.parts.at(-1)?.text,
      input: g?.promptTokenCount,
      output:
        g?.totalTokenCount != null && g.promptTokenCount != null
          ? Math.max(0, g.totalTokenCount - g.promptTokenCount)
          : g?.candidatesTokenCount != null
            ? g.candidatesTokenCount + (g.thoughtsTokenCount ?? 0)
            : undefined,
    };
  if (v === "Claude")
    return {
      text: r.content?.find((x) => x.text)?.text,
      input:
        u?.input_tokens == null
          ? undefined
          : u.input_tokens +
            (u.cache_creation_input_tokens ?? 0) +
            (u.cache_read_input_tokens ?? 0),
      output: u?.output_tokens,
    };
  if (v === "Ollama")
    return {
      text: r.message?.content,
      input: r.prompt_eval_count,
      output: r.eval_count,
    };
  return {
    text: r.choices?.[0]?.message.content,
    input: u?.prompt_tokens,
    output: u?.completion_tokens,
  };
}
export function adapter(v: Vendor, key: string, inject?: Transport) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  if (v === "Gemini") headers["x-goog-api-key"] = key;
  else if (v === "Claude") {
    headers["x-api-key"] = key;
    headers["anthropic-version"] = "2023-06-01";
  } else if (v !== "Ollama") headers.Authorization = "Bearer " + key;
  async function request(path: string, body?: object): Promise<unknown> {
    if (!inject && process.env.RELAY_AI_LIVE !== "true")
      throw new ProviderError("Live access disabled");
    for (let i = 0; ; i++) {
      const signal = AbortSignal.timeout(body ? 12000 : 5000);
      try {
        const res = await (inject ?? fetch)(base[v] + path, {
          method: body ? "POST" : "GET",
          body: body ? JSON.stringify(body) : undefined,
          headers,
          signal,
          redirect: "error",
          cache: "no-store",
        });
        if (!res.ok) {
          await res.body?.cancel();
          if (!body && !i && [502, 503, 504].includes(res.status)) {
            await new Promise((r) => setTimeout(r, 300));
            continue;
          }
          throw new ProviderError(
            [401, 403].includes(res.status)
              ? "Credentials rejected"
              : res.status === 429
                ? "Rate limited"
                : res.status === 404
                  ? "Model or endpoint unavailable"
                  : "Provider HTTP " + res.status,
          );
        }
        return await res.json();
      } catch (e) {
        if (e instanceof ProviderError) throw e;
        throw new ProviderError(
          signal.aborted || (e instanceof Error && e.name === "TimeoutError")
            ? "Timed out"
            : "Connection or response error",
        );
      }
    }
  }
  return {
    async models() {
      const raw = await request(
        v === "Ollama"
          ? "/tags"
          : v === "Gemini"
            ? "/models?pageSize=1000"
            : v === "Claude"
              ? "/models?limit=1000"
              : "/models",
      );
      const list = z
        .array(
          z.object({
            id: z.string().optional(),
            name: z.string().optional(),
            supportedGenerationMethods: z.array(z.string()).optional(),
          }),
        )
        .parse(
          z.record(z.string(), z.unknown()).parse(raw)[
            v === "Gemini" || v === "Ollama" ? "models" : "data"
          ],
        );
      return list
        .filter(
          (m) =>
            v !== "Gemini" ||
            m.supportedGenerationMethods?.includes("generateContent"),
        )
        .map((m) => m.id ?? m.name?.replace(/^models\//, "") ?? "")
        .filter(
          (s) =>
            modelId.safeParse(s).success &&
            !(v === "Ollama" && /cloud/i.test(s)),
        )
        .sort();
    },
    async generate(c: Connection, prompt: string) {
      const model = modelId.parse(c.model),
        messages = [{ role: "user", content: prompt }],
        temperature = c.temperature;
      if (v === "Ollama" && /cloud/i.test(model))
        throw new ProviderError("Local models only");
      const [path, body] =
        v === "Gemini"
          ? [
              "/models/" + encodeURIComponent(model) + ":generateContent",
              {
                contents: [{ role: "user", parts: [{ text: prompt }] }],
                generationConfig: { temperature, maxOutputTokens: c.maxTokens },
              },
            ]
          : v === "Claude"
            ? [
                "/messages",
                { model, messages, temperature, max_tokens: c.maxTokens },
              ]
            : v === "Ollama"
              ? [
                  "/chat",
                  {
                    model,
                    messages,
                    stream: false,
                    options: { temperature, num_predict: c.maxTokens },
                  },
                ]
              : [
                  "/chat/completions",
                  {
                    model,
                    messages,
                    ...(v === "OpenAI" && /^(o\d|gpt-5)/.test(model)
                      ? {}
                      : { temperature }),
                    max_completion_tokens: c.maxTokens,
                  },
                ];
      return parse(v, await request(path, body));
    },
  };
}
