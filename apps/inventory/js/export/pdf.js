/** Paper-form PDF (letter, two columns of Item / OI / IN / TOTAL / OUT / CI). jsPDF loads on demand. */
import { JSPDF_URL, PAPER_UPDATED, SHEET_BY_ID } from "../config.js";
import { fmt } from "../lib/num.js";
import { fmtMDY } from "../lib/dates.js";
import { loadScript } from "../lib/load-script.js";

const COLS = [122, 29.6, 29.6, 29.6, 29.6, 29.6];
const ROW_H = 12.4;
const TOP = 48;
const PER_COL = 54;
const LEFT = [21, 305];

export async function buildPdf(ledger, sheet, d) {
  await loadScript(JSPDF_URL);
  const { jsPDF } = window.jspdf;
  const meta = SHEET_BY_ID[sheet];
  const doc = new jsPDF({ unit: "pt", format: "letter" });

  const rows = [];
  for (const sec of ledger.sections(sheet)) {
    if (meta.pdfSections) rows.push({ sec: sec.t });
    for (const it of sec.items) rows.push({ it });
  }
  const single = rows.length <= PER_COL * 2;
  const perCol = single ? Math.ceil(rows.length / 2) : PER_COL;
  const pages = Math.max(1, Math.ceil(rows.length / (perCol * 2)));

  const center = (t, x, w, y, bold) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(6.5);
    doc.text(String(t), x + w / 2, y, { align: "center" });
  };
  const cells = (sn) => {
    if (sn.base) return ["", "", "", "", sn.ci === 0 ? "OS" : fmt(sn.ci)];
    const hasIn = sn.r.i !== "";
    return [
      sn.oi == null ? "" : sn.oi === 0 ? "OS" : fmt(sn.oi),
      hasIn ? fmt(sn.inn) : "",
      sn.oi == null && !hasIn ? "" : fmt(sn.tot),
      sn.out != null ? fmt(sn.out) : "",
      sn.ci == null ? "" : sn.ci === 0 ? "OS" : fmt(sn.ci),
    ];
  };

  doc.setLineWidth(0.5);
  for (let p = 0; p < pages; p++) {
    if (p) doc.addPage();
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text(meta.name + " Inventory", 21, 41);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text("Date:", 196, 41);
    doc.line(220, 42, 297, 42);
    doc.text(fmtMDY(d), 224, 40);
    doc.text(meta.staffLabel + ":", 371, 41);
    doc.line(398 + (meta.staffLabel.length > 5 ? 6 : 0), 42, 472, 42);
    const who = ledger.staff(d, sheet);
    if (who) doc.text(who, 404, 40);
    doc.setFontSize(5.5);
    doc.text("Updated last " + PAPER_UPDATED, 21, 762);

    for (let c = 0; c < 2; c++) {
      const start = p * perCol * 2 + c * perCol;
      const chunk = rows.slice(start, start + perCol);
      if (!chunk.length && c) continue;
      const x = LEFT[c];
      let cx = x;
      ["Item", "OI", "IN", "TOTAL", "OUT", "CI"].forEach((t, i) => {
        doc.rect(cx, TOP, COLS[i], ROW_H);
        if (i) center(t, cx, COLS[i], TOP + 8.6, true);
        else {
          doc.setFont("helvetica", "bold");
          doc.setFontSize(6);
          doc.text(t, cx + 2, TOP + 8.6);
        }
        cx += COLS[i];
      });
      chunk.forEach((r, j) => {
        const y = TOP + ROW_H * (j + 1);
        if (r.sec) {
          doc.rect(x, y, 270, ROW_H);
          doc.setFont("helvetica", "bold");
          doc.setFontSize(6.5);
          doc.text(r.sec, x + 2, y + 8.6);
          return;
        }
        let fs = 6.5;
        doc.setFont("helvetica", "normal");
        doc.setFontSize(fs);
        while (doc.getTextWidth(r.it) > COLS[0] - 4 && fs > 3.8) {
          fs -= 0.3;
          doc.setFontSize(fs);
        }
        let bx = x;
        COLS.forEach((w) => {
          doc.rect(bx, y, w, ROW_H);
          bx += w;
        });
        doc.text(r.it, x + 2, y + 8.6);
        bx = x + COLS[0];
        cells(ledger.snapshot(d, sheet, r.it)).forEach((v, i) => {
          if (v !== "") center(v, bx, COLS[i + 1], y + 8.6, i === 4);
          bx += COLS[i + 1];
        });
      });
    }
  }
  return doc.output("blob");
}
