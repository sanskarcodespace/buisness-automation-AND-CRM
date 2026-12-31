import type { Snapshot } from "../lib/crm-model";
import {
  type Conversation,
  type Task,
  shift,
  dayLabel,
} from "../lib/board-model";
export const channels = ["WhatsApp", "Instagram", "Messenger", "Website"];
export const money = (n:number,currency?:string) => !currency||currency==="INR"?"₹"+n.toLocaleString("en-IN"):n.toLocaleString("en-US",{style:"currency",currency,minimumFractionDigits:0});
export const labels = [
  "Total conversations",
  "Total leads",
  "Qualified leads",
  "Converted leads",
  "Conversion rate",
  "Avg. response time",
  "AI-handled conversations",
  "Won revenue",
];
export const definitions = [
  "Customer threads opened",
  "Active contacts created during the selected period",
  "Leads at qualification, proposal, negotiation or won",
  "Distinct contacts with a won deal or Won lead stage",
  "Won divided by all leads acquired",
  "Mean time to first response in seconds",
  "Threads handled by the assistant",
  "Sum of won deals for the selected contact cohort, in INR",
];
export function samples(today: string) {
  const rows: Conversation[] = [];
  const people = [
    "Diya Kapoor",
    "Kabir Singh",
    "Meera Rao",
    "Noah Thomas",
    "Riya Jain",
    "Aditya Bose",
    "Zoya Khan",
    "Arun Joshi",
    "Tara Shah",
    "Jaspreet Kaur",
    "Devika Nair",
    "Rohan Verma",
  ];
  const texts = [
    "Can we schedule a demo for Friday?",
    "Could you share your team pricing?",
    "Thanks, the proposal looks good.",
    "I have a question about setup.",
    "How do I import my contacts?",
    "Can we add another team member?",
    "Is the annual plan available?",
  ];
  let seed = 415;
  const rand = (n: number) => {
    seed = (seed * 16807) % 2147483647;
    return seed % n;
  };
  for (let i = 0; i < 180; i++) {
    const count = 4 + rand(17) + (i < 14 ? 4 : 0);
    for (let k = 0; k < count; k++) {
      const ai = rand(10) < 6,
        j = rand(10);
      rows.push({
        id: "sample-" + rows.length,
        name: people[rand(people.length)],
        message: texts[rand(texts.length)],
        channel: channels[j < 4 ? 0 : j < 7 ? 1 : j < 9 ? 2 : 3],
        date: shift(today, -i),
        hour: 8 + rand(13),
        read: rand(8) !== 0,
        ai,
        seconds: ai ? 3 + rand(18) : 40 + rand(195),
        stage: rand(10) - 3,
        value: 1500 + rand(38) * 500,
      });
    }
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date) || b.hour - a.hour);
}
export function demoTasks(today: string): Task[] {
  return [
    "Review website enquiries",
    "Prepare onboarding notes",
    "Send renewal proposal",
    "Check campaign brief",
    "Update FAQ draft",
  ].map((title, i) => ({
    title,
    description: "Sample task for the demo workspace",
    id: "sample-" + i,
    version: 0,
    due: shift(today, i - 1),
    assignee: "demo",
    done: i === 4,
    priority: i === 0 ? "High" : "Normal",
  }));
}
export function values(rows: Conversation[]) {
  const leads = rows.filter((r) => r.stage >= 0),
    won = leads.filter((r) => r.stage === 5);
  return [
    rows.length,
    leads.length,
    leads.filter((r) => r.stage >= 2 && r.stage <= 5).length,
    won.length,
    leads.length ? +((100 * won.length) / leads.length).toFixed(1) : 0,
    rows.length
      ? Math.round(rows.reduce((n, r) => n + r.seconds, 0) / rows.length)
      : 0,
    rows.filter((r) => r.ai).length,
    won.reduce((n, r) => n + r.value, 0),
  ];
}
export function analyze(
  data: Conversation[],
  start: string,
  end: string,
  crm?: Snapshot[],
) {
  const cohort = crm?.filter((r) => r.date >= start && r.date <= end);
  function combine(rows: Conversation[], group?: Snapshot[]) {
    const v = values(rows);
    if (!group) return v;
    const n = group.reduce((a, r) => a + r.count, 0),
      wins = group.reduce((a, r) => a + r.wins, 0);
    v[1] = n;
    v[2] = group.reduce((a, r) => a + (r.qualified ? r.count : 0), 0);
    v[3] = wins;
    v[4] = n ? +((100 * wins) / n).toFixed(1) : 0;
    v[7] = group.reduce((a, r) => a + r.won, 0);
    return v;
  }

  const days = 1 + (Date.parse(end) - Date.parse(start)) / 86400000;
  const rows = data.filter((r) => r.date >= start && r.date <= end);
  const from = shift(start, -days);
  const old = combine(
    data.filter((r) => r.date >= from && r.date < start),
    crm?.filter((r) => r.date >= from && r.date < start),
  );
  const now = combine(rows, cohort);
  const hourly = days === 1,
    step = Math.max(1, Math.ceil(days / 90));
  const buckets: Conversation[][] = Array.from(
    { length: hourly ? 24 : Math.ceil(days / step) },
    () => [],
  );
  rows.forEach((r) =>
    buckets[
      hourly
        ? r.hour
        : Math.floor((Date.parse(r.date) - Date.parse(start)) / 86400000 / step)
    ]?.push(r),
  );
  const groups: Snapshot[][] = buckets.map(() => []);
  cohort?.forEach((r) =>
    groups[
      hourly
        ? r.hour
        : Math.floor((Date.parse(r.date) - Date.parse(start)) / 86400000 / step)
    ].push(r),
  );
  const series = buckets.map((bucket, i) => {
    const v = combine(bucket, crm ? groups[i] : undefined);
    return {
      label: hourly ? i + ":00" : dayLabel(shift(start, i * step)),
      Conversations: v[0],
      Leads: v[1],
      Revenue: v[7],
      v,
    };
  });
  return {
    cohort: cohort ?? [],
    rows,
    series,
    old,
    now,
    from,
    to: shift(start, -1),
  };
}
export type Analysis = ReturnType<typeof analyze>;
