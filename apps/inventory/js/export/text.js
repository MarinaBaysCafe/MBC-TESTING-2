import { SHEET_BY_ID } from "../config.js";
import { fmt } from "../lib/num.js";
import { fmtMDY } from "../lib/dates.js";

export const ciLabel = (ci) => (ci == null ? "" : ci === 0 ? "OS" : fmt(ci));

/** Plain-text report: item + closing count, grouped by section. */
export function buildText(ledger, sheet, d) {
  const blocks = ledger.sections(sheet).map((sec) =>
    sec.items.map((it) => `${it} ${ciLabel(ledger.snapshot(d, sheet, it).ci)}`.trimEnd()).join("\n")
  );
  const who = ledger.staff(d, sheet);
  return `${SHEET_BY_ID[sheet].name} Inventory\n\n${blocks.join("\n\n\n")}\n\n\n${fmtMDY(d)}${who ? "\nCounted by: " + who : ""}`;
}
