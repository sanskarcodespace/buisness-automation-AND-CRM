import { z } from "zod";
export const goals = [
  "Generate leads",
  "Automate customer support",
  "Increase sales",
  "Manage customer relationships",
  "Book appointments",
  "Automate follow-ups",
  "Run marketing campaigns",
] as const;
export const sources = [
  "WhatsApp",
  "Instagram",
  "Facebook Messenger",
  "Website chatbot",
] as const;
export const sizes = ["Just me", "2–10", "11–50", "51–200", "201+"] as const;
export const tones = ["Friendly", "Professional", "Concise"] as const;
export const languages = ["English", "Hindi", "Hinglish"] as const;
export const handovers = [
  "On request",
  "When unsure",
  "Always review",
] as const;
export const teams = ["Solo", "Shared inbox", "By department"] as const;
const name = z.string().trim().min(2, "Enter at least two characters").max(90);
const image = z
  .string()
  .max(150000)
  .regex(/^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/)
  .or(z.literal(""));
export const slug = z
  .string()
  .min(3)
  .max(48)
  .regex(
    /^[a-z0-9]+(-[a-z0-9]+)*$/,
    "Use lowercase letters, numbers and single hyphens",
  );
export const schema = z
  .object({
    fullName: name,
    photo: image,
    job: z.string().trim().max(90),
    business: name,
    website: z
      .url({ protocol: /^https?$/ })
      .max(250)
      .or(z.literal("")),
    industry: name,
    description: z.string().max(600),
    size: z.enum(sizes),
    country: name,
    zone: z
      .string()
      .max(80)
      .refine((s) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: s });
          return true;
        } catch {
          return false;
        }
      }, "Select a time zone"),
    logo: image,
    goals: z.array(z.enum(goals)).min(1, "Choose a goal").max(7),
    channels: z.array(z.enum(sources)).min(1, "Choose a channel").max(4),
    assistant: name,
    tone: z.enum(tones),
    language: z.enum(languages),
    customWelcome: z.boolean().optional(),
    welcome: z.string().trim().min(1).max(300),
    handover: z.enum(handovers),
    workspace: name,
    slug,
    color: z.string().regex(/^#[0-9a-f]{6}$/i),
    team: z.enum(teams),
  })
  .strict();
export type FormDataShape = z.infer<typeof schema>;
export const greetings = {
  English: "Hi! How can I help you today?",
  Hindi: "नमस्ते! मैं आज आपकी कैसे मदद करूँ?",
  Hinglish: "Hi! Aaj main aapki kaise help karun?",
};
export function localize(data: FormDataShape, language = data.language) {
  const customWelcome =
    data.customWelcome ??
    (data.welcome !== greetings.English &&
      data.welcome !== greetings[data.language]);
  return {
    ...data,
    language,
    customWelcome,
    welcome: customWelcome ? data.welcome : greetings[language],
  };
}
export const defaults: FormDataShape = {
  fullName: "",
  photo: "",
  job: "",
  business: "",
  website: "",
  industry: "",
  description: "",
  size: "Just me",
  country: "India",
  zone: "Asia/Kolkata",
  logo: "",
  goals: [],
  channels: [],
  assistant: "Astra",
  tone: "Friendly",
  language: "English",
  welcome: greetings.English,
  handover: "When unsure",
  workspace: "",
  slug: "",
  color: "#008762",
  team: "Solo",
};
export const groups = [
  ["fullName", "photo", "job"],
  [
    "business",
    "website",
    "industry",
    "description",
    "size",
    "country",
    "zone",
    "logo",
  ],
  ["goals"],
  ["channels"],
  ["assistant", "tone", "language", "welcome", "handover"],
  ["workspace", "slug", "color", "team"],
] as const;
export const draft = z
  .object(
    Object.fromEntries(
      Object.keys(defaults).map((k) => [
        k,
        k === "goals" || k === "channels"
          ? z.array(z.string().max(80)).max(8)
          : k === "photo" || k === "logo"
            ? image
            : z.string().max(1000),
      ]),
    ),
  )
  .extend({ customWelcome: z.boolean().optional() })
  .strict();
export const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const password = z
  .string()
  .min(12, "Use at least 12 characters")
  .max(128)
  .refine((s) => !!s.trim());
export const token = z.string().regex(/^[a-f0-9]{64}$/);
