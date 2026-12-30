import { guard } from "../lib/server";
import { board } from "../lib/board";
import { database } from "../lib/db";
import { Problem } from "../lib/auth";
import { notFound } from "next/navigation";
import { Shell } from "../shell";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string }>;
}) {
  const user = (await guard("dashboard"))!;
  const { workspace } = await searchParams;
  if (workspace !== undefined && typeof workspace !== "string") notFound();
  let data;
  try {
    data = await board((await database()).query, user.uid, workspace);
  } catch (e) {
    if (e instanceof Problem) notFound();
    throw e;
  }
  return <Shell key={data.org} email={user.email} data={data} />;
}
