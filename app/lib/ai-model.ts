import { z } from "zod";
export const vendors = [
  "OpenAI",
  "Gemini",
  "Claude",
  "Groq",
  "Ollama",
] as const;
export type Vendor = (typeof vendors)[number];
export const labels = {
  Local: "Relay local rules",
  OpenAI: "OpenAI",
  Gemini: "Google Gemini",
  Claude: "Anthropic Claude",
  Groq: "Groq",
  Ollama: "Ollama · loopback",
  Default: "Workspace default",
};
export const modelId = z
  .string()
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9:._/-]{0,149}$/)
  .refine((s) => !s.includes(".."));
const money = z.number().min(0).max(10000000);
export const connection = z.object({
  enabled: z.boolean(),
  model: z.union([z.literal(""), modelId]),
  temperature: z.number().min(0).max(1),
  maxTokens: z.int().min(32).max(2048),
  input: money,
  output: money,
});
export const policy = z.object({
  primary: z.enum(["Local", ...vendors]),
  fallback: z.boolean(),
  daily: money,
  monthly: money,
});
export type Connection = z.infer<typeof connection>;
export type Profile = Connection & {
  models: string[];
  status: string;
  tested?: string;
};
export type Settings = z.infer<typeof policy> & {
  providers: Partial<Record<Vendor, Profile>>;
};
export const defaults: Settings = {
  primary: "Local",
  fallback: true,
  daily: 0,
  monthly: 0,
  providers: {},
};
export const blank: Profile = {
  enabled: false,
  model: "",
  temperature: 0.2,
  maxTokens: 256,
  input: 0,
  output: 0,
  models: [],
  status: "Not tested",
};
export type Snapshot = {
  config: Settings;
  version: number;
  live: boolean;
  keys: Vendor[];
  today: number;
  month: number;
  held: number;
  usage: {
    vendor: string;
    model: string;
    calls: number;
    tokens: number | null;
    cost: number | null;
  }[];
  events: {
    vendor: string;
    model: string;
    status: string;
    purpose: string;
    created: string;
  }[];
};
