import { identityFetch } from "./session-sync";
import { z } from "zod";
export const copy = {
  English: [
    "Welcome! How can I help?",
    "I couldn’t verify that. Would you like to ask our team?",
    "Talk to our team",
    "Share contact details",
    "Request received. A team member can reply here.",
    "Thank you. Your details have been received.",
    "Start over",
    "Send",
    "Your name",
    "Email",
    "Send my details",
    "Ask a question…",
  ],
  Hindi: [
    "नमस्ते! मैं आपकी क्या मदद कर सकता हूँ?",
    "इसकी पुष्टि नहीं हो सकी। क्या आप हमारी टीम से पूछना चाहेंगे?",
    "टीम से बात करें",
    "संपर्क जानकारी दें",
    "अनुरोध मिला। हमारी टीम यहाँ जवाब दे सकती है।",
    "धन्यवाद। आपकी जानकारी मिल गई है।",
    "फिर से शुरू करें",
    "भेजें",
    "आपका नाम",
    "ईमेल",
    "मेरी जानकारी भेजें",
    "सवाल पूछें…",
  ],
  Hinglish: [
    "Namaste! Main kaise help karun?",
    "Iski confirmation nahi mili. Team se poochna chahenge?",
    "Team se baat karein",
    "Details share karein",
    "Request mil gayi. Team yahan reply kar sakti hai.",
    "Shukriya! Details mil gayi hain.",
    "Phir se shuru karein",
    "Bhejein",
    "Aapka naam",
    "Email",
    "Details bhejein",
    "Sawaal poochhein…",
  ],
};
const text = z.string().trim().min(1);
export const configuration = z
  .object({
    name: text.max(60),
    personality: text.max(300),
    instructions: z.string().max(3000),
    language: z.enum(["English", "Hindi", "Hinglish"]),
    greeting: text.max(600),
    fallback: text.max(600),
    color: z.string().regex(/^#[0-9a-f]{6}$/i),
    side: z.enum(["Left", "Right"]),
    shape: z.enum(["Rounded", "Square"]),
    logo: z
      .string()
      .max(100000)
      .regex(/^(?:data:image\/(?:png|jpeg|webp);base64,[\w+/=]+)?$/),
    sources: z.array(z.uuid()).max(100),
    flow: z
      .array(
        z.object({
          id: z.uuid(),
          parent: z.union([z.literal(""), z.uuid()]),
          label: text.max(60),
          action: z.enum(["Message", "Knowledge", "Capture", "Handoff"]),
          body: z.string().trim().max(800),
        }),
      )
      .max(40),
  })
  .refine(
    (c) =>
      c.flow.every(
        (n, i) =>
          (!n.parent ||
            c.flow
              .slice(0, i)
              .some((p) => p.id === n.parent && p.action === "Message")) &&
          (n.action !== "Message" || n.body) &&
          c.flow.findIndex((v) => v.id === n.id) === i &&
          !c.flow
            .slice(0, i)
            .some(
              (p) =>
                p.parent === n.parent &&
                p.label.toLowerCase() === n.label.toLowerCase(),
            ),
      ),
    "Check branch names, parents and messages.",
  );
export type Config = z.infer<typeof configuration>;
export const fresh: Config = {
  name: "New assistant",
  personality: "Warm and professional",
  instructions: "Answer from verified sources only.",
  language: "English",
  greeting: copy.English[0],
  fallback: copy.English[1],
  color: "#08785c",
  side: "Right",
  shape: "Rounded",
  logo: "",
  sources: [],
  flow: [],
};
export type Bot = {
  id: string;
  draft: Config;
  published: Config | null;
  version: number;
};
export type Source = {
  id: string;
  title: string;
  kind: string;
  url: string;
  state: string;
  error: string;
  modified: string;
};
export type Line = {
  at?: string;
  file?: { id: string; name: string };
  role: "Team" | "Visitor" | "Bot";
  body: string;
  cite?: string;
  url?: string;
};
export type Thread = {
  id: string;
  state: string;
  messages: Line[];
  modified: string;
};
export type Skin = {canCapture?:boolean} & Pick<
  Config,
  "color" | "name" | "language" | "greeting" | "logo" | "side" | "shape"
>;
export type ChatResult = {
  skin: Skin;
  options: { id: string; label: string }[];
  messages: Line[];
  node: string;
  state: string;
  token?: string;
  capture?: boolean;
};
export type Action = {
  attachment?: import("./mail-model").Upload;
  text?: string;
  choice?: string;
  lead?: { name: string; email: string };
  poll?: boolean;
};
export async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await identityFetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "Please retry.");
  return data;
}
export function studio<T>(org: string, change: object) {
  return post<T>("/api/identity/studio", { org, change });
}
