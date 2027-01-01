import type { Settings } from "./insight-model";
type Cell = string | number | null;
export type ReportData = {
  invoice?: boolean;
  headers: string[];
  rows: Cell[][];
  context: string[][];
};
export function reportData(
  settings: Settings,
  mode: string,
  period: string,
  zone: string,
  rows: Cell[][],
): ReportData {
  return {
    headers: [settings.dimension, ...settings.metrics],
    rows,
    context: [
      ["Dataset", mode],
      ["Period", period],
      ["Time zone", zone],
      ["Dimension", settings.dimension],
      ...(["Channel", "Agent", "Campaign", "Source"] as const).map((k) => [
        k,
        settings.filter[k] || "All",
      ]),
      ["Cost per attempt", "INR " + settings.cost],
      ["Minutes saved per run", String(settings.minutes)],
    ],
  };
}
export async function workbook({ headers, rows, context }: ReportData) {
  const { utils, write } = await import("@e965/xlsx");
  const book = utils.book_new();
  const sheet = utils.aoa_to_sheet([headers, ...rows]);
  sheet["!cols"] = headers.map((x, i) => ({
    wch: i
      ? Math.max(22, x.length + 4)
      : Math.min(
          85,
          rows.reduce((n, r) => Math.max(n, String(r[0]).length + 3), 28),
        ),
  }));
  for (let i = 1; i < headers.length; i++) {
    const m = headers[i];
    for (let j = 1; j <= rows.length; j++) {
      const cell = sheet[utils.encode_cell({ r: j, c: i })];
      if (cell?.t !== "n") continue;
      if (m.endsWith("%")) {
        cell.v /= 100;
        cell.z = "0.00%";
      } else
        cell.z = m.includes("₹")
          ? '"₹"#,##0.00'
          : / min$| sec$| days$| hours$/.test(m)
            ? "#,##0.00"
            : "#,##0";
    }
  }
  const meta = utils.aoa_to_sheet([
    ["Relay report", "Selected settings"],
    ...context,
  ]);
  meta["!cols"] = [{ wch: 30 }, { wch: 80 }];
  utils.book_append_sheet(book, sheet, "Performance");
  utils.book_append_sheet(book, meta, "Filters");
  return new Uint8Array(
    write(book, { type: "array", bookType: "xlsx", compression: true }),
  );
}
export async function pdf({ headers, rows, context, invoice }: ReportData, title="Performance report") {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  doc.setTitle("Relay · "+title);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.08, 0.18, 0.16),
    green = rgb(0, 0.39, 0.29),
    wash = rgb(0.94, 0.97, 0.96);
  let page = doc.addPage([842, 595]),
    y = 0;
  const text = async (
    value: string,
    x: number,
    baseline: number,
    width: number,
    strong = false,
    size = 10,
  ) => {
    const font = strong ? bold : regular;
    const str = value.replaceAll("₹", "INR ").replace(/[\r\n\t]/g, " ");
    if (/[^\x20-\x7e·–—]/.test(str)) {
      // Browser shaping preserves Hindi conjuncts and mixed-script workspace labels.
      const canvas = document.createElement("canvas");
      canvas.width = width * 3;
      canvas.height = 54;
      const ctx = canvas.getContext("2d")!;
      ctx.font = (strong ? "bold " : "") + size * 3 + "px sans-serif";
      ctx.fillStyle = "#15352d";
      ctx.fillText(str, 0, 39, canvas.width);
      const img = await doc.embedPng(canvas.toDataURL());
      page.drawImage(img, { x, y: baseline - 5, width, height: 18 });
    } else
      page.drawText(str, {
        x,
        y: baseline,
        font,
        size: Math.min(
          size,
          width / Math.max(0.01, font.widthOfTextAtSize(str, 1)),
        ),
        color: strong ? green : ink,
      });
  };
  const parts = (s: string, n: number) =>
    Array.from(s).reduce<string[]>((lines, ch, i) => {
      if (i % n === 0) lines.push("");
      lines[lines.length - 1] += ch;
      return lines;
    }, []);
  for (let start = 1; start < headers.length; start += 4) {
    const metrics = headers.slice(start, start + 4);
    const heading = async () => {
      if (y) page = doc.addPage([842, 595]);
      await text("RELAY    /    "+title, 30, 555, 580, true, 17);
      await text("Page " + doc.getPageCount(), 754, 555, 60);
      y = 529;
      const fields = context.map(([k, v]) => k + ": " + v);
      const lines = invoice
        ? fields.flatMap((field) => parts(field, 124))
        : parts(fields.join("   ·   "), 124);
      for (const line of lines) {
        await text(line, 30, y, 782, false, 9);
        y -= 15;
      }
      y -= 12;
      await text(headers[0], 36, y, 212, true);
      for (const [j, m] of metrics.entries())
        await text(m, 260 + j * 139, y, 132, true);
      y -= 23;
    };
    await heading();
    for (const [i, row] of rows.entries()) {
      const lines = parts(String(row[0] || "—"), 33);
      for (const [lineIndex, line] of lines.entries()) {
        if (y < 36) await heading();
        if (i % 2 === 0)
          page.drawRectangle({
            x: 30,
            y: y - 6,
            width: 782,
            height: 20,
            color: wash,
          });
        await text(line, 36, y, 212, i === 0);
        if (!lineIndex)
          for (const [j, m] of metrics.entries()) {
            const n = row[start + j];
            const value =
              typeof n === "number"
                ? (m.includes("₹") ? "INR " : "") +
                  n.toLocaleString("en-IN", { minimumFractionDigits: invoice ? 2 : 0, maximumFractionDigits: 2 }) +
                  (m.endsWith("%") ? "%" : "")
                : "—";
            await text(value, 260 + j * 139, y, 132, i === 0);
          }
        y -= 20;
      }
    }
  }
  return doc.save();
}
