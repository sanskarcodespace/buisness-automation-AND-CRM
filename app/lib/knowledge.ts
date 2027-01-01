import { matchPlan } from "./knowledge-match";
import { lookup, resolve4 } from "node:dns/promises";
import { get } from "node:https";
import ip from "ipaddr.js";
import { convert } from "html-to-text";
import { Prisma } from "@prisma/client";
import { Problem } from "./auth";
import { sql, type Query } from "./db";

export async function website(raw: string, redirects = 0): Promise<string> {
  try {
    return await fetchPage(new URL(raw), redirects);
  } catch (e) {
    if (e instanceof Problem) throw e;
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "ERR_INVALID_URL")
      throw new Problem("Enter a valid HTTPS address.");
    if (code === "ABORT_ERR" || code === "ETIMEDOUT")
      throw new Problem("Website timed out. Retry when the site is available.");
    if (
      code?.includes("CERT") ||
      code?.includes("TLS") ||
      code?.includes("SSL")
    )
      throw new Problem(
        "Website TLS verification failed. Check the site's certificate.",
      );
    throw new Problem(
      "Could not connect to the website. Check the host and network, then retry.",
    );
  }
}

async function fetchPage(u: URL, redirects: number) {
  if (redirects > 3) throw new Problem("Website exceeded three redirects.");
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.port ||
    u.hostname.endsWith(".local") ||
    !u.hostname.includes(".")
  )
    throw new Problem("Use a public HTTPS page.");
  // Use the OS resolver first on managed networks. Never retry a blocked address.
  const address = await lookup(u.hostname, { family: 4 })
    .then((v) => v.address)
    .catch(() =>
      resolve4(u.hostname)
        .then((v) => v[0])
        .catch(() => undefined),
    );
  // Only these fixed documentation pages may use the local managed proxy
  // when DNS is proxy-only. User-selected hosts still require pinned DNS.
  const proxyExample =
    !address &&
    process.env.NODE_ENV === "development" &&
    process.env.NODE_USE_ENV_PROXY === "1" &&
    !!process.env.HTTPS_PROXY &&
    [
      "https://example.org/",
      "https://example.net/",
      "https://example.com/",
    ].includes(u.href);
  if (!address && !proxyExample)
    throw new Problem(
      "DNS lookup failed for " +
        u.hostname +
        ". Check the address or server DNS, then retry.",
    );

  if (
    address &&
    (ip.parse(address).range() !== "unicast" ||
      address.startsWith("169.254.") ||
      address === "168.63.129.16")
  )
    throw new Problem("Private addresses are blocked.");
  // Pin the checked IPv4 address. Repeat validation for every redirect.
  const response = await new Promise<import("node:http").IncomingMessage>(
    (ok, no) => {
      get(
        u,
        {
          ...(address
            ? {
                agent: false as const,
                family: 4,
                lookup: ((_host, _opts, cb) =>
                  cb(null, address, 4)) as import("node:net").LookupFunction,
              }
            : {}),
          signal: AbortSignal.timeout(8500),
          headers: { Accept: "text/html,text/plain" },
        },
        ok,
      ).on("error", no);
    },
  );
  const code = response.statusCode || 0;
  if (code >= 300 && code < 400 && response.headers.location) {
    response.destroy();
    return website(new URL(response.headers.location, u).href, redirects + 1);
  }
  const type = response.headers["content-type"] || "";
  if (code !== 200 || !/^text\/(html|plain)\b/i.test(type)) {
    response.destroy();
    throw new Problem(
      code !== 200
        ? "Website returned HTTP " +
            code +
            ". Check that the page is publicly accessible."
        : "Unsupported content type. Choose an HTML or plain text page.",
    );
  }
  const pieces: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of response) {
    bytes += chunk.length;
    if (bytes > 1500000) throw new Problem("Page exceeds 1.5 MB.");
    pieces.push(chunk);
  }
  const html = Buffer.concat(pieces).toString();
  return type.startsWith("text/plain")
    ? html
    : convert(html, {
        wordwrap: false,
        selectors: ["nav", "footer", "script", "style", "form", "img"].map(
          (selector) => ({ selector, format: "skip" }),
        ),
      });
}
export async function extract(kind: string, body: string, url: string) {
  let content = body;
  if (kind === "Website") content = await website(url);
  if (kind === "PDF") {
    const { extractText } = await import("unpdf");
    const bytes = Buffer.from(body, "base64");
    if (bytes.subarray(0, 5).toString() !== "%PDF-")
      throw new Problem("Invalid PDF.");
    content = (await extractText(new Uint8Array(bytes), { mergePages: true }))
      .text;
  }
  content = content.replaceAll("\0", "").trim();
  if (!content)
    throw new Problem("No readable text found. Use a text-based document.");
  if (content.length > 100000)
    throw new Problem(
      "Split this source into sections under 100,000 characters.",
    );
  return content;
}
const stop = new Set(
  "what whats where how when is are can could do does i you we your my me the a an please tell about of for to in on at and it s this our hai hain kya ka ki ke mujhe batao aap aapka kaise में का के की है क्या हैं मुझे आपका बताइए".split(
    " ",
  ),
);
export function terms(input: string) {
  return [
    ...new Set(
      (
        input
          .normalize("NFKC")
          .toLowerCase()
          .match(/[\p{L}\p{M}\d]+/gu) || []
      ).filter((t) => !stop.has(t) && t.length <= 80),
    ),
  ];
}
export async function indexSource(
  q: Query,
  org: string,
  id: string,
  title: string,
  body: string,
  faq: boolean,
) {
  const chunks = faq
    ? [body]
    : body
        .split(/\n\s*\n/)
        .flatMap((v) => v.match(/[\s\S]{1,850}(?:\s|$)|[\s\S]{1,850}/gu) || [])
        .map((v) => v.trim())
        .filter(Boolean);
  if (chunks.length > 800)
    throw new Problem("Too many paragraphs. Split the source.");
  if (chunks.length)
    await q(
      sql`INSERT INTO "Passage"(org,source,part,body,terms) VALUES ${Prisma.join(chunks.map((part, i) => sql`(${org},${id},${i}::int,${part},${terms((faq ? title + " " : "") + part)}::text[])`))} RETURNING part`,
    );
}
export type Evidence = {
  title: string;
  url: string;
  body: string;
  part: number;
  kind: string;
};
export async function find(
  q: Query,
  org: string,
  text: string,
  ids?: string[],
) {
  const words = terms(text);
  if (!words.length || words.length > 32 || ids?.length === 0) return [];
  const plan = matchPlan(text, words);
  if (!plan.groups.length) return [];
  // Reuse existing GIN indexes, including passages created before multilingual matching.
  const filters = plan.known.length
    ? plan.known.map((group) => sql`p.terms && ${group}::text[]`)
    : plan.groups.map(([term]) => sql`p.terms @> ARRAY[${term}::text]`);
  const rows = await q<Evidence & { terms: string[] }>(
    sql`SELECT k.title,k.kind,k.url,p.body,p.part,p.terms FROM "Passage" p JOIN "KnowledgeSource" k ON k.org=p.org AND k.id=p.source
    WHERE p.org=${org} AND k.state='Ready' AND ${ids ? sql`p.source=ANY(${ids}::text[])` : sql`true`}
    AND ${Prisma.join(filters, " AND ")}
    ORDER BY (p.terms @> ${words}::text[]) DESC,(k.kind='FAQ') DESC,length(p.body),p.source,p.part LIMIT 128`,
  );
  return rows
    .filter((row) =>
      plan.matches(
        row.terms,
        (row.kind === "FAQ" ? row.title + " " : "") + row.body,
      ),
    )
    .slice(0, 12)
    .map(({ title, kind, url, body, part }) => ({
      title,
      kind,
      url,
      body,
      part,
    }));
}
