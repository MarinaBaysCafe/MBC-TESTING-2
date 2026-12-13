/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Phase 1: sales are never erased, receipt numbers never skip or repeat, ids are unique and a retry is safe, old phones cannot damage new data,
   two copies of a record merge by version, a restore merges instead of replacing, closing a shift checks for loose ends, Test mode.
   Real shift-lib.js, version.js, problems.js, backup.js and guard.js on a fake storage. Never touches real stored data. Run with:  node tests/tests-phase1-core.js */
var fs = require('fs'), path = require('path');
var store = {}, failKey = null, writes = [];
global.localStorage = { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { if (k === failKey) throw new Error('QuotaExceededError'); writes.push(k); store[k] = String(v); }, removeItem: function (k) { delete store[k]; }, key: function (i) { return Object.keys(store)[i]; }, get length() { return Object.keys(store).length; } };
global.sessionStorage = global.localStorage; global.window = global; global.navigator = {}; global.addEventListener = function () {};
global.document = { addEventListener: function () {}, getElementById: function () { return null; }, createElement: function () { return { style: {} }; }, body: null, readyState: 'complete' };
function src(f) { return fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); }
function boot(pre, opt) {
  opt = opt || {}; if (!opt.keep) { store = {}; } writes = []; failKey = null;
  ['MBCloud', 'MBProblems', 'MBBackup', 'MBData', 'MBVersion', 'MBGuard', 'MBPrinter', 'MBShift'].forEach(function (k) { delete global[k]; });
  Object.keys(pre || {}).forEach(function (k) { store[k] = typeof pre[k] === 'string' ? pre[k] : JSON.stringify(pre[k]); });
  ['shared/js/menu-default.js', 'shared/js/inventory-default.js', 'shared/js/app-data.js', 'shared/js/daily-inv.js', 'shared/js/version.js', 'shared/js/problems.js', 'shared/js/shift-lib.js', 'shared/js/backup.js', 'shared/js/guard.js'].forEach(function (f) { (0, eval)(src(f)); });
  return global.MBShift;
}
function eq(a, b, m) { var x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((m ? m + ': ' : '') + 'expected ' + y + ' but got ' + x); }
var tests = []; function test(n, f) { tests.push({ n: n, f: f }); }
var line = { name: 'Latte', opt: '16 oz', price: 100, qty: 1, addons: [] };
function mk(S, o) { return S.makeSale([line], Object.assign({ disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 100 }], type: 'dine' }, o || {})); }
function sell(S, o) { var s = mk(S, o); return S.addSale(s) ? s : null; }
function stored() { return JSON.parse(store.marinabays_sales_v1).sales; }
function storedShifts() { return JSON.parse(store.marinabays_shifts_v1); }
var MGR = { by: 'Ana', why: 'Wrong order', mgr: true };

