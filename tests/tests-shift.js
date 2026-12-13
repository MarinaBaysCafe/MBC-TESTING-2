/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Receipt numbers, order numbers and shift ids. Runs the real shift-lib.js with a fake storage. Run with:  node tests-shift.js */
var fs = require('fs'), path = require('path');
var store = {}, failKey = null;
global.localStorage = { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { if (k === failKey) throw new Error('QuotaExceededError'); store[k] = String(v); }, removeItem: function (k) { delete store[k]; } };
global.sessionStorage = global.localStorage; global.window = global; global.navigator = {}; global.addEventListener = function () {};
global.document = { addEventListener: function () {}, getElementById: function () { return null; }, createElement: function () { return { style: {} }; }, body: {}, readyState: 'complete' };
function boot(pre) {
  store = {}; failKey = null; delete global.MBCloud;
  Object.keys(pre || {}).forEach(function (k) { store[k] = JSON.stringify(pre[k]); });
  ['menu-default.js', 'inventory-default.js', 'app-data.js', 'daily-inv.js', 'shift-lib.js'].forEach(function (f) { (0, eval)(fs.readFileSync(path.join(__dirname, '..', 'shared', 'js', f), 'utf8')); });
  return global.MBShift;
}
var line = { name: 'Latte', opt: '16 oz Iced', price: 100, qty: 1, addons: [] };
function sell(S) { var s = S.makeSale([line], { disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 100 }], type: 'dine' }); return S.addSale(s) ? s : null; }
function eq(a, b) { var x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error('expected ' + y + ' but got ' + x); }
var tests = [];
function test(n, f) { tests.push({ n: n, f: f }); }

