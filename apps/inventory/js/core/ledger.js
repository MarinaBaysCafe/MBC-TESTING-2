/**
 * Read-only inventory rules. Everything the screen shows comes from here.
 *
 *   OI    = closing count (CI) of the last counted day. Locked once it exists.
 *           Only typed by hand when there is no earlier CI at all.
 *   TOTAL = OI + IN
 *   CI    = TOTAL - OUT        (a blank OUT means nothing used, so CI = TOTAL.
 *                               Never typed, except the opening count in Setup.)
 *   OS    = out of stock: CI is 0, or the day started at 0 OI with nothing delivered.
 *
 * CI is unknown (null) only while an item has no OI, no IN and no OUT at all,
 * which happens before any opening count exists.
 * "counted" is separate: it means OUT was entered (0 counts), or the item has an opening count.
 * Cups and lids get their OUT from the POS after a shift closes (row.a), see shared/js/daily-inv.js.
 *
 * The opening count (row.b) is the first CI. It is a closing count with no
 * day behind it, so it sets the carry for every later day.
 */
import { parseList } from "./parse.js";
import { parseQty, rnd } from "../lib/num.js";

const EMPTY = Object.freeze({ o: "", i: "", u: "", b: "", nl: false, t: 0, a: "" });

export function createLedger(store) {
  let seenRev = -1;
  const dayCache = new Map();
  const listCache = new Map();
  let stockRaw = null;
  let stockMap = new Map();

  const sync = () => {
    if (seenRev !== store.rev) {
      dayCache.clear();
      seenRev = store.rev;
    }
  };

  function sections(sheet) {
    const raw = store.data.sheets[sheet] || "";
    let p = listCache.get(raw);
    if (!p) {
      if (listCache.size > 12) listCache.clear();
      p = parseList(raw);
      listCache.set(raw, p);
    }
    return p;
  }
  const items = (sheet) => sections(sheet).flatMap((s) => s.items);

  const row = (d, s, it) => store.data.days[d]?.[s]?.rows?.[it] || EMPTY;
  const staff = (d, s) => store.data.days[d]?.[s]?.staff || "";

  /** Sorted dates that have any data for this sheet. */
  function sheetDays(s) {
    sync();
    let a = dayCache.get(s);
    if (!a) {
      a = Object.keys(store.data.days).filter((k) => store.data.days[k][s]).sort();
      dayCache.set(s, a);
    }
    return a;
  }

  /** CI of the most recent counted day before `d`, or null. Walks forward, no recursion. */
  function carryBefore(d, s, it) {
    let carry = null;
    for (const k of sheetDays(s)) {
      if (k >= d) break;
      const r = store.data.days[k][s].rows[it];
      if (!r) continue;
      const b = parseQty(r.b);
      if (b != null) {
        carry = b;
        continue;
      }
      const out = parseQty(r.u);
      const inn = parseQty(r.i) || 0;
      const oi = carry != null ? carry : parseQty(r.o);
      if (oi == null && inn === 0 && out == null) continue;
      carry = rnd((oi || 0) + inn - (out || 0));
    }
    return carry;
  }

  function snapshot(d, s, it) {
    const r = row(d, s, it);
    const b = parseQty(r.b);
    if (b != null) {
      return { r, base: true, carried: false, counted: true, oi: b, inn: 0, tot: b, out: null, ci: b, os: b === 0, bad: false };
    }
    const p = carryBefore(d, s, it);
    const carried = p != null;
    const oi = carried ? p : parseQty(r.o);
    const inn = parseQty(r.i) || 0;
    const tot = rnd((oi || 0) + inn);
    const out = parseQty(r.u);
    const ci = oi == null && inn === 0 && out == null ? null : rnd(tot - (out || 0));
    return {
      r, base: false, carried, counted: out != null, oi, inn, tot, out, ci,
      os: ci === 0 || (oi === 0 && inn === 0),
      bad: ci != null && ci < 0,
    };
  }

  /** Is there any earlier CI on this sheet for the date? Used for the "no opening count" hint. */
  function hasOpening(d, s) {
    return sheetDays(s).some((k) => {
      if (k >= d) return false;
      return Object.values(store.data.days[k][s].rows).some((r) => [r.b, r.o, r.i, r.u].some((v) => parseQty(v) != null));
    });
  }

  /** Latest date that has an opening count for this sheet, or null. */
  function latestBaseline(s) {
    const days = sheetDays(s);
    for (let i = days.length - 1; i >= 0; i--) {
      if (Object.values(store.data.days[days[i]][s].rows).some((r) => parseQty(r.b) != null)) return days[i];
    }
    return null;
  }

  function progress(d, s) {
    const all = items(s);
    let done = 0;
    for (const it of all) if (snapshot(d, s, it).counted) done++;
    return { done, total: all.length };
  }

  /** Name of the same item on the Stockroom sheet (case-insensitive), or null. */
  function stockMatch(sheet, it) {
    if (sheet === "stock") return null;
    const raw = store.data.sheets.stock || "";
    if (raw !== stockRaw) {
      stockRaw = raw;
      stockMap = new Map(items("stock").map((n) => [n.toLowerCase(), n]));
    }
    return stockMap.get(it.toLowerCase()) || null;
  }

  return { sections, items, row, staff, sheetDays, snapshot, hasOpening, latestBaseline, progress, stockMatch };
}
