/** Everything that changes data. Each action ends with store.touch(). */
import { parseQty, normQty } from "../lib/num.js";
import { findDuplicates } from "./parse.js";

export function createActions(store, ledger, seed) {
  const ensureDay = (d, s) => {
    const days = store.data.days;
    days[d] ??= {};
    return (days[d][s] ??= { staff: "", rows: {} });
  };
  // Every change goes through here, so the store knows which rows to merge with other writers.
  const ensureRow = (d, s, it) => {
    store.markRow(d, s, it);
    return (ensureDay(d, s).rows[it] ??= { o: "", i: "", u: "", b: "" });
  };

  /**
   * Bar/Kitchen IN is usually taken from the Stockroom, so it adds to the
   * Stockroom item's OUT for the same day. A delivery (nl) does not.
   * row.t remembers how much was already applied.
   */
  function syncStock(d, s, it) {
    const name = ledger.stockMatch(s, it);
    if (!name) return;
    const r = ensureRow(d, s, it);
    const want = r.nl ? 0 : parseQty(r.i) || 0;
    const delta = Math.round((want - (r.t || 0)) * 100) / 100;
    r.t = want;
    if (!delta) return;
    const a = ensureRow(d, "stock", name);
    const next = Math.round(((parseQty(a.u) || 0) + delta) * 100) / 100;
    a.u = next <= 0 ? "" : String(next);
  }

  return {
    setStaff(d, s, name) {
      store.markStaff(d, s);
      ensureDay(d, s).staff = name;
      store.touch();
    },

    /** f is "o" (first-day OI), "i" (IN) or "u" (OUT). OI is refused when it is carried over. */
    setField(d, s, it, f, v) {
      if (!["o", "i", "u"].includes(f)) return false;
      if (f === "o" && ledger.snapshot(d, s, it).carried) return false;
      ensureRow(d, s, it)[f] = f === "o" ? normQty(v) : v.trim();
      if (f === "i") syncStock(d, s, it);
      store.touch();
      return true;
    },

    toggleDelivery(d, s, it) {
      const r = ensureRow(d, s, it);
      r.nl = !r.nl;
      syncStock(d, s, it);
      store.touch();
    },

    /**
     * Cups and lids: the closed shifts put what the drinks used into OUT and remember it in row.a.
     * If OUT was typed over, this puts the sales number back. Returns false when there is none.
     */
    useSales(d, s, it) {
      const a = parseQty(ledger.row(d, s, it).a);
      if (a == null) return false;
      ensureRow(d, s, it).u = String(a);
      store.touch();
      return true;
    },

    /** Set OUT to 0 on every item that has no OUT entered yet. Returns how many. */
    fillBlankOut(d, s) {
      let n = 0;
      for (const it of ledger.items(s)) {
        const sn = ledger.snapshot(d, s, it);
        if (sn.counted) continue;
        ensureRow(d, s, it).u = "0";
        n++;
      }
      if (n) store.touch();
      return n;
    },

    /**
     * Opening count: the first CI for a sheet on a chosen date.
     * values = { item: "12" | "os" | "" }. Empty clears that item's opening count.
     * Returns { invalid:[items] } and saves nothing if any value is bad.
     */
    saveOpening(s, d, values) {
      const invalid = [];
      for (const [it, raw] of Object.entries(values)) {
        const v = normQty(raw);
        if (v !== "" && parseQty(v) == null) invalid.push(it);
      }
      if (invalid.length) return { invalid, saved: 0 };
      let saved = 0;
      for (const [it, raw] of Object.entries(values)) {
        const v = normQty(raw);
        if (v === "") {
          const r = store.data.days[d]?.[s]?.rows?.[it];
          if (r) {
            store.markRow(d, s, it);
            r.b = "";
          }
        } else {
          ensureRow(d, s, it).b = v;
          saved++;
        }
      }
      store.touch();
      return { invalid, saved };
    },

    clearOpening(s, d) {
      const rows = store.data.days[d]?.[s]?.rows || {};
      for (const [it, r] of Object.entries(rows)) {
        store.markRow(d, s, it);
        r.b = "";
      }
      store.touch();
    },

    /** Returns { count, dupes }. */
    saveList(s, raw) {
      const clean = raw.split("\n").map((l) => l.split("|")[0].trim()).filter(Boolean).join("\n");
      store.markList(s);
      store.data.sheets[s] = clean;
      store.touch();
      return { count: ledger.items(s).length, dupes: findDuplicates(clean), text: clean };
    },

    paperList: (s) => seed[s],

    setTheme(theme) {
      store.markTheme();
      store.data.settings.theme = theme;
      store.touch();
    },

    restore(text) {
      store.replace(JSON.parse(text));
    },
  };
}
