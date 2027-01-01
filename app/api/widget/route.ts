import {quotaProblem} from "../../lib/entitlements";
import { database } from "../../lib/db";
import { Problem } from "../../lib/auth";
import { visitorFile } from "../../lib/mail";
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
      if (bytes > 700000) {
        await stream.cancel();
        throw new Problem("Message too long.", 413);
      }
      chunks.push(value);
    }
    const body = JSON.parse(Buffer.concat(chunks).toString());
    const data = body?.file
      ? await visitorFile(await database(), body)
      : await live(await database(), body);
    return Response.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if(quotaProblem(e))return Response.json({error:"Chat is at capacity. Please try again later."},{status:429});
    return Response.json(
      {
        error:
          e instanceof Problem ? e.message : "Unable to process this message.",
      },
      { status: e instanceof Problem ? e.status : 400 },
    );
  }
}
