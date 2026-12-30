import { database } from "../../lib/db";
import { Problem } from "../../lib/auth";
import { live } from "../../lib/chat";
export async function POST(req: Request) {
  try {
    if (req.headers.get("content-type")?.split(";")[0] !== "application/json")
      throw new Problem("Invalid request.", 415);
    const stream = req.body?.getReader();
    if (!stream) throw new Problem("Missing input.");
    let bytes = 0;
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { value, done } = await stream.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 8000) {
        await stream.cancel();
        throw new Problem("Message too long.", 413);
      }
      chunks.push(value);
    }
    const data = await live(
      await database(),
      JSON.parse(Buffer.concat(chunks).toString()),
    );
    return Response.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof Problem ? e.message : "Unable to process this message.",
      },
      { status: e instanceof Problem ? e.status : 400 },
    );
  }
}
