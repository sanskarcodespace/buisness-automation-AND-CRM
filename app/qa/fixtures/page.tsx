import SessionBoundary from "../../session-boundary";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { guard } from "../../lib/server";
import { dashboard } from "../../lib/workspace";
import { database } from "../../lib/db";
import Lab from "./lab";
export const metadata = {
  title: "Relay · Fixture testing",
  robots: { index: false },
};
export default async function Fixtures() {
  if (
    process.env.NODE_ENV !== "development" ||
    (await headers()).get("host") !== "127.0.0.1:3030"
  )
    notFound();
  const user = (await guard("dashboard"))!;
  if (!user.workspace) return <SessionBoundary revision={user.revision} />;
  const { org, list, role } = await dashboard(
    (await database()).query,
    user.uid, user.workspace,
  );
  const files = await Promise.all(
    ["Relay-hours.pdf", "Relay-visits.txt"].map(async (name) => ({
      name,
      content: (
        await readFile(path.join(process.cwd(), "tests", "fixtures", name))
      ).toString("base64"),
    })),
  );
  return (
    <SessionBoundary key={user.revision} revision={user.revision}>
    <Lab
      org={org}
      workspace={list.find((w) => w.id === org)!.name}
      role={role}
      files={files}
    />
    </SessionBoundary>
  );
}
