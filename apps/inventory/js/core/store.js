/**
 * Persistence. Holds the whole database in memory and saves it through a
 * storage adapter (localStorage by default, swap it for an API later).
 *
 * Shape:
 *   { v:2, sheets:{bar:"# Section\nItem", ...},
 *     days:{ "2026-11-27":{ bar:{ staff:"", rows:{ "Fresh milk":{o,i,u,b,nl,t,a} } } } },
 *     settings:{ theme:"auto"|"light"|"dark" } }
 *
 * Row fields (all strings unless noted): o = OI typed on the first day, i = IN, u = OUT,
 * b = opening CI set in Setup, nl/t track the stockroom link (see actions.js),
 * a = how much the closed shifts of that day used (cups and lids from POS sales, see
 * shared/js/daily-inv.js).
 *
 * Other pages write to this same key while the app is open (a shift is closed in the POS and puts
 * the cups and lids into OUT). So the store never blindly overwrites what is stored:
 *   - actions say which rows they touched (mark*),
 *   - before every save, and when another tab changes the key, the stored copy is read again and
 *     the touched rows are merged onto it field by field (three-way: what this tab loaded, what
 *     this tab has now, what is stored now). The other writer's changes are kept.
 */
function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

function pickStorage() {
  try {
    const s = globalThis.localStorage;
    s.setItem("__t", "1");
    s.removeItem("__t");
    return s;
  } catch {
    return memoryStorage();
  }
}

const ROW_FIELDS = ["o", "i", "u", "b", "nl", "t", "a"];
// "", 0, false and a missing field all mean "nothing here" when comparing for a merge.
const blank = (v) => v === undefined || v === null || v === "" || v === false || v === 0;
const same = (x, y) => (blank(x) && blank(y)) || x === y;
const SEP = "\u0001";

/** Three-way merge of one row. Fields of `mine` that differ from `base` win, the rest come from `theirs`. */
export function mergeRow(base, mine, theirs) {
  const out = { ...(theirs || {}) };
  for (const f of ROW_FIELDS) {
    if (same(mine?.[f], base?.[f])) continue;
    if (mine?.[f] === "" || !blank(mine?.[f])) out[f] = mine[f];
    else delete out[f];
  }
  for (const f of ["o", "i", "u", "b"]) if (out[f] === undefined) out[f] = "";
  return out;
}

export function createStore({ key, seed, storage = pickStorage(), saveDelay = 300, watch = true }) {
  let lastRaw = null; // the text this tab last read from or wrote to storage
  let db = load();
  let rev = 0;
  let timer = null;
  const subs = new Set();
  const ext = new Set();
  let dirty = fresh();

  function fresh() {
    return { rows: new Set(), staff: new Set(), lists: new Set(), theme: false, all: false };
  }
  const isClean = () => !dirty.all && !dirty.theme && !dirty.rows.size && !dirty.staff.size && !dirty.lists.size;

  function normalize(j) {
    return {
      v: 2,
      sheets: { ...seed, ...(j.sheets || {}) },
      days: j.days || {},
      settings: { theme: "auto", ...(j.settings || {}) },
    };
  }

  function parse(raw) {
    try {
      const j = JSON.parse(raw);
      if (j && typeof j === "object" && j.sheets && j.days) return normalize(j);
    } catch {
      /* not usable */
    }
    return null;
  }

  function load() {
    let raw = null;
    try {
      raw = storage.getItem(key);
    } catch {
      /* blocked storage: start empty */
    }
    lastRaw = raw;
    return (raw && parse(raw)) || normalize({});
  }

  /** Put this tab's touched rows onto a freshly read copy of the database. Returns the merged copy. */
  function mergeOnto(theirs, base) {
    const bDays = base?.days || {};
    for (const k of dirty.rows) {
      const [d, s, it] = k.split(SEP);
      const mine = db.days[d]?.[s]?.rows?.[it];
      if (!mine) continue;
      theirs.days[d] ??= {};
      const bucket = (theirs.days[d][s] ??= { staff: "", rows: {} });
      bucket.rows ??= {};
      bucket.rows[it] = mergeRow(bDays[d]?.[s]?.rows?.[it], mine, bucket.rows[it]);
    }
    for (const k of dirty.staff) {
      const [d, s] = k.split(SEP);
      const mine = db.days[d]?.[s]?.staff;
      if (mine === undefined) continue;
      theirs.days[d] ??= {};
      (theirs.days[d][s] ??= { staff: "", rows: {} }).staff = mine;
    }
    for (const s of dirty.lists) if (db.sheets[s] !== undefined) theirs.sheets[s] = db.sheets[s];
    if (dirty.theme) theirs.settings.theme = db.settings.theme;
    return theirs;
  }

  /** Take in what is stored now, keeping this tab's unsaved rows. Returns true if the data changed. */
  function absorb(raw) {
    const theirs = parse(raw);
    if (!theirs) return false;
    if (dirty.all) return false;
    db = isClean() ? theirs : mergeOnto(theirs, lastRaw ? parse(lastRaw) : null);
    lastRaw = raw;
    rev++;
    return true;
  }

  /** Reads the stored text again. Only looks at what is stored right now, so late events cannot go backwards. */
  function pull() {
    let cur = null;
    try {
      cur = storage.getItem(key);
    } catch {
      return false;
    }
    return cur != null && cur !== lastRaw && absorb(cur);
  }

  const tell = () => {
    subs.forEach((fn) => fn(rev));
    ext.forEach((fn) => fn(rev));
  };

  function flush() {
    clearTimeout(timer);
    timer = null;
    const took = pull();
    try {
      const out = JSON.stringify(db);
      storage.setItem(key, out);
      lastRaw = out;
      dirty = fresh();
    } catch {
      /* storage full or blocked: keep working in memory */
    }
    if (took) tell();
  }

  const onHide = () => timer && flush();
  const onVis = () => document.hidden && onHide();
  const onStorage = (e) => {
    if (e.key === key && pull()) tell();
  };
  if (watch && typeof window !== "undefined") {
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("storage", onStorage);
  }

  return {
    get data() {
      return db;
    },
    get rev() {
      return rev;
    },
    /** Call after every change to `data`. */
    touch() {
      rev++;
      clearTimeout(timer);
      if (saveDelay > 0) timer = setTimeout(flush, saveDelay);
      else flush();
      subs.forEach((fn) => fn(rev));
    },
    /** Tell the store which part an action changed, so a save can merge it with other writers. */
    markRow(d, s, it) {
      dirty.rows.add(d + SEP + s + SEP + it);
    },
    markStaff(d, s) {
      dirty.staff.add(d + SEP + s);
    },
    markList(s) {
      dirty.lists.add(s);
    },
    markTheme() {
      dirty.theme = true;
    },
    flush,
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    /** Called when another tab or page changed the stored data and this tab took it in. */
    onExternal(fn) {
      ext.add(fn);
      return () => ext.delete(fn);
    },
    /** Check storage now (used when the tab comes back to the front). */
    refresh() {
      if (pull()) tell();
    },
    /** Replace everything (restore a backup). Throws on a bad file. */
    replace(json) {
      if (!json || typeof json !== "object" || !json.sheets || !json.days) throw new Error("Not a valid backup");
      db = normalize(json);
      dirty = fresh();
      dirty.all = true;
      this.touch();
      flush();
    },
    exportJSON: () => JSON.stringify(db),
    destroy() {
      flush();
      if (typeof window !== "undefined") {
        window.removeEventListener?.("pagehide", onHide);
        window.removeEventListener?.("storage", onStorage);
        document.removeEventListener?.("visibilitychange", onVis);
      }
    },
  };
}
