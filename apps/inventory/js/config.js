/** App-wide constants. Nothing in here touches the DOM. */

// The daily inventory lives in the cafe's own database key (backed up with everything else,
// synced by shared/js/cloud.js, cleared by Data > Start fresh). Keep it equal to KEY in shared/js/daily-inv.js.
export const STORAGE_KEY = "marinabays_dailyinv_v1";

// The standalone version of this app used this key. If it is found (same web address) and
// the new key is still empty, its data is copied over once.
export const LEGACY_STORAGE_KEY = "cafe_inventory_v1";

// The only sheet the POS fills by itself (cups and lids used by the drinks sold).
export const SALES_SHEET = "bar";

// Printed in the PDF footer, matches the paper forms.
export const PAPER_UPDATED = "July 9, 2026";

export const SHEETS = [
  { id: "bar", name: "Bar", staffLabel: "Barista", pdfSections: false },
  { id: "kitchen", name: "Kitchen", staffLabel: "Staff", pdfSections: true },
  { id: "stock", name: "Stockroom", staffLabel: "Barista", pdfSections: false },
];
export const SHEET_BY_ID = Object.fromEntries(SHEETS.map((s) => [s.id, s]));

export const TABS = [
  { id: "bar", label: "Bar", icon: "cup" },
  { id: "kitchen", label: "Kitchen", icon: "pot" },
  { id: "stock", label: "Stockroom", icon: "box" },
  { id: "out", label: "Output", icon: "doc" },
  { id: "set", label: "Setup", icon: "sliders" },
];

export const JSPDF_URL =
  "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
