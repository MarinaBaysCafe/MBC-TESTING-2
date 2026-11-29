// Run by tests-inventory.js (or: node --test tests/inventory.test.mjs)
import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../apps/inventory/js/core/store.js";
import { createLedger } from "../apps/inventory/js/core/ledger.js";
import { createActions } from "../apps/inventory/js/core/actions.js";

const SEED = { bar: "# A\nFresh milk\nBeans", kitchen: "# K\nSriracha", stock: "# S\nBeans\nSriracha" };
const mk = () => {
  const store = createStore({ key: "t", seed: SEED, saveDelay: 0 });
  const ledger = createLedger(store);
  return { store, ledger, a: createActions(store, ledger, SEED) };
};

test("opening count carries into the next day as a locked OI", () => {
  const { a, ledger } = mk();
  a.saveOpening("bar", "2026-11-25", { "Fresh milk": "5" });
  const s = ledger.snapshot("2026-11-26", "bar", "Fresh milk");
  assert.equal(s.oi, 5);
  assert.equal(s.carried, true);
  assert.equal(a.setField("2026-11-26", "bar", "Fresh milk", "o", "99"), false); // locked
  assert.equal(ledger.snapshot("2026-11-26", "bar", "Fresh milk").oi, 5);
});

test("CI = OI + IN - OUT and chains day to day", () => {
  const { a, ledger } = mk();
  a.saveOpening("bar", "2026-11-25", { "Fresh milk": "5" });
  a.setField("2026-11-26", "bar", "Fresh milk", "i", "3");
  a.setField("2026-11-26", "bar", "Fresh milk", "u", "2");
  assert.equal(ledger.snapshot("2026-11-26", "bar", "Fresh milk").ci, 6);
  assert.equal(ledger.snapshot("2026-11-27", "bar", "Fresh milk").oi, 6);
});

test("OI zero means OS", () => {
  const { a, ledger } = mk();
  a.saveOpening("bar", "2026-11-25", { "Fresh milk": "os" });
  const s = ledger.snapshot("2026-11-26", "bar", "Fresh milk");
  assert.equal(s.oi, 0);
  assert.equal(s.os, true);
});

test("CI of 0 is OS, negative is flagged", () => {
  const { a, ledger } = mk();
  a.saveOpening("bar", "2026-11-25", { "Fresh milk": "2" });
  a.setField("2026-11-26", "bar", "Fresh milk", "u", "2");
  assert.equal(ledger.snapshot("2026-11-26", "bar", "Fresh milk").os, true);
  a.setField("2026-11-26", "bar", "Fresh milk", "u", "3");
  assert.equal(ledger.snapshot("2026-11-26", "bar", "Fresh milk").bad, true);
});

test("OI is typed by hand only when there is no earlier CI", () => {
  const { a, ledger } = mk();
  assert.equal(a.setField("2026-11-26", "bar", "Beans", "o", "4"), true);
  assert.equal(ledger.snapshot("2026-11-26", "bar", "Beans").oi, 4);
});

test("bad opening values are rejected without saving anything", () => {
  const { a, ledger } = mk();
  const r = a.saveOpening("bar", "2026-11-25", { "Fresh milk": "5", Beans: "abc" });
  assert.deepEqual(r.invalid, ["Beans"]);
  assert.equal(ledger.snapshot("2026-11-26", "bar", "Fresh milk").oi, null);
});

test("IN on bar is taken from stockroom OUT, delivery undoes it", () => {
  const { a, ledger } = mk();
  a.setField("2026-11-26", "bar", "Beans", "i", "2");
  assert.equal(ledger.row("2026-11-26", "stock", "Beans").u, "2");
  a.toggleDelivery("2026-11-26", "bar", "Beans");
  assert.equal(ledger.row("2026-11-26", "stock", "Beans").u, "");
});

test("blank OUT means CI = TOTAL, and entering OUT lowers it", () => {
  const { a, ledger } = mk();
  a.saveOpening("bar", "2026-11-25", { "Fresh milk": "5" });
  let s = ledger.snapshot("2026-11-26", "bar", "Fresh milk");
  assert.equal(s.ci, 5);
  assert.equal(s.counted, false);
  a.setField("2026-11-26", "bar", "Fresh milk", "i", "3");
  assert.equal(ledger.snapshot("2026-11-26", "bar", "Fresh milk").ci, 8);
  a.setField("2026-11-26", "bar", "Fresh milk", "u", "2");
  s = ledger.snapshot("2026-11-26", "bar", "Fresh milk");
  assert.equal(s.ci, 6);
  assert.equal(s.counted, true);
});

test("IN with no OUT still carries to the next day", () => {
  const { a, ledger } = mk();
  a.saveOpening("bar", "2026-11-25", { "Fresh milk": "5" });
  a.setField("2026-11-26", "bar", "Fresh milk", "i", "3");
  assert.equal(ledger.snapshot("2026-11-27", "bar", "Fresh milk").oi, 8);
});