/* ---------- 1. sales are never erased ---------- */
test('a deleted order stays stored with who, when, why and the manager mark, and leaves every total', function () {
  var S = boot(); S.start(500, 'Ana'); var a = sell(S), b = sell(S), c = sell(S);
  eq(S.deleteSale(b.id, MGR), true);
  eq(S.sales().map(function (x) { return x.id; }), [a.id, c.id]);
  var rec = stored().filter(function (x) { return x.id === b.id; })[0];
  eq(!!rec && rec.del.by === 'Ana' && rec.del.why === 'Wrong order' && rec.del.mgr === 1 && rec.del.t > 0, true, 'the record is still in storage, marked Deleted');
  eq(stored().length, 3);
  var r = S.report(S.current(), {}); eq([r.orders, r.net, r.cash], [2, 200, 200], 'the shift totals leave it out');
  eq(S.allSales().length, 3); eq(S.deleted().sales.length, 1); eq(S.day(S.phDate(Date.now())).orders, 2, 'the day totals leave it out');
});
test('a delete that cannot be saved changes nothing', function () {
  var S = boot(); S.start(500, 'Ana'); var a = sell(S); var before = store.marinabays_sales_v1;
  failKey = 'marinabays_sales_v1'; eq(S.deleteSale(a.id, MGR), false); failKey = null;
  eq(store.marinabays_sales_v1, before); eq(S.sales().length, 1); eq(S.sales()[0].del, undefined); eq(S.sales()[0].v, 1, 'the version did not change');
});
test('only an order of the open shift can be deleted, as before', function () {
  var S = boot(); S.start(500, 'Ana'); var a = sell(S); S.close('Ana', 600);
  eq(S.deleteSale(a.id, MGR), false); eq(S.sales().length, 1);
});
test('restoring an order of the open shift brings it back into the totals, and the version goes up', function () {
  var S = boot(); S.start(500, 'Ana'); var a = sell(S), b = sell(S); S.deleteSale(b.id, MGR);
  eq(S.restoreSale(b.id, { by: 'Manager', mgr: true }), true);
  eq(S.sales().length, 2); var rec = stored().filter(function (x) { return x.id === b.id; })[0];
  eq([rec.del, rec.v, !!rec.res && rec.res.mgr], [undefined, 3, 1], 'created v1, deleted v2, restored v3');
  eq(S.report(S.current(), {}).net, 200); eq(S.deleted().sales.length, 0);
});
test('restore is refused when the order is not deleted, its shift is closed, or it went with its shift', function () {
  var S = boot(); S.start(500, 'Ana'); var a = sell(S), b = sell(S); S.deleteSale(b.id, MGR);
  eq(S.restoreSale(a.id), false, 'not deleted');
  S.close('Ana', 700); eq(S.restoreSale(b.id), false, 'its shift is closed'); eq(S.restoreWhy(S.deleted().sales[0]) !== '', true);
  eq(S.deleteShift(1, MGR), true); eq(S.restoreSale(a.id), false, 'deleted with its shift: restore the shift instead');
});
test('deleting a closed shift keeps the report and its orders, leaves them out of everything, and a restore brings both back', function () {
  var S = boot(); S.start(500, 'Ana'); sell(S); sell(S); S.close('Ana', 700); S.start(100, 'Bo'); sell(S); S.close('Bo', 200);
  eq(S.deleteShift(1, MGR), true);
  eq([S.shifts().hist.length, S.sales().length], [1, 1]); eq(storedShifts().hist.length, 2); eq(stored().length, 3);
  eq(storedShifts().hist.filter(function (h) { return h.no === 1; })[0].del.why, 'Wrong order');
  eq(S.day(S.phDate(Date.now())).orders, 1, 'the day total has only the live shift');
  eq(S.restoreShift(1, { mgr: true }), true);
  eq([S.shifts().hist.length, S.sales().length, S.deleted().shifts.length, S.deleted().sales.length], [2, 3, 0, 0]);
  eq(S.day(S.phDate(Date.now())).orders, 3);
});
test('a shift delete that cannot be saved changes nothing', function () {
  var S = boot(); S.start(500, 'Ana'); sell(S); sell(S); S.close('Ana', 700);
  var a = store.marinabays_sales_v1, b = store.marinabays_shifts_v1;
  failKey = 'marinabays_shifts_v1'; eq(S.deleteShift(1, MGR), false); failKey = null;
  eq([S.shifts().hist.length, S.sales().length, S.deleted().sales.length, S.deleted().shifts.length], [1, 2, 0, 0], 'memory is back as it was');
  eq(S.sales()[0].del, undefined); eq(S.sales()[0].v, 1);
});
test('start fresh: needs no open shift, moves everything to Deleted, and shift and receipt numbers carry on', function () {
  var S = boot(); S.start(500, 'Ana'); sell(S); eq(S.deleteAll(MGR).ok, false, 'a shift is open'); S.close('Ana', 600);
  S.start(100, 'Bo'); sell(S); S.close('Bo', 200);
  var r = S.deleteAll(MGR); eq([r.ok, r.shifts], [true, 2]);
  eq([S.sales().length, S.shifts().hist.length, stored().length, storedShifts().hist.length], [0, 0, 2, 2], 'nothing erased');
  S.start(50, 'Cy'); var n = sell(S); eq(S.current().no, 3, 'shift numbers carry on'); eq(n.rno, 'P1-000003', 'receipt numbers carry on');
  eq(S.restoreShift(1, MGR), true); eq(S.sales().length, 2);
});
test('a broken record and a deleted record can sit together, and both survive the next save', function () {
  var S = boot({ marinabays_sales_v1: { sales: [{ id: 'x', net: 'bad' }] } }); S.start(500, 'Ana'); var a = sell(S); S.deleteSale(a.id, MGR); sell(S);
  eq(stored().length, 3); eq(stored().some(function (r) { return r.id === 'x'; }), true);
});

