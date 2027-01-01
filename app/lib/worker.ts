import {billingTick} from "./billing"
import {reportTick} from "./insights"
import { campaignTick, recoverCampaignTests } from "./campaigns";
import { tick } from "./flows";
import { database } from "./db";
const shared = globalThis as typeof globalThis & {
  relayTimer?: NodeJS.Timeout;
  relayBusy?: boolean;
};
export function startWorker() {
  if (shared.relayTimer) clearInterval(shared.relayTimer);
  let repair = process.env.NODE_ENV === "development";
  shared.relayTimer = setInterval(async () => {
    if (shared.relayBusy) return;
    shared.relayBusy = true;
    try {
      if (repair) {
        await recoverCampaignTests(await database());
        repair = false;
      }
      await billingTick(await database());
      await tick(await database());
      await campaignTick(await database());
      await reportTick(await database());
    } catch {
      console.error(
        "Relay workflow worker failed. Check database and migrations.",
      );
    } finally {
      shared.relayBusy = false;
    }
  }, 4000);
  shared.relayTimer.unref();
}
