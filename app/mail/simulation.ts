import {
  channels,
  type Detail,
  type Mailbox,
  type Upload,
  type Snippet,
} from "../lib/mail-model";

export const empty = {
  search: "",
  label: "",
  owner: "",
  state: "",
  priority: "",
  status: "",
  unread: false,
  page: 0,
};
export type Query = typeof empty;
export type Command = {
  turn?:import("../lib/agent-model").Turn;
  kind: string;
  id?: string;
  text?: string;
  value?: string | string[];
  assignee?: string | null;
  inbound?: number;
  title?: string;
  file?: Upload;
  contact?: string | null;
};
export function simulation() {
  const threads: Detail[] = channels.slice(1).map((channel, i) => {
    const name = ["Nisha Rao", "Arjun Das", "Meera Shah", "Dev Singh"][i];
    const last = [
      "Can I schedule a site visit on Saturday?",
      "Do you have a brochure for the new apartments?",
      "Which projects have a 2 BHK available?",
      "Please share the updated payment schedule.",
    ][i];
    const modified = new Date(Date.now() - 60000 * (i + 1) * 9).toISOString();
    return {
      id: "sim-" + i,
      channel,
      name,
      last,
      modified,
      inbound: 1,
      unread: 1,
      assignee: null,
      botName: "Simulation",
      labels: ["Enquiry"],
      priority: i ? "Normal" : "High",
      status: "Open",
      state: i ? "Bot" : "Waiting",
      messages: [{ role: "Visitor", body: last, at: modified }],
      notes: [],
      customer: null,
    };
  });
  const files = new Map<string, Upload>(),
    snippets: Snippet[] = [];
  function list(channel: string, id: string, q: Query): Mailbox {
    const all = threads.filter(
      (t) => channel === "Simulation" || t.channel === channel,
    );
    const rows = all.filter(
      (t) =>
        (!q.unread || t.unread) &&
        (!q.owner || (t.assignee || "none") === q.owner) &&
        (!q.status || q.status === t.status) &&
        (!q.state || q.state === t.state) &&
        (!q.priority || q.priority === t.priority) &&
        t.labels.join(" ").toLowerCase().includes(q.label.toLowerCase()) &&
        [t.name, t.channel, ...t.messages.map((m) => m.body)]
          .join(" ")
          .toLowerCase()
          .includes(q.search.toLowerCase()),
    );
    return {
      rows,
      selected: all.find((t) => t.id === id) ?? null,
      unread: all.reduce((n, t) => n + t.unread, 0),
      snippets,
      total: rows.length,
    };
  }
  function apply(a: Command, uid: string) {
    const t = threads.find((v) => v.id === a.id);
    const at = new Date().toISOString();
    if (a.kind === "snippet") {
      const prior = snippets.find((v) => v.title === a.title);
      if (prior) prior.body = a.text!;
      else
        snippets.push({
          id: crypto.randomUUID(),
          title: a.title!,
          body: a.text!,
        });
    }
    if (a.kind === "removeSnippet") {
      const i = snippets.findIndex((v) => v.id === a.id);
      if (i >= 0) snippets.splice(i, 1);
    }
    if (!t) return;
    switch (a.kind) {
      case "agent": {
        const turn=a.turn
        if(!turn||t.state!=="Bot"||t.status==="Resolved")break
        t.inbound++
        t.last=turn.answer
        t.modified=at
        t.messages.push({role:"Visitor",body:turn.question,at},{role:"Bot",body:turn.answer,cite:turn.cite,at})
        if(turn.waiting)t.state="Waiting"
        break
      }
      case "seen":
        t.unread = t.inbound - a.inbound!;
        break;
      case "status":
        t.status = String(a.value);
        break;
      case "priority":
        t.priority = String(a.value);
        break;
      case "labels":
        t.labels = a.value as string[];
        break;
      case "assign":
        t.assignee = a.assignee ?? null;
        break;
      case "take":
        t.state = "Team";
        break;
      case "resume":
        t.state = "Bot";
        break;
      case "note":
        t.notes.push({ text: a.text!, at, author: uid });
        break;
      case "reply": {
        const file = a.file
          ? { id: crypto.randomUUID(), name: a.file.name }
          : undefined;
        if (file && a.file) files.set(file.id, a.file);
        t.last = a.text || file!.name;
        t.modified = at;
        t.state = "Team";
        t.status = "Open";
        t.messages.push({ role: "Team", body: t.last, at, file });
        break;
      }
    }
  }
  return { apply, list, files };
}
