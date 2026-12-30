import { readFile } from "node:fs/promises";
import path from "node:path";
export async function GET(
  req: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  const { file } = await params;
  if (
    process.env.NODE_ENV !== "development" ||
    req.headers.get("host") !== "127.0.0.1:3030" ||
    !["Relay-hours.pdf", "Relay-visits.txt"].includes(file)
  )
    return new Response(null, { status: 404 });
  const bytes = await readFile(
    path.join(process.cwd(), "tests", "fixtures", file),
  );
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": file.endsWith(".pdf")
        ? "application/pdf"
        : "text/plain; charset=utf-8",
      "Content-Disposition": 'attachment; filename="' + file + '"',
      "X-Content-Type-Options": "nosniff",
    },
  });
}
