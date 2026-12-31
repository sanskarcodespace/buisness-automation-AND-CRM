const assert = require("node:assert/strict");
const {
  analyticsIntent,
  countLabel,
  defaults,
  measure,
  relevant,
  fixture,
} = require("../.test-build/insight-model");
const { deliveryChecks } = require("../.test-build/insights");
const { pdf, workbook, reportData } = require("../.test-build/report-export");
const xlsx = require("@e965/xlsx");
const { PDFDocument } = require("pdf-lib");
async function test() {
  const c = defaults("2026-12-31");
  const rows = deliveryChecks(
    Array.from({ length: 18 }, (_, i) => ({
      at: new Date(1798730000000 + i).toISOString(),
      result:
        i === 17
          ? "Simulation · lead"
          : i === 0
            ? "lead · HTTP 201 accepted"
            : i < 9
              ? "Mac login worker · lead · Unsigned rejected (401) · signed retry: HTTP 200 · execution #" +
                i +
                " accepted · HTTP 200 · execution #99 skipped duplicate"
              : i === 9
                ? "HTTP 200 · execution #90 skipped duplicate"
                : "support · Failed · timeout",
    })),
  );
  assert.equal(measure(rows, "n8n checks", c), 17);
  assert.equal(measure(rows, "n8n accepted %", c).toFixed(2), "52.94");
  assert.equal(
    rows.filter(
      (r) => relevant(r, "n8n accepted %") && r.label.startsWith("Accepted"),
    ).length,
    9,
  );
  assert.match(rows[1].label, /execution #1$/);
  assert.equal(measure([], "n8n accepted %", c), null);
  const sample = fixture("Asia/Kolkata", new Date("2026-12-31T12:00Z"));
  for (const q of [
    "कितने लीड कन्वर्ट हुए?",
    "Kitne leads convert hue?",
    "How many leads converted?",
  ])
    assert.equal(measure(sample.rows, analyticsIntent(q, "Leads"), c), 3);
  assert.equal(
    analyticsIntent("Lead conversion rate", "Leads"),
    "Conversion %",
  );
  assert.equal(analyticsIntent("कितने लीड हैं?", "Converted"), "Leads");
  assert.equal(countLabel(1, "record"), "1 record");
  assert.equal(countLabel(0, "chat"), "0 chats");
  const report = reportData(
    {
      ...c,
      filter: { Source: "Referral" },
      metrics: ["Leads", "n8n accepted %", "Revenue ₹"],
    },
    "Workspace",
    "2026-12-31",
    "Asia/Kolkata",
    [
      ["Total", 12, 900 / 17, 30000],
      ["=1+2", 0, null, 0],
    ],
  );
  const book = xlsx.read(await workbook(report), { cellNF: true });
  assert.equal(book.Sheets.Filters.B9.v, "Referral");
  const s = book.Sheets.Performance;
  assert.equal(s.B2.v, 12);
  assert.equal(s.C2.z, "0.00%");
  assert.equal((100 * s.C2.v).toFixed(2), "52.94");
  assert.equal(s.D2.v, 30000);
  assert.equal(s.A3.f, undefined);
  assert.equal(s.C3, undefined);
  const file = await pdf(report);
  assert.equal(Buffer.from(file).subarray(0, 5).toString(), "%PDF-");
  assert.equal((await PDFDocument.load(file)).getPageCount(), 1);
  assert.ok(
    (
      await PDFDocument.load(
        await pdf({ ...report, rows: Array(60).fill(report.rows[0]) }),
      )
    ).getPageCount() > 1,
  );
  console.log(
    "Delivery, multilingual conversion counts, grammar and exports passed",
  );
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
