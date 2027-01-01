import SessionBoundary from "../session-boundary";
import { guard } from "../lib/server";
import { board } from "../lib/board";
import { database } from "../lib/db";
import { Problem } from "../lib/auth";
import { notFound } from "next/navigation";
import { Shell } from "../shell";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string; qa?: string; view?:string; bot?: string }>;
}) {
  const user = (await guard("dashboard"))!;
  if (!user.workspace) return <SessionBoundary revision={user.revision} />;
  const { workspace, qa, bot, view } = await searchParams;
  if (workspace !== undefined && typeof workspace !== "string") notFound();
  let data;
  try {
    data = await board((await database()).query, user.uid, workspace ?? user.workspace);
  } catch (e) {
    if (e instanceof Problem) notFound();
    throw e;
  }
  const local = process.env.NODE_ENV === "development";
  const start =
    view==="providers"?"AI Providers":
    view==="inbox"?"Unified Inbox":view==="knowledge"?"Knowledge Base":
    view==="agents"||(local&&(qa==="agents"||qa==="agent-tests"))?"AI Agents":
    view==="billing"||(local&&(qa==="billing"||qa==="billing-tests"))?"Billing":
    local && ["settings","security","security-tests","notifications","developer","workspaces","data"].includes(qa??"")?"Settings":
    local && (qa==="team"||qa==="team-tests")?"Team Members":
    local && qa==="reports"?"Reports":local && (qa==="analytics"||qa==="analytics-tests")?"Analytics":
    local && (qa==="campaigns"||qa==="campaign-tests")?"Campaigns":local && qa === "n8n"
      ? "Integrations"
      : local && (qa === "workflows" || qa === "workflow-tests")
        ? "Workflows"
        : local && (qa === "inbox" || qa === "simulation")
          ? "Unified Inbox"
          : local && qa === "contacts"
            ? "Contacts"
            : local && qa === "knowledge"
              ? "Knowledge Base"
              : local && qa === "handoff"
                ? "Chatbot Builder"
                : "Overview";
  const handoff =
    start === "Chatbot Builder" && typeof bot === "string" ? bot : undefined;
  return (
    <SessionBoundary key={user.revision} revision={user.revision}>
    <Shell
      key={
        data.org +
        start +
        (handoff ?? "") +
        (local && qa === "simulation" ? "-sim" : "")
      }
      settingsTab={local?qa:undefined}
      simulate={local && qa === "simulation"}
      start={start}
      handoff={handoff}
      email={user.email}
      data={data}
    />
    </SessionBoundary>
  );
}
