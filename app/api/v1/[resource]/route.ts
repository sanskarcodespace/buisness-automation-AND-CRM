import { apiRead } from "../../../lib/settings";
import { database } from "../../../lib/db";
import { Problem } from "../../../lib/auth";
export async function GET(
  req: Request,
  { params }: { params: Promise<{ resource: string }> },
) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const token = req.headers
      .get("authorization")
      ?.match(/^Bearer (rly_[\w-]{43})$/)?.[1];
    if (!token) throw new Problem("Bearer key required.", 401);
    return Response.json(
      await apiRead(await database(), token, (await params).resource),
      { headers },
    );
  } catch (e) {
    return Response.json(
      { error: e instanceof Problem ? e.message : "Unable to read records." },
      { status: e instanceof Problem ? e.status : 500, headers },
    );
  }
}