test("CI stays unknown only when there is no OI, IN or OUT at all", () => {
  const { ledger } = mk();
  assert.equal(ledger.snapshot("2026-11-26", "bar", "Beans").ci, null);
});

/* ---------- the database side: other pages write to the same key while the sheet is open ---------- */
import { mergeRow } from "../apps/inventory/js/core/store.js";

function shared() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), raw: m };
}
const mkTab = (storage) => {
  const store = createStore({ key: "k", seed: SEED, storage, saveDelay: 0, watch: false });
  const ledger = createLedger(store);
  return { store, ledger, a: createActions(store, ledger, SEED) };
};
// what the POS does when a shift closes: read fresh, change, write (shared/js/daily-inv.js)
const pos = (storage, d, name, u) => {
  const db = JSON.parse(storage.getItem("k"));
  db.days[d] ??= {};
  db.days[d].bar ??= { staff: "", rows: {} };
  db.days[d].bar.rows[name] = { ...(db.days[d].bar.rows[name] || { o: "", i: "", b: "" }), u, a: u };
  storage.setItem("k", JSON.stringify(db));
};

test("a stale tab does not overwrite what a closed shift put into OUT", () => {
  const st = shared();
  const t = mkTab(st);
  t.a.setField("2026-11-27", "bar", "Beans", "i", "3"); // tab is open and has loaded
  pos(st, "2026-11-27", "Fresh milk", "7");              // shift closed elsewhere
  t.a.setField("2026-11-27", "bar", "Beans", "i", "4"); // the tab saves again, still holding the old copy
  const db = JSON.parse(st.getItem("k"));
  assert.equal(db.days["2026-11-27"].bar.rows["Fresh milk"].u, "7"); // kept
  assert.equal(db.days["2026-11-27"].bar.rows["Beans"].i, "4");      // and our own change is there
});

test("the tab takes in the POS change when storage is read again, and keeps unsaved typing", () => {
  const st = shared();
  const t = mkTab(st);
  t.a.setField("2026-11-27", "bar", "Beans", "i", "3");
  pos(st, "2026-11-27", "Fresh milk", "7");
  t.store.refresh();
  assert.equal(t.ledger.row("2026-11-27", "bar", "Fresh milk").u, "7");
  assert.equal(t.ledger.snapshot("2026-11-27", "bar", "Fresh milk").counted, true);
  assert.equal(t.ledger.row("2026-11-27", "bar", "Beans").i, "3");
});

test("same row, different fields: both survive (POS wrote OUT, the barista typed IN)", () => {
  const st = shared();
  const t = mkTab(st);
  t.a.setField("2026-11-27", "bar", "Fresh milk", "o", "5");
  pos(st, "2026-11-27", "Fresh milk", "7");
  t.a.setField("2026-11-27", "bar", "Fresh milk", "i", "2");
  const r = JSON.parse(st.getItem("k")).days["2026-11-27"].bar.rows["Fresh milk"];
  assert.deepEqual([r.o, r.i, r.u, r.a], ["5", "2", "7", "7"]);
});

test("mergeRow: only fields that changed from the base win", () => {
  const base = { o: "", i: "", u: "", b: "" };
  assert.deepEqual(mergeRow(base, { ...base, i: "3" }, { ...base, u: "7", a: "7" }), { o: "", i: "3", u: "7", b: "", a: "7" });
  assert.equal(mergeRow({ ...base, u: "5" }, { ...base, u: "" }, { ...base, u: "5" }).u, ""); // cleared on purpose
});

test("useSales puts the sales number back into OUT", () => {
  const st = shared();
  const t = mkTab(st);
  t.store.flush();
  pos(st, "2026-11-27", "Dome lids", "6");
  t.store.refresh();
  t.a.setField("2026-11-27", "bar", "Dome lids", "u", "9");
  assert.equal(t.ledger.snapshot("2026-11-27", "bar", "Dome lids").out, 9);
  assert.equal(t.a.useSales("2026-11-27", "bar", "Dome lids"), true);
  assert.equal(t.ledger.snapshot("2026-11-27", "bar", "Dome lids").out, 6);
  assert.equal(t.a.useSales("2026-11-27", "bar", "Beans"), false); // nothing from sales
});

test("sales OUT feeds the day's closing count and the next day's OI", () => {
  const st = shared();
  const t = mkTab(st);
  t.a.saveOpening("bar", "2026-11-26", { "Dome lids": "50" });
  pos(st, "2026-11-27", "Dome lids", "12");
  t.store.refresh();
  assert.equal(t.ledger.snapshot("2026-11-27", "bar", "Dome lids").ci, 38);
  assert.equal(t.ledger.snapshot("2026-11-28", "bar", "Dome lids").oi, 38);
});