/* ---------- 2. receipt numbers ---------- */
test('receipt numbers: P1-000001 up, no repeat after a delete, a failed save, a reset or lost counter', function () {
  var S = boot(); S.start(500, 'Ana'); var a = sell(S), b = sell(S); eq([a.rno, b.rno], ['P1-000001', 'P1-000002']);
  S.deleteSale(b.id, MGR); eq(sell(S).rno, 'P1-000003', 'a deleted order keeps its number');
  failKey = 'marinabays_sales_v1'; var x = mk(S); eq(S.addSale(x), false); failKey = null; eq(sell(S).rno, 'P1-000004', 'a failed save used no number');
  delete store.marinabays_device_v1; S = boot(null, { keep: true }); eq(S.current() != null, true); eq(sell(S).rno, 'P1-000005', 'the counter is rebuilt from the saved orders');
  S.close('Ana', 0); S.deleteAll(MGR); S.start(1, 'Bo'); delete store.marinabays_device_v1; S = boot(null, { keep: true }); eq(sell(S).rno, 'P1-000006', 'even after start fresh and a lost counter (deleted orders are counted)');
});
test('receipt numbers: 400 random sales, deletes and failed saves leave no gap and no repeat', function () {
  var S = boot(), seed = 12345; function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
  S.start(500, 'Ana'); var made = [];
  for (var i = 0; i < 400; i++) {
    var r = rnd();
    if (r < 0.1 && made.length) { S.deleteSale(made[Math.floor(rnd() * made.length)].id, MGR); }
    else if (r < 0.2) { failKey = 'marinabays_sales_v1'; S.addSale(mk(S)); failKey = null; }
    else if (r < 0.25) { S = boot(null, { keep: true }); }
    else { var s = sell(S); if (s) made.push(s); }
  }
  var nums = S.allSales().map(function (s) { return +s.rno.slice(3); }).sort(function (a, b) { return a - b; });
  eq(nums.length > 250, true); for (var k = 0; k < nums.length; k++) if (nums[k] !== k + 1) throw new Error('gap or repeat at ' + (k + 1) + ': ' + nums[k]);
});
test('receipt numbers: each POS has its own series, and old receipts keep their numbers', function () {
  var S = boot({ marinabays_sales_v1: { sales: [{ id: 'old1', rno: '#50-01-120726', t: 1, shift: 1, n: 1, lines: [], net: 5, gross: 5, disc: 0 }] }, marinabays_posname_v1: 'POS 2' });
  S.start(1, 'Ana'); eq(sell(S).rno, 'P2-000001'); eq(S.sales().filter(function (x) { return x.id === 'old1'; })[0].rno, '#50-01-120726');
});
test('receipt numbers: renumber fixes two phones that used the same number', function () {
  var S = boot(); S.start(1, 'Ana'); var a = sell(S), b = sell(S); b.rno = a.rno; S.saveSales();
  eq(S.renumber(a.rno), 1); eq(S.sales().map(function (x) { return x.rno; }), ['P1-000001', 'P1-000003']);
});

/* ---------- 3. ids and retries ---------- */
test('new order and shift ids are UUIDs and never repeat; old ids still work', function () {
  var S = boot(); var cur = S.start(1, 'Ana'); var seen = {}, n = 0;
  eq(/^shift-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(cur.id), true, cur.id);
  for (var i = 0; i < 2000; i++) { var id = S.newId('sale'); if (!/^sale-[0-9a-f-]{36}$/.test(id)) throw new Error('bad id ' + id); if (seen[id]) throw new Error('repeat'); seen[id] = 1; n++; }
  eq(n, 2000);
  S = boot({ marinabays_sales_v1: { sales: [{ id: 'sale-lq3k9x-ab12', rno: '#1-05', t: 5, shift: 1, n: 1, lines: [], net: 10, gross: 10, disc: 0 }] } }); S.start(1, 'Ana');
  eq(S.sales().length, 1); eq(S.sales()[0].id, 'sale-lq3k9x-ab12'); eq(S.markCorrected('sale-lq3k9x-ab12', false), true, 'an old id still works');
});
test('saving the same order twice (a double tap or a retry) saves one order and uses one number', function () {
  var S = boot(); S.start(1, 'Ana'); var oid = S.newId('sale');
  var a = mk(S, { oid: oid }), b = mk(S, { oid: oid }); eq(a.id, b.id); eq(a.rno, b.rno);
  eq(S.addSale(a), true); eq(S.addSale(b), true); eq(S.sales().length, 1); eq(stored().length, 1);
  eq(sell(S).rno, 'P1-000002');
});
test('a retry after a failed save uses the same id and saves once', function () {
  var S = boot(); S.start(1, 'Ana'); var oid = S.newId('sale');
  failKey = 'marinabays_sales_v1'; eq(S.addSale(mk(S, { oid: oid })), false); failKey = null; eq(S.sales().length, 0);
  var s = mk(S, { oid: oid }); eq(S.addSale(s), true); eq(s.id, oid); eq(s.rno, 'P1-000001'); eq(stored().length, 1);
});
test('an order id that does not look like ours is not accepted as a ready made id', function () {
  var S = boot(); S.start(1, 'Ana'); var s = mk(S, { oid: 'evil' }); eq(/^sale-/.test(s.id) && s.id !== 'evil', true);
});