/* Receipt numbers (Phase 1): <POS code>-<6 digits>, one series per POS, for example P1-000123. It never starts again. */
function qOf(s) { var m = /^P1-(\d{6})$/.exec(s.rno); return m ? +m[1] : null; }
test('receipt numbers go up by one', function () {
  var S = boot(); S.start(500, 'Ana');
  eq([qOf(sell(S)), qOf(sell(S)), qOf(sell(S))], [1, 2, 3]);
});
test('receipt numbers look like P1-000001 and never repeat', function () {
  var S = boot(); S.start(500, 'Ana'); var a = sell(S), b = sell(S);
  eq([a.rno, b.rno], ['P1-000001', 'P1-000002']); eq(S.isSeriesNo(a.rno), true); eq(S.isSeriesNo('#1-057'), false);
});
test('the old date form can still be made and recognised (old receipts print as they are): #50-01-120726 for shift 50, queue 1, 7 Dec 2026', function () {
  var S = boot();
  eq(S.receiptNo(50, 1, Date.UTC(2026, 11, 7, 4)), '#50-01-120726');
  eq(S.receiptNo(50, 12, Date.UTC(2026, 11, 7, 4)), '#50-12-120726');
  eq(S.receiptNo(50, 100, Date.UTC(2026, 11, 7, 4)), '#50-100-120726');
  eq(S.receiptNo(3, 2, Date.UTC(2026, 11, 6, 17)), '#3-02-120726', 'after 16:00 UTC it is already the next day in Manila (7 Dec)');
  eq([S.isNewNo('#50-01-120726'), S.isNewNo('#1-057'), S.isNewNo('#1-2')], [true, false, false]);
});
test('a deleted order never gives its receipt number to the next order', function () {
  var S = boot(); S.start(500, 'Ana'); sell(S); sell(S); var last = sell(S);
  S.deleteSale(last.id); eq(qOf(sell(S)), 4);
});
test('numbers continue after all sales are wiped (reset) or restored', function () {
  var S = boot(); S.start(500, 'Ana'); sell(S); sell(S);
  var dev = store.marinabays_device_v1, shifts = store.marinabays_shifts_v1;
  store = { marinabays_device_v1: dev, marinabays_shifts_v1: shifts };
  S = boot2(S, store); eq(qOf(sell(S)), 3);
});
function boot2(S, keep) { var pre = {}; Object.keys(keep).forEach(function (k) { pre[k] = JSON.parse(keep[k]); }); return boot(pre); }
test('numbers continue after orders saved by the old numbering', function () {
  var S = boot({ marinabays_sales_v1: { sales: [{ id: 'a', rno: '#1-57', t: 1, shift: 1, n: 5, lines: [], net: 1, gross: 1, disc: 0 }] } });
  S.start(500, 'Ana'); var s1 = sell(S); eq(s1.rno, 'P1-000001', 'the new series starts at 1; the old receipt keeps its old number'); eq(s1.n, 6, 'the order count in the shift carries on from the saved orders (the last was 5)');
});
test('a sale that could not be saved does not use up its number', function () {
  var S = boot(); S.start(500, 'Ana'); sell(S);
  failKey = 'marinabays_sales_v1';
  var s = S.makeSale([line], { disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 100 }], type: 'dine' });
  eq(S.addSale(s), false); failKey = null; eq(qOf(sell(S)), 2);
});
test('order numbers inside a shift are not reused after a delete in the middle', function () {
  var S = boot(); S.start(500, 'Ana'); var a = sell(S), b = sell(S), c = sell(S);
  eq([a.n, b.n, c.n], [1, 2, 3]); S.deleteSale(b.id); eq(sell(S).n, 4);
});
test('every new order remembers which shift it belongs to', function () {
  var S = boot(); var cur = S.start(500, 'Ana'); if (!cur.id) throw new Error('shift has no id'); eq(sell(S).sid, cur.id);
});
test('two orders with the same receipt number: the earlier keeps it, the later gets a new one', function () {
  var S = boot({ marinabays_sales_v1: { sales: [
    { id: 'a', rno: '#1-5', t: 10, shift: 1, n: 1, lines: [], net: 1, gross: 1, disc: 0 }, { id: 'b', rno: '#1-5', t: 20, shift: 1, n: 2, lines: [], net: 1, gross: 1, disc: 0 }, { id: 'c', rno: '#1-6', t: 30, shift: 1, n: 3, lines: [], net: 1, gross: 1, disc: 0 }] } });
  eq(S.renumber('#1-5'), 1);
  var m = {}; S.sales().forEach(function (s) { m[s.id] = s.rno; }); eq(m, { a: '#1-5', b: '#1-7', c: '#1-6' });
  eq(S.renumber('#1-5'), 0);
});
test('sync warning: none without cloud, shows the count when changes are waiting or the phone is offline', function () {
  var S = boot(); eq(S.syncWarning('start'), '');
  global.MBCloud = { configured: true, status: function () { return { user: 'a@x.com', state: 'synced' }; }, pending: function () { return { sales: 2, shifts: 0 }; } };
  if (!/2 changes/.test(S.syncWarning('start'))) throw new Error('no count: ' + S.syncWarning('start'));
  if (!/End the shift/.test(S.syncWarning('close'))) throw new Error('close text');
  global.MBCloud.pending = function () { return {}; }; eq(S.syncWarning('start'), '');
  global.MBCloud.status = function () { return { user: 'a@x.com', state: 'offline' }; };
  if (!/offline/.test(S.syncWarning('start'))) throw new Error('offline text');
  global.MBCloud.status = function () { return { user: null, state: 'signedout' }; }; eq(S.syncWarning('start'), '');
});

