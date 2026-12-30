import { z } from "zod";
export const host = "https://workflow.ace10x.com";
export const routes = ["lead", "follow-up", "support"] as const;
export type Route = (typeof routes)[number];
export const names = {
  lead: "Lead capture",
  "follow-up": "Follow-up reminder",
  support: "Support escalation",
};
export const sources = [
  "contact",
  "name",
  "email",
  "stage",
  "score",
  "message",
  "source",
  "location",
  "thread",
  "task",
  "due",
] as const;
export const mapping = z.partialRecord(
  z.enum(sources),
  z
    .string()
    .regex(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/)
    .refine((v) => !["constructor", "prototype"].includes(v)),
);
export type Mapping = z.infer<typeof mapping>;
export const defaults: Record<Route, Mapping> = {
  lead: {
    contact: "contactId",
    name: "name",
    email: "email",
    score: "score",
    stage: "stage",
    source: "source",
  },
  "follow-up": {
    contact: "contactId",
    task: "taskId",
    due: "due",
    name: "name",
  },
  support: {
    thread: "conversationId",
    message: "message",
    contact: "contactId",
  },
};
export const sample = {
  contact: "sample-contact",
  name: "Example Lead",
  email: "demo@example.invalid",
  score: 85,
  stage: "new",
  source: "Example",
  location: "Sample city",
  message: "Example support request",
  thread: "sample-thread",
  task: "sample-task",
  due: "2030-01-01 12:00",
};
export function path(org: string, r: Route) {
  return "relay-" + org + "-" + r;
}
export function envelope(
  r: Route,
  map: Mapping,
  data: Partial<Record<(typeof sources)[number], unknown>>,
  event: string,
  id: string,
  test: boolean,
) {
  return {
    id,
    event,
    route: r,
    test,
    fields: Object.fromEntries(
      sources.flatMap((k) => (map[k] ? [[map[k], data[k] ?? null]] : [])),
    ),
  };
}
export type Status = {
  health?: {
    direct: string;
    worker: string;
    login: string;
    temporary: boolean;
  };
  signed?: boolean;
  configured: boolean;
  live: boolean;
  target: string | null;
  checks: { at: string; result: string }[];
  options: { id: string; name: string }[];
};
export function template(
  org: string,
  r: Route,
  signed = false,
  credential?: { id: string; name: string },
) {
  const hook = "Relay webhook",
    verify = "Validate signed event",
    unique = "Skip repeated events",
    output = names[r];
  const link = (node: string) => ({
    main: [[{ node, type: "main", index: 0 }]],
  });
  const transform = {
    lead: "const record = {contactId:f.contactId, name:f.name, email:f.email, source:f.source, stage:f.stage, priority:f.score == null ? 'Unscored' : f.score>=75 ? 'Hot' : f.score>=40 ? 'Warm' : 'Cold'};",
    "follow-up":
      "const record = {taskId:f.taskId, contactId:f.contactId, due:f.due, reminder:'Follow up with '+(f.name || 'customer')+' at '+(f.due || 'the scheduled time')};",
    support:
      "const record = {thread:f.conversationId, queue:'Human support', priority:/urgent|emergency/i.test(f.message || '') ? 'High' : 'Normal', summary:String(f.message || '').slice(0,240)};",
  }[r];
  const purpose = {
    lead: "Review new lead",
    "follow-up": "Prepare reminder",
    support: "Escalate to support",
  }[r];
  return {
    name: "Relay · " + output,
    active: false,
    settings: {
      executionOrder: "v1",
      saveDataSuccessExecution: "none",
      saveDataErrorExecution: "none",
      saveManualExecutions: false,
    },
    nodes: [
      {
        id: crypto.randomUUID(),
        ...(signed && credential
          ? { credentials: { jwtAuth: credential } }
          : {}),
        webhookId: crypto.randomUUID(),
        name: hook,
        type: "n8n-nodes-base.webhook",
        typeVersion: 2,
        position: [0, 0],
        parameters: {
          httpMethod: "POST",
          path: path(org, r),
          authentication: signed ? "jwtAuth" : "headerAuth",
          responseMode: "lastNode",
          options: {},
        },
      },
      ...(signed
        ? [
            {
              id: crypto.randomUUID(),
              name: verify,
              type: "n8n-nodes-base.code",
              typeVersion: 2,
              position: [250, 0],
              parameters: {
                jsCode: `const p = $input.first().json.jwtPayload;
if (!p || p.iss !== "relay" || p.aud !== ${JSON.stringify(path(org, r))} || p.route !== "${r}" || !p.id || p.id !== p.jti || !p.fields || !p.exp || p.exp*1000 <= Date.now()) throw Error("Invalid Relay claims");
return [{json:{body:p}}];`,
              },
            },
          ]
        : []),
      {
        id: crypto.randomUUID(),
        ...(signed ? { alwaysOutputData: true } : {}),
        name: unique,
        type: "n8n-nodes-base.removeDuplicates",
        typeVersion: 2,
        position: [signed ? 500 : 260, 0],
        parameters: {
          operation: "removeItemsSeenInPreviousExecutions",
          dedupeValue: "={{ $json.body.id }}",
          options: { historySize: 10000 },
        },
      },
      {
        id: crypto.randomUUID(),
        name: output,
        type: "n8n-nodes-base.code",
        typeVersion: 2,
        position: [signed ? 750 : 520, 0],
        parameters: {
          jsCode: `const p = $input.first().json.body;
${signed ? "if (!p) return [{json:{duplicate:true,execution:String($execution.id)}}];" : ""}
if (p.route !== '${r}' || !p.id || !p.fields) throw Error('Invalid Relay event');
if (p.test) return [{json:{test:true,accepted:true,id:p.id,execution:String($execution.id)}}];
const f=p.fields;
${transform}
return [{json:{execution:String($execution.id),record, id:p.id, event:p.event, action:'${purpose}', fields:p.fields}}];`,
        },
      },
    ],
    connections: {
      [hook]: link(signed ? verify : unique),
      ...(signed ? { [verify]: link(unique) } : {}),
      [unique]: link(output),
    },
  };
}
