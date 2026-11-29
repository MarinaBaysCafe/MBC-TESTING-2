/** Dates are plain "YYYY-MM-DD" strings. "Today" is the Philippine date (Asia/Manila), like every other cafe app. */
const p = (n) => String(n).padStart(2, "0");

export const toKey = (d) => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
const PH = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" });
export const todayKey = () => PH.format(new Date());
export const isKey = (k) => /^\d{4}-\d{2}-\d{2}$/.test(k || "");

export function fromKey(k) {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
}
export function shiftDay(k, n) {
  const d = fromKey(k);
  d.setDate(d.getDate() + n);
  return toKey(d);
}
export const fmtMDY = (k) => {
  const [y, m, d] = k.split("-");
  return `${m}/${d}/${y}`;
};
export const fmtWeekday = (k) => fromKey(k).toLocaleDateString(undefined, { weekday: "long" });
export const fmtShort = (k) =>
  fromKey(k).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