function rec() { var out = []; var p = new Proxy({}, { get: function (t, k) { return function () { out.push(k + ':' + [].slice.call(arguments).join('|')); }; } }); p.out = out; return { p: p, out: out }; }
var Mn = require('../shared/js/money.js'); global.MBMoney = Mn;
test('a discount chosen on one item is saved on that line and on the receipt', function () {
  var S = boot(); S.start(500, 'Ana');
  var cart = [{ name: 'Latte', opt: '16 oz Iced', price: 120, qty: 1, addons: [], ld: { kind: 'pct', value: 20, id: 'senior', name: 'Senior Citizen' } }, { name: 'Cake', opt: '', price: 80, qty: 1, addons: [] }];
  var od = Mn.orderDiscount({ lines: cart.map(function (l) { return { totalC: Mn.toC(l.price * l.qty), ld: l.ld || null }; }), presets: [], manual: null, rules: {} });
  var s = S.makeSale(cart, { disc: Mn.fromC(od.totalC), discs: od.recs.map(function (r) { return { id: r.id, name: r.name, pct: r.pct, amt: Mn.fromC(r.amtC) }; }), lineDisc: od.lineC.map(Mn.fromC), splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 176 }], type: 'dine' });
  eq([s.gross, s.disc, s.net], [200, 24, 176]);
  eq([s.lines[0].disc, s.lines[0].dk, s.lines[0].dv, s.lines[0].dn, s.lines[0].di], [24, 'pct', 20, 'Senior Citizen', 'senior']);
  eq(s.lines[1].disc, undefined);
  var r = rec(); S.saleReceipt(r.p, s);
  var row = r.out.filter(function (x) { return /Senior Citizen 20%\|-24\.00/.test(x); }); eq(row.length, 1);
});
test('an order with no line discount prints the same as before', function () {
  var S = boot(); S.start(500, 'Ana'); var s = sell(S), r = rec(); S.saleReceipt(r.p, s);
  eq(r.out.filter(function (x) { return /Discount/.test(x); }), []);
  eq(s.lines[0].disc, undefined);
});

