import { z } from "zod";
import { database, sql } from "../../../lib/db";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ bot: string }> },
) {
  const { bot } = await params;
  const missing = () => new Response(null, { status: 404 });
  if (
    process.env.NODE_ENV !== "development" ||
    req.headers.get("host") !== "127.0.0.1:3030" ||
    !z.uuid().safeParse(bot).success
  )
    return missing();
  const db = await database();
  const [row] = await db.query(
    sql`SELECT id FROM "Chatbot" WHERE id=${bot} AND published IS NOT NULL`,
  );
  if (!row) return missing();
  return new Response(
    `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Relay · Live widget QA</title>
<style>
@font-face{font-family:Onest;src:url(/onest.woff2)}
body{margin:0;background:#f4f8f6;color:#15362b;font:16px/1.6 Onest,system-ui}
main{max-width:550px;margin:9vh auto;padding:clamp(20px,5vw,48px);background:white;border:1px solid #dae7e0;border-radius:22px}
small{color:#007859;font-weight:650;letter-spacing:.09em}h1{letter-spacing:-.04em;line-height:1.1}li{margin-bottom:14px}ol{padding-left:22px}
a{color:#00674a;font-weight:600}nav{display:flex;gap:18px;flex-wrap:wrap;border-top:1px solid #dce5e0;padding-top:22px}
@media(max-width:700px){main{margin:18px 12px 100px}}
</style></head>
<body><main><small>RELAY / LOCAL QA</small><h1>Published website chat</h1>
<p>This widget writes to the real local workspace. Use test details only.</p>
<ol><li>Open the chat bubble and send a message. Reload this tab and reopen the chat to check its history.</li>
<li>Share contact details with a new test email. Open Contacts to find the lead.</li>
<li>Request the team. Send a reply from Conversations and return to this tab to receive it.</li></ol>
<nav><a target="_blank" rel="noopener" href="/dashboard?qa=contacts">Contacts ↗</a>
<a target="_blank" rel="noopener" href="/dashboard?qa=handoff&amp;bot=${bot}">Conversations ↗</a>
<a target="_blank" rel="noopener" href="/dashboard?qa=knowledge">Knowledge Base ↗</a></nav>
</main><script async src="/relay.js" data-bot="${bot}"></script></body></html>`,
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex",
        "Content-Security-Policy":
          "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      },
    },
  );
}