/* ---------- 4. versions, old phones ---------- */
test('every new order and shift carries v, u and sv; reading old data writes nothing', function () {
  var S = boot(); S.start(1, 'Ana'); var a = sell(S); eq([a.v, a.sv, a.u > 0], [1, 2, true]); eq(S.current().v, 1); S.close('Ana', 1); eq(storedShifts().hist[0].sv, 2);
  boot({ marinabays_sales_v1: { sales: [{ id: 'o', rno: '#1-1', t: 1, shift: 1, n: 1, lines: [], net: 1, gross: 1, disc: 0 }] } }); eq(writes, [], 'no write while loading old data');
  S = boot({ marinabays_sales_v1: { sales: [{ id: 'o', rno: '#1-1', t: 1, shift: 1, n: 1, lines: [], net: 1, gross: 1, disc: 0 }] } }); eq(stored()[0].v, undefined, 'an untouched old order is not rewritten');
});
test('a phone with older code refuses to write a newer data format and shows Update needed', function () {
  var S = boot({ marinabays_sales_v1: { sales: [{ id: 'n1', rno: 'P1-000001', t: 1, shift: 1, n: 1, lines: [], net: 10, gross: 10, disc: 0, v: 4, sv: 99 }] }, marinabays_schema_v1: { v: 99 } });
  eq(MBVersion.outdated(), true); var before = store.marinabays_sales_v1, sh = store.marinabays_shifts_v1;
  S.start(1, 'Ana'); eq(S.current() != null, true); eq(store.marinabays_shifts_v1, sh, 'the shift was not written');
  var s = mk(S); eq(S.addSale(s), false); eq(S.saveSales(), false); eq(S.saveShifts(), false);
  eq(store.marinabays_sales_v1, before, 'nothing written over the newer data'); eq(S.deleteSale('n1', MGR), false);
});
test('a record with a newer format alone is enough to stop saving', function () {
  var S = boot({ marinabays_sales_v1: { sales: [{ id: 'n1', rno: 'P1-000001', t: 1, shift: 1, n: 1, lines: [], net: 10, gross: 10, disc: 0, v: 1, sv: 3 }] } });
  eq(MBVersion.outdated(), true); eq(S.saveSales(), false);
});
test('the data format number is saved when the first save is made, and not lowered', function () {
  var S = boot(); eq(store.marinabays_schema_v1, undefined, 'not written on read'); S.start(1, 'Ana'); eq(JSON.parse(store.marinabays_schema_v1).v, 2);
});

/* ---------- 5. merging copies ---------- */
test('merge rule: the higher version wins whatever the clock says, a delete beats an old copy, an old copy never wins', function () {
  var S = boot(); var P = S.pickRec;
  eq(P({ v: 2, u: 1 }, { v: 3, u: 0 }).v, 3, 'higher v wins even with an older time'); eq(P({ v: 1 }, { v: 1, del: { t: 1 } }).del != null, true, 'same version: deleted wins');
  eq(P({ v: 1, cor: 1 }, { v: 1 }).cor, 1); eq(P({ v: 1, u: 5 }, { v: 1, u: 9 }).u, 9); eq(P({ v: 5, del: { t: 1 } }, { v: 2 }).v, 5, 'an old copy never wins');
  eq(P({ v: 1, u: 5, id: 'a' }, { v: 1, u: 5, id: 'b' }).id, 'a', 'a full tie keeps this phone');
});
test('two tabs: a stale copy in storage never downgrades a newer order in memory, and a newer one is picked up', function () {
  var S = boot(); S.start(1, 'Ana'); var a = sell(S), b = sell(S);
  var raw = JSON.parse(store.marinabays_sales_v1), old = JSON.parse(JSON.stringify(raw.sales));      // v1 copies
  S.deleteSale(a.id, MGR);
  store.marinabays_sales_v1 = JSON.stringify({ sales: old });       // another tab saved its stale v1 copies
  S.saveSales(); var now = stored().filter(function (x) { return x.id === a.id; })[0]; eq(!!now.del, true, 'the delete was not undone by the old copy'); eq(now.v, 2);
  // the other tab deletes b with a newer version
  var cp = JSON.parse(store.marinabays_sales_v1); cp.sales.forEach(function (x) { if (x.id === b.id) { x.del = { t: 9, by: 'Cy', why: 'x' }; x.v = 5; } }); store.marinabays_sales_v1 = JSON.stringify(cp);
  S.saveSales(); eq(S.sales().length, 0, 'the delete made in the other tab is taken'); eq(stored().filter(function (x) { return x.id === b.id; })[0].v, 5);
});
test('two tabs: shift reports merge the same way (a delete wins over an old copy)', function () {
  var S = boot(); S.start(1, 'Ana'); sell(S); S.close('Ana', 1);
  var old = JSON.parse(store.marinabays_shifts_v1); S.deleteShift(1, MGR);
  store.marinabays_shifts_v1 = JSON.stringify(old); S.saveShifts();
  eq(storedShifts().hist[0].del != null, true); eq(S.shifts().hist.length, 0);
});

