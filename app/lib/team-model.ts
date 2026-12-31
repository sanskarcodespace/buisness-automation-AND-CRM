export const modules = [
  "CRM",
  "Inbox",
  "Tasks",
  "Studio",
  "Workflows",
  "Campaigns",
  "Reports",
  "Integrations",
  "Team",
  "Discussion",
  "Preferences",
] as const;
export type Area = (typeof modules)[number];
export const roles = ["OWNER", "ADMIN", "MANAGER", "AGENT", "VIEWER"] as const;
export function allowed(role: string, area: Area) {
  const rank = roles.findIndex((x) => x === role);
  return (
    rank >= 0 &&
    rank <=
      {
        CRM: 3,
        Inbox: 3,
        Tasks: 3,
        Studio: 2,
        Workflows: 1,
        Campaigns: 2,
        Reports: 2,
        Integrations: 1,
        Team: 2,
        Discussion: 3,
        Preferences: 4,
      }[area]
  );
}
export type Unit = { type: "department" | "squad"; name: string };
export type Person = {
  uid: string;
  name: string;
  email: string;
  role: (typeof roles)[number];
  active: boolean;
  available: boolean;
  alias: string;
  department: string;
  squad: string;
  denied: Area[];
  visited: string | null;
  load: number;
};
export type Work = {
  id: string;
  name: string;
  owner: string | null;
  kind: "CRM" | "Tasks" | "Inbox";
};
export type Directory = {
  members: Person[];
  units: Unit[];
  work: Work[];
  posts: {
    id: string;
    uid: string;
    body: string;
    parent: string | null;
    mentions: string[];
    created: string;
  }[];
  invites: { email: string; role: string; status: string; expires: string }[];
  incoming: { org: string; name: string; role: string }[];
  audit: { id: string; uid: string; event: string; created: string }[];
  qa?: { email: string; password: string; role: string }[];
};
export function answerTeam(
  question: string,
  people: Person[],
  manager: boolean,
) {
  const q = question.toLowerCase(),
    hindi = /[ऀ-ॿ]/.test(q),
    mixed = /kitn|kaun|kiske|kis |hai|sabse/.test(q);
  const active = people.filter((p) => p.active);
  if (/available|free|उपलब्ध|खाली|online/.test(q)) {
    const names = active
      .filter((p) => p.available && p.role !== "VIEWER")
      .map((p) => p.name);
    return (
      (hindi ? "उपलब्ध" : mixed ? "Available hain" : "Available") +
      " (" +
      names.length +
      "): " +
      (names.join(", ") || "—")
    );
  }
  if (/work|load|busy|काम|व्यस्त|kaam/.test(q))
    return manager
      ? (hindi ? "खुले कार्य" : mixed ? "Pending kaam" : "Open workload") +
          " · " +
          active
            .sort((a, b) => b.load - a.load)
            .map((p) => p.name + " (" + p.load + ")")
            .join(", ")
      : hindi
        ? "प्रबंधक की अनुमति चाहिए।"
        : "Manager access required.";
  if (/team|members|सदस्य|टीम/.test(q))
    return (
      (hindi
        ? "सक्रिय सदस्य"
        : mixed
          ? "Active members hain"
          : "Active members") +
      " · " +
      active.length
    );
  return hindi
    ? "उपलब्धता या काम के बारे में पूछें।"
    : "Ask about availability, team size or workload.";
}
