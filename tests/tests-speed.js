/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Speed of the saved orders with 6,000 and 20,000 orders: loading, saving one more sale, one shift's orders, and how big the saved text is
   (a phone browser allows about 5 MB for localStorage). Real shift-lib.js and problems.js on a fake storage, so the numbers are the code's own, without screen drawing.
   The numbers are printed so they can be compared before and after later phases. The limits are loose on purpose. Run with:  node tests/tests-speed.js */
var fs = require('fs'), path = require('path');
var store = {};
global.localStorage = { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { store[k] = String(v); }, removeItem: function (k) { delete store[k]; }, key: function (i) { return Object.keys(store)[i]; }, get length() { return Object.keys(store).length; } };
global.sessionStorage = global.localStorage; global.window = global; global.navigator = {}; global.addEventListener = function () {};
global.document = { addEventListener: function () {}, getElementById: function () { return null; }, createElement: function () { return { style: {} }; }, body: {}, readyState: 'complete' };
function src(f) { return fs.readFileSync(path.join(__dirname, '..', 'shared', 'js', f), 'utf8'); }
var pass = 0, fail = 0; function ok(c, m) { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m); } }
function ms(f) { var t = process.hrtime.bigint(); var r = f(); return { ms: Number(process.hrtime.bigint() - t) / 1e6, r: r }; }
function makeOrders(N) {
  var now = Date.now(), day = 86400000, a = [];
  for (var i = 0; i < N; i++) a.push({ id: 'sale-' + i, type: 'dine', emp: 'Ana', pos: 'POS 1', rno: '#' + (1 + Math.floor(i / 240)) + '-' + ((i % 240) + 1), t: now - (N - i) * (30 * day / N), shift: 1 + Math.floor(i / 240), n: (i % 240) + 1, q: (i % 240) + 1,
    lines: [{ name: 'Latte', opt: '16 oz iced', price: 120.55, addons: [{ n: 'Pearls', p: 20 }], note: '', qty: 3, cup: '16oz', lid: 'Flat lids', cat: 'coffee', itemId: 'flagship' }],
    gross: 421.65, disc: 0, net: 421.65, pay: 'cash', ca: 421.65, pays: [], discs: [], tend: 500, change: 78.35, cor: 0 });
  return a;
}
[6000, 20000].forEach(function (N) {
  store = {}; var orders = makeOrders(N), raw = JSON.stringify({ sales: orders });
  store.marinabays_sales_v1 = raw; store.marinabays_shifts_v1 = JSON.stringify({ nextNo: 3, cur: { no: 2, openedAt: Date.now(), start: 500, openedBy: 'Ana', pos: 'POS 1', id: 'sh2' }, hist: [] });
  delete global.MBShift; delete global.MBProblems;
  ['menu-default.js', 'inventory-default.js', 'app-data.js', 'daily-inv.js'].concat(process.env.NOPROB ? [] : ['problems.js']).forEach(function (f) { (0, eval)(src(f)); });
  var load = ms(function () { (0, eval)(src('shift-lib.js')); }), S = global.MBShift, mb = raw.length / 1048576;
  var line = { name: 'Latte', opt: '16 oz', price: 100, qty: 1, addons: [] };
  var sale = ms(function () { var s = S.makeSale([line], { disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 100 }], type: 'dine' }); return S.addSale(s); });
  var shiftList = ms(function () { return S.salesOf(2).length; });
  var sum = ms(function () { var c = 0; S.sales().forEach(function (s) { c += Math.round(s.net * 100); }); return c; });
  console.log('     ' + N + ' orders: saved text ' + mb.toFixed(2) + ' MB, load ' + Math.round(load.ms) + ' ms, add one sale ' + Math.round(sale.ms) + ' ms, one shift list ' + shiftList.ms.toFixed(1) + ' ms, total of all orders ' + sum.ms.toFixed(1) + ' ms');
  ok(S.sales().length === (sale.r ? N + 1 : N), N + ' orders: all load, the new sale is added (' + S.sales().length + ')');
  ok(load.ms < 3000 && sale.ms < 1500, N + ' orders: load under 3 s and one sale under 1.5 s');
  ok(!global.MBProblems || MBProblems.count() === 0, N + ' orders: none flagged as broken');
  console.log('     ' + (mb > 5 ? 'NOTE: ' + mb.toFixed(1) + ' MB is more than the usual 5 MB phone browser limit for localStorage, so this many orders cannot be kept there (Phase 4 moves them).' : 'fits under the usual 5 MB limit'));
});
console.log(fail ? fail + ' failed' : 'all ' + pass + ' passed'); process.exit(fail ? 1 : 0);
