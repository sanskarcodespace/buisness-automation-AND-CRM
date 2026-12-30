import { database } from "../../lib/db";
import { receive } from "../../lib/flows";
import { Problem } from "../../lib/auth";
export async function POST(req: Request) {
  try {
    const auth = req.headers.get("authorization") || "";
    if (!auth.startsWith("Bearer "))
      throw new Problem("Bearer token required.", 401);
    const reader = req.body?.getReader();
    if (!reader) throw new Problem("Expected JSON.");
    const chunks: Buffer[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if ((size += value.length) > 8192) {
        await reader.cancel();
        throw new Problem("Payload too large.", 413);
      }
      chunks.push(Buffer.from(value));
    }
    const data = JSON.parse(Buffer.concat(chunks).toString());
    return Response.json(
      await receive(
        (await database()).query,
        auth.slice(7),
        req.headers.get("idempotency-key") || "",
        data,
        new URL(req.url).searchParams.get("test") === "1",
        new URL(req.url).searchParams.get("provider") === "n8n",
      ),
    );
  } catch (e) {
    return Response.json(
      { error: e instanceof Problem ? e.message : "Invalid webhook request." },
      { status: e instanceof Problem ? e.status : 400 },
    );
  }
}
