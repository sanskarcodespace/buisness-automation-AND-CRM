import { guard } from "../lib/server";
import { progress } from "../lib/workspace";
import { database } from "../lib/db";
import { Wizard } from "../wizard";
export default async function Page() {
  const user = (await guard("onboarding"))!;
  return (
    <Wizard initial={await progress((await database()).query, user.uid)} />
  );
}
