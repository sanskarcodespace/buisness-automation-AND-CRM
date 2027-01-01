import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Problem } from "./auth";
type Order = {
  id: string;
  org: string;
  amount: number;
  currency: "INR";
  operation: "charge" | "refund";
};
type Receipt = Order & { state: "Paid" | "Failed" | "Refunded" };
export interface PaymentProvider {
  settle(order: Order, method: string): { raw: string; signature: string }[];
  verify(raw: string, signature: string, expected: Order): Receipt;
}
// Raw-body verification boundary for a future Razorpay webhook adapter.
// No provider routes or external requests are enabled.
export function verifySignature(
  raw: string,
  signature: string,
  secret: Buffer,
) {
  if (secret.length < 16 || !/^[0-9a-f]{64}$/.test(signature)) return false;
  return timingSafeEqual(
    createHmac("sha256", secret).update(raw).digest(),
    Buffer.from(signature, "hex"),
  );
}
const simulationKey = randomBytes(32);
export const simulation: PaymentProvider = {
  settle(order, method) {
    const raw = JSON.stringify({
      ...order,
      state:
        order.operation === "refund"
          ? "Refunded"
          : method === "Test success"
            ? "Paid"
            : "Failed",
    });
    return [
      {
        raw,
        signature: createHmac("sha256", simulationKey)
          .update(raw)
          .digest("hex"),
      },
    ];
  },
  verify(raw, signature, expected) {
    if (!verifySignature(raw, signature, simulationKey))
      throw new Problem("Payment signature rejected.", 403);
    const receipt = JSON.parse(raw) as Receipt;
    if (
      Object.entries(expected).some(
        ([k, v]) => receipt[k as keyof Order] !== v,
      ) ||
      !(expected.operation === "refund"
        ? receipt.state === "Refunded"
        : ["Paid", "Failed"].includes(receipt.state))
    )
      throw new Problem("Payment does not match this order.", 409);
    return receipt;
  },
};