/* cups and lids: after a shift is closed they go to OUT on the Bar sheet of the daily inventory (daily-inv.js) */
var KEY = 'marinabays_dailyinv_v1';
function barRows(d) { var db = JSON.parse(store[KEY] || 'null'); var day = db && db.days[d || global.MBDailyInv.today()]; return (day && day.bar && day.bar.rows) || {}; }
function outOf(name) { var r = barRows()[name]; return r ? [r.u, r.a] : null; }
test('nothing goes to the inventory while the shift is open', function () {
  var S = boot(); S.start(500, 'Ana'); sell(S); sell(S);
  eq(store[KEY], undefined);
});
test('closing the shift puts the cups and lids into OUT on the Bar sheet', function () {
  var S = boot(); S.start(500, 'Ana'); sell(S); sell(S); S.close('Ana', 700);
  eq([outOf('16oz dabba'), outOf('Flat lids')], [['2', '2'], ['2', '2']]);
  eq(outOf('Dome lids'), null);
});
test('a second shift the same day adds to the same total (worked out from the sales, not added up)', function () {
  var S = boot(); S.start(500, 'Ana'); sell(S); S.close('Ana', 600);
  S.start(500, 'Ben'); sell(S); sell(S); sell(S); eq(outOf('16oz dabba'), ['1', '1']); S.close('Ben', 800);
  eq(outOf('16oz dabba'), ['4', '4']);
  S.settleShift(2); eq(outOf('16oz dabba'), ['4', '4']);   // calling again changes nothing
});
test('a correction keeps the cups used; a correction with "return" takes them off again', function () {
  var S = boot(); S.start(500, 'Ana'); var a = sell(S), b = sell(S); S.close('Ana', 700);
  eq(outOf('16oz dabba'), ['2', '2']);
  eq(S.markCorrected(a.id), true); eq(outOf('16oz dabba'), ['2', '2']);
  eq(S.markCorrected(b.id, true), true); eq([outOf('16oz dabba'), outOf('Flat lids')], [['1', '1'], ['1', '1']]);
});
test('a number typed over OUT stays, and the sales number is kept beside it', function () {
  var S = boot(); S.start(500, 'Ana'); sell(S); sell(S); sell(S); S.close('Ana', 700);
  var db = JSON.parse(store[KEY]); db.days[global.MBDailyInv.today()].bar.rows['16oz dabba'].u = '5'; store[KEY] = JSON.stringify(db);   // counted 5 by hand
  S.start(500, 'Ben'); sell(S); S.close('Ben', 700);
  eq(outOf('16oz dabba'), ['5', '4']);                     // still 5, sales now say 4
  eq(outOf('Flat lids'), ['4', '4']);                      // untouched OUT keeps following the sales
});
test('OUT typed before the shift closed is not added to', function () {
  var S = boot({ marinabays_dailyinv_v1: { v: 2, sheets: {}, days: {} } }); var d = global.MBDailyInv.today(); var db = JSON.parse(store[KEY]);
  db.days[d] = { bar: { staff: '', rows: { '16oz dabba': { o: '', i: '', u: '3', b: '' } } } }; store[KEY] = JSON.stringify(db);
  S.start(500, 'Ana'); sell(S); sell(S); S.close('Ana', 700);
  eq(outOf('16oz dabba'), ['3', '2']);
});
test('OI, IN and the opening count of a row are never touched', function () {
  var S = boot(); var d = global.MBDailyInv.today(), db = { v: 2, sheets: {}, days: {} };
  db.days[d] = { bar: { staff: 'Mia', rows: { 'Flat lids': { o: '10', i: '5', u: '', b: '' } } } }; store[KEY] = JSON.stringify(db);
  S.start(500, 'Ana'); sell(S); S.close('Ana', 600);
  var r = barRows()['Flat lids']; eq([r.o, r.i, r.u, r.a], ['10', '5', '1', '1']); eq(JSON.parse(store[KEY]).days[d].bar.staff, 'Mia');
});
test('deleting the shift takes its cups and lids off again', function () {
  var S = boot(); S.start(500, 'Ana'); sell(S); sell(S); S.close('Ana', 700); eq(outOf('16oz dabba'), ['2', '2']);
  eq(S.deleteShift(1), true); eq(outOf('16oz dabba'), ['', undefined]);
});
test('an item that is not on the Bar list is skipped', function () {
  var S = boot({ marinabays_dailyinv_v1: { v: 2, sheets: { bar: '# Cups\n16oz Dabba' }, days: {} } }); S.start(500, 'Ana'); sell(S); S.close('Ana', 600);
  eq(Object.keys(barRows()), ['16oz Dabba']);              // the list's own spelling is used, Flat lids is not on it
});
test('sales of another day go to that day', function () {
  var S = boot(); S.start(500, 'Ana'); var s = sell(S); s.t = Date.now() - 3 * 86400000; S.saveSales(); S.close('Ana', 600);
  var d3 = global.MBDailyInv.addDays(global.MBDailyInv.today(), -3);
  eq(barRows(d3)['16oz dabba'] && barRows(d3)['16oz dabba'].u, '1'); eq(outOf('16oz dabba'), null);
});
test('the standalone app data is copied in once when the new key is empty', function () {
  boot({ cafe_inventory_v1: { v: 2, sheets: { bar: '# A\nBeans' }, days: { '2026-11-01': { bar: { staff: 'Z', rows: {} } } } } });
  eq(global.MBDailyInv.adoptLegacy(), true); eq(JSON.parse(store[KEY]).days['2026-11-01'].bar.staff, 'Z');
  eq(global.MBDailyInv.adoptLegacy(), false);
});

test('r2 rounds half centavos up, not down (1.005, 0.285, 1.255)', function () {
  var S = boot(); eq([S.r2(1.005), S.r2(0.285), S.r2(1.255), S.r2(2.675), S.r2(0.1 + 0.2)], [1.01, 0.29, 1.26, 2.68, 0.3]);
  eq([S.r2(-1.005), S.r2(0), S.r2('x'), S.r2(1e-7)], [-1.01, 0, 0, 0]);
});
test('many lines with odd prices add up exactly', function () {
  var S = boot(); S.start(0, 'Ana');
  var lines = [];
  for (var i = 0; i < 300; i++) lines.push({ name: 'x', opt: '', price: 0.1, qty: 3, addons: [{ n: 'a', p: 0.2 }] });
  var s = S.makeSale(lines, { disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 1000 }], type: 'dine' });
  eq(s.gross, 270); eq(s.net, 270);
});

var fail = 0;
tests.forEach(function (t) { try { t.f(); console.log('PASS ' + t.n); } catch (e) { fail++; console.log('FAIL ' + t.n + '\n     ' + e.message); } });
console.log(fail ? fail + ' failed' : 'all ' + tests.length + ' passed'); process.exit(fail ? 1 : 0);
