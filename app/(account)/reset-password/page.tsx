import { Account } from "../../account";
import { guard, googleReady } from "../../lib/server";
export const metadata = { title: "reset-password", robots: { index: false } };
export default async function Page() {
  await guard("account");
  return <Account mode="reset-password" google={googleReady()} />;
}
