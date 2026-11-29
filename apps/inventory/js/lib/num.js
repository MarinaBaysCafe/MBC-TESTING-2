/** Quantity helpers. Counts are stored as strings so a half-typed value never gets lost. */

export const rnd = (x) => Math.round(x * 100) / 100;

/** "" -> null, "os" -> 0, "3,5" -> 3.5, junk or negative -> null. */
export function parseQty(v) {
  if (v == null) return null;
  const s = String(v).trim();
  if (s === "") return null;
  if (/^os$/i.test(s)) return 0;
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Number -> display string without float noise. null -> "". */
export const fmt = (n) => (n == null ? "" : String(rnd(n)));

/** Strip characters that can never be part of a quantity. Used while typing. */
export function cleanQty(v, { allowOS = false } = {}) {
  const s = String(v).trim();
  if (allowOS && /^[os]{1,2}$/i.test(s)) return s;
  return s.replace(",", ".").replace(/[^0-9.]/g, "");
}

/** What gets stored: "os" becomes "0". */
export const normQty = (v) => (/^os$/i.test(String(v).trim()) ? "0" : String(v).trim());
