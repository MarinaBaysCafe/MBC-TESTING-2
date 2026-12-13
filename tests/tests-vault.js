/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* The vault (IndexedDB safety copy of orders). Runs the real vault.js and shift-lib.js with a fake localStorage and a fake IndexedDB.
   Needs the fake-indexeddb package (npm install). Run with:  node tests-vault.js */
var fs = require('fs'), path = require('path'), FDB = require('fake-indexeddb');
var store = {}, failKey = null;
global.localStorage = { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { if (k === failKey) throw new Error('QuotaExceededError'); store[k] = String(v); }, removeItem: function (k) { delete store[k]; } };
global.sessionStorage = global.localStorage; global.window = global; global.navigator = {}; global.addEventListener = function () {};
global.document = { addEventListener: function () {}, getElementById: function () { return null; }, createElement: function () { return { style: {} }; }, body: {}, readyState: 'complete' };
var FX = require('./fixtures');
function boot(keepVault, keepStore) {
  if (!keepStore) store = {}; failKey = null; delete global.MBCloud; delete global.MBVault;
  if (!keepVault) global.indexedDB = new FDB.IDBFactory();
  global.MB_DEFAULT_MENU = FX.menu(); global.MB_DEFAULT_INVENTORY = FX.inventory();
  ['vault.js', 'menu-default.js', 'inventory-default.js', 'app-data.js', 'daily-inv.js', 'shift-lib.js'].forEach(function (f) {
    if (f === 'menu-default.js' || f === 'inventory-default.js') return;
    (0, eval)(fs.readFileSync(path.join(__dirname, '..', 'shared', 'js', f), 'utf8'));
  });
  return global.MBShift;
}
var line = { name: 'Latte', opt: '16 oz Iced', price: 100, qty: 1, addons: [] };
function sell(S) { var s = S.makeSale([line], { disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 100 }], type: 'dine' }); return S.addSale(s) ? s : null; }
function eq(a, b) { var x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error('expected ' + y + ' but got ' + x); }
var tests = [];
function test(n, f) { tests.push({ n: n, f: f }); }
var ids = function (S) { return S.sales().map(function (x) { return x.id; }); };

test('every saved order is also in the vault', async function () {
  var S = boot(); S.start(500, 'Ana'); var a = sell(S), b = sell(S); await MBVault.idle();
  var i = await MBVault.info(ids(S)); eq([i.kept, i.missing, i.deleted], [2, 0, 0]);
  var all = await MBVault.exportAll(); eq(all.sales.map(function (x) { return x.id; }).sort(), [a.id, b.id].sort());
});
test('a correction is copied to the vault', async function () {
  var S = boot(); S.start(500, 'Ana'); var a = sell(S); await MBVault.idle();
  eq(S.markCorrected(a.id), true); await MBVault.idle();
  var got = (await MBVault.exportAll()).sales.filter(function (x) { return x.id === a.id; })[0];
  eq(!!got && !!got.cor, true);
});
test('browser storage cleared: the vault still has the orders and restore puts them back', async function () {
  var S = boot(); S.start(500, 'Ana'); var a = sell(S), b = sell(S); await MBVault.idle();
  store = {};                                                  // localStorage wiped by the browser
  var S2 = boot(true); eq(ids(S2), []);
  var miss = await MBVault.missing(ids(S2)); eq(miss.map(function (x) { return x.id; }), [a.id, b.id]);
  eq(S2.restoreOrders(miss), 2); eq(ids(S2), [a.id, b.id]); eq(JSON.parse(store.marinabays_sales_v1).sales.length, 2);
  eq(S2.restoreOrders(miss), 0);                               // a second press adds nothing
});
test('storage full: the sale is refused as before, but the vault keeps it', async function () {
  var S = boot(); S.start(500, 'Ana'); sell(S); await MBVault.idle();
  failKey = 'marinabays_sales_v1'; var s = S.makeSale([line], { disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 100 }], type: 'dine' });
  eq(S.addSale(s), false); eq(ids(S).length, 1); await MBVault.idle();
  var miss = await MBVault.missing(ids(S)); eq(miss.map(function (x) { return x.id; }), [s.id]);
  eq(typeof (await MBVault.liveFailedAt()), 'number'); eq((await MBVault.liveFailedAt()) > 0, true);
  failKey = null; sell(S); await MBVault.idle();                // the next good save must not make the vault forget it
  eq((await MBVault.missing(ids(S))).length, 1);
  eq(S.restoreOrders(await MBVault.missing(ids(S))), 1); eq(ids(S).indexOf(s.id) > -1, true);
});
function allIds(S) { return S.allSales().map(function (x) { return x.id; }); }
test('a deleted order stays in the vault with its Deleted mark and is never offered back as missing', async function () {
  var S = boot(); S.start(500, 'Ana'); var a = sell(S), b = sell(S); await MBVault.idle();
  eq(S.deleteSale(a.id, { by: 'Ana', why: 'Wrong order', mgr: true }), true); await MBVault.idle();
  var i = await MBVault.info(allIds(S)); eq([i.kept, i.deleted, i.missing], [2, 0, 0]);
  eq((await MBVault.missing(allIds(S))).length, 0);
  var all = await MBVault.exportAll(), rec = all.sales.filter(function (x) { return x.id === a.id; })[0];
  eq(!!(rec && rec.del && rec.del.why === 'Wrong order' && rec.del.by === 'Ana'), true);     // the vault copy carries who and why
  eq(S.sales().length, 1);
});
test('a deleted order stays deleted after the page reloads', async function () {
  var S = boot(); S.start(500, 'Ana'); var a = sell(S); sell(S); await MBVault.idle();
  S.deleteSale(a.id); await MBVault.idle();
  var S2 = boot(true, true); eq(ids(S2).length, 1); eq(allIds(S2).length, 2); eq((await MBVault.missing(allIds(S2))).length, 0);
});
test('deleting a closed shift keeps its orders in the vault, marked Deleted', async function () {
  var S = boot(); S.start(500, 'Ana'); sell(S); sell(S);
  var no = S.current().no; S.close('Ana', 700); await MBVault.idle();
  eq(S.deleteShift(no), true); await MBVault.idle();
  var i = await MBVault.info(allIds(S)); eq([i.kept, i.deleted, i.missing], [2, 0, 0]);
});
test('wipe (Data page set to zero) empties the vault', async function () {
  var S = boot(); S.start(500, 'Ana'); sell(S); await MBVault.idle();
  await MBVault.wipe(); var i = await MBVault.info([]); eq([i.total, i.kept], [0, 0]);
});
test('without IndexedDB the app works as before', async function () {
  store = {}; delete global.MBCloud; delete global.MBVault; delete global.indexedDB;
  ['vault.js', 'app-data.js', 'daily-inv.js', 'shift-lib.js'].forEach(function (f) { (0, eval)(fs.readFileSync(path.join(__dirname, '..', 'shared', 'js', f), 'utf8')); });
  var S = global.MBShift; S.start(500, 'Ana'); eq(!!sell(S), true); eq(S.sales().length, 1);
  eq(await MBVault.ready(), false);
});

(async function () {
  var fail = 0;
  for (var i = 0; i < tests.length; i++) { var t = tests[i]; try { await t.f(); console.log('PASS ' + t.n); } catch (e) { fail++; console.log('FAIL ' + t.n + '\n     ' + e.message); } }
  console.log(fail ? fail + ' failed' : 'all ' + tests.length + ' passed'); process.exit(fail ? 1 : 0);
})();