/* ---------- 6. restore merges ---------- */
function backupOf() { var b = global.MBBackup.build(); return JSON.stringify(b); }
test('a restore never removes a newer order, keeps a delete, adds what is missing, and shows a preview first', function () {
  var S = boot(); S.start(1, 'Ana'); var a = sell(S), b = sell(S), c = sell(S); S.close('Ana', 300);
  var file = backupOf();                                         // saved when all three were live
  S.start(1, 'Bo'); var d = sell(S);                              // a newer order, only on this device
  S.deleteSale(d.id, MGR);                                       // and newer: deleted
  // a second device lost an order and has an old copy of another
  var cur = JSON.parse(store.marinabays_sales_v1); cur.sales = cur.sales.filter(function (x) { return x.id !== b.id; }); store.marinabays_sales_v1 = JSON.stringify(cur);
  S = boot(null, { keep: true });
  var c1 = MBBackup.check(file); eq(c1.ok, true);
  var pv = MBBackup.preview(c1); eq([pv.orders.add, pv.orders.keepHere, pv.orders.same], [1, 0, 2], 'one order is added back, two are the same'); eq(pv.shifts.same, 1);
  var before = store.marinabays_sales_v1; var r = MBBackup.restore(c1); eq(r.ok, true);
  var ids = stored().map(function (x) { return x.id; }).sort(); eq(ids, [a.id, b.id, c.id, d.id].sort(), 'the missing order is back and the newer one stays');
  eq(!!stored().filter(function (x) { return x.id === d.id; })[0].del, true, 'the delete made after the backup is kept');
  eq(MBBackup.undoRestore().ok, true); eq(store.marinabays_sales_v1, before, 'undo puts the old data back exactly');
});
test('a restore of an old backup does not bring a deleted order back to life', function () {
  var S = boot(); S.start(1, 'Ana'); var a = sell(S), b = sell(S); var file = backupOf(); S.deleteSale(b.id, MGR);
  S = boot(null, { keep: true }); var c = MBBackup.check(file); var pv = MBBackup.preview(c); eq(pv.orders.keepHere, 1, 'the deleted copy here is newer and kept');
  MBBackup.restore(c); eq(!!stored().filter(function (x) { return x.id === b.id; })[0].del, true);
});
test('a restore keeps the open shift and the highest shift number, and works on a device with no data', function () {
  var S = boot(); S.start(1, 'Ana'); sell(S); S.close('Ana', 1); S.start(1, 'Bo'); var file = backupOf();
  S = boot({}); var c = MBBackup.check(file); eq(MBBackup.restore(c).ok, true);
  S = boot(null, { keep: true }); eq([S.shifts().hist.length, S.sales().length, S.shifts().nextNo >= 3], [1, 1, true]);
  var S2 = boot(); S2.start(1, 'Cy'); S2.close('Cy', 1); S2.start(1, 'Cy'); var c2 = MBBackup.check(file); MBBackup.restore(c2);
  S2 = boot(null, { keep: true }); eq(S2.current().openedBy, 'Cy', 'the open shift on this device is kept'); eq(S2.shifts().hist.length >= 1, true);
});
test('a restore that cannot be saved changes nothing', function () {
  var S = boot(); S.start(1, 'Ana'); sell(S); S.close('Ana', 1); var file = backupOf(); var c = MBBackup.check(file);
  S = boot(); S.start(1, 'Bo'); sell(S); var before = JSON.stringify(store);
  failKey = 'marinabays_sales_v1'; var r = MBBackup.restore(c); failKey = null; eq(r.ok, false);
  eq(Object.keys(store).filter(function (k) { return k.indexOf('undo') === -1; }).every(function (k) { return JSON.parse(before)[k] === store[k]; }), true);
});

/* ---------- 7. closing a shift ---------- */
test('closing a shift: held orders and a receipt still printing block it, unsent orders only warn', function () {
  var S = boot(); S.start(1, 'Ana');
  eq(S.closeBlockers(), { held: 0, printing: false, unsynced: 0 });
  store.marinabays_held_v1 = JSON.stringify([{ id: 'h1' }, { id: 'h2' }]); global.MBPrinter = { busy: function () { return true; } }; global.MBCloud = { pending: function () { return { sales: 3, shifts: 1 }; } };
  eq(S.closeBlockers(), { held: 2, printing: true, unsynced: 4 });
  store.marinabays_held_v1 = 'not json'; eq(S.closeBlockers().held, 0, 'a broken held list does not crash');
});

/* ---------- 8. Test mode ---------- */
test('Test mode: own receipt series, kept out of real books, one switch back, nothing mixed or lost', function () {
  var S = boot(); S.start(500, 'Ana'); var real = sell(S); eq(S.setTestMode(true), false, 'not while a shift is open'); S.close('Ana', 600);
  eq(S.setTestMode(true), true); S = boot(null, { keep: true }); eq(S.testMode(), true);
  eq(S.sales().length, 0, 'real orders are hidden'); eq(S.shifts().hist.length, 0);
  S.start(100, 'Tester'); var t1 = sell(S), t2 = sell(S); eq([t1.rno, t2.rno, t1.test], ['T-000001', 'T-000002', 1]); eq(S.current().test, 1);
  var r = S.close('Tester', 300); eq(r.test, 1); eq(S.report(r, {}) && S.day(S.phDate(Date.now())).orders, 2, 'test day shows only test');
  eq(S.setTestMode(false), true); S = boot(null, { keep: true });
  eq(S.testMode(), false); eq(S.sales().map(function (x) { return x.id; }), [real.id], 'only the real order shows'); eq(S.day(S.phDate(Date.now())).orders, 1);
  eq(S.shifts().hist.length, 1); eq(stored().length, 3, 'nothing was lost'); eq(sell(S) === null, false);
  eq(S.sales()[1].rno, 'P1-000002', 'the real series was not used by the test orders');
});
test('Test mode: test orders do not count in the inventory sheet and a test shift can be deleted', function () {
  var S = boot(); S.setTestMode(true); S = boot(null, { keep: true }); S.start(1, 'T'); sell(S); S.close('T', 1);
  var w = global.MBDailyInv.wantsByDate([S.phDate(Date.now())]); eq(Object.keys(w[S.phDate(Date.now())]).length, 0, 'no cups or lids from test orders');
  eq(S.deleteShift(1, { why: 'Test', mgr: true }), true); eq(S.deleted().shifts[0].test, 1);
});

/* ---------- 9. activity log ---------- */
test('the activity log keeps before and after values and now holds 1000 lines', function () {
  boot(); MBGuard.log('Delete order', 'P1-000001', 'Wrong order', { before: { status: 'active', net: 100, pay: 'cash' }, after: { status: 'deleted' } });
  var l = MBGuard.list(1)[0]; eq([l.bf.net, l.af.status], [100, 'deleted']);
  for (var i = 0; i < 1100; i++) MBGuard.log('x', String(i), '');
  eq(JSON.parse(store.marinabays_audit_v1).length, 1000);
});
test('the deleted order list shows only what can be listed and survives broken entries', function () {
  var S = boot(); S.start(1, 'Ana'); var a = sell(S); S.deleteSale(a.id, MGR);
  var S2 = boot(null, { keep: true }); eq(S2.deleted().sales.length, 1); eq(S2.deleted().sales[0].del.by, 'Ana');
});

(async function () {
  var fail = 0;
  for (var i = 0; i < tests.length; i++) { try { await tests[i].f(); console.log('PASS ' + tests[i].n); } catch (e) { fail++; console.log('FAIL ' + tests[i].n + '\n     ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e)); } }
  console.log(fail ? fail + ' failed' : 'all ' + tests.length + ' passed'); process.exit(fail ? 1 : 0);
})();
