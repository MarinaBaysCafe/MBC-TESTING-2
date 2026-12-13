/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Phase 2: stock that follows every sale. Each order carries the stock it used, so it cannot be counted twice or lost; a correction, a delete and a restore
   move the stock by themselves; the movement log can only be added to; counts record the difference; a missing recipe or a negative level warns and never stops a sale.
   Real shift-lib.js, stock.js, daily-inv.js, backup.js on a fake storage. Never touches real stored data. Run with:  node tests/tests-phase2-core.js */
var fs = require('fs'), path = require('path');
var store = {}, failKey = null;
global.localStorage = { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { if (k === failKey) throw new Error('QuotaExceededError'); store[k] = String(v); }, removeItem: function (k) { delete store[k]; }, key: function (i) { return Object.keys(store)[i]; }, get length() { return Object.keys(store).length; } };
global.sessionStorage = global.localStorage; global.window = global; global.navigator = {}; global.addEventListener = function () {};
global.document = { addEventListener: function () {}, getElementById: function () { return null; }, createElement: function () { return { style: {} }; }, body: null, readyState: 'complete' };
function src(f) { return fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); }
var LISTS = { v: 2, sheets: { bar: '# Drinks\nMilk\nBeans\nCups', kitchen: 'Bread', stock: 'Milk\nBeans' }, days: {}, settings: {} };
var RECIPES = { recipes: [
  { id: 'r1', name: 'Latte', itemId: 'i1', size: '16 oz', ingredients: [{ n: 'Milk', a: '200', u: 'ml', c: '', inv: 'bar|Milk', uses: '0.2' }, { n: 'Beans', inv: 'bar|Beans', uses: 1 }, { n: 'Ice', a: '5', u: 'cubes' }] },
  { id: 'r2', name: 'Latte', itemId: 'i1', size: '', ingredients: [{ n: 'Milk', inv: 'bar|Milk', uses: 0.1 }] },
  { id: 'r3', name: 'Toast', itemId: 'i2', size: '', ingredients: [{ n: 'Bread', inv: 'kitchen|Bread', uses: 2 }] },
  { id: 'r4', name: 'Water', itemId: 'i3', size: '', ingredients: [{ n: 'Water', a: '1', u: 'glass' }] }] };
function boot(pre, opt) {
  opt = opt || {}; if (!opt.keep) store = {}; failKey = null;
  ['MBCloud', 'MBProblems', 'MBBackup', 'MBData', 'MBVersion', 'MBGuard', 'MBPrinter', 'MBShift', 'MBStock', 'MBDailyInv', 'MBConfig'].forEach(function (k) { delete global[k]; });
  if (!opt.keep) { store.marinabays_dailyinv_v1 = JSON.stringify(LISTS); store.marinabays_recipes_v1 = JSON.stringify(RECIPES); }
  Object.keys(pre || {}).forEach(function (k) { store[k] = typeof pre[k] === 'string' ? pre[k] : JSON.stringify(pre[k]); });
  ['shared/js/menu-default.js', 'shared/js/inventory-default.js', 'shared/js/app-data.js', 'shared/js/daily-inv.js', 'shared/js/version.js', 'shared/js/problems.js', 'shared/js/shift-lib.js', 'shared/js/stock.js', 'shared/js/backup.js'].concat(opt.config ? ['shared/js/pos-config.js'] : []).forEach(function (f) { (0, eval)(src(f)); });
  return global.MBShift;
}
function eq(a, b, m) { var x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((m ? m + ': ' : '') + 'expected ' + y + ' but got ' + x); }
function near(a, b, m) { if (Math.abs(a - b) > 1e-6) throw new Error((m ? m + ': ' : '') + 'expected ' + b + ' but got ' + a); }
var tests = []; function test(n, f) { tests.push({ n: n, f: f }); }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
var LATTE = { name: 'Latte', opt: '16 oz', itemId: 'i1', price: 100, qty: 1, addons: [] };
function sale(S, lines, o) { var s = S.makeSale(lines || [LATTE], Object.assign({ disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 999 }], type: 'dine' }, o || {})); return S.addSale(s) ? s : null; }
var MGR = { by: 'Ana', why: 'Wrong order', mgr: true };
function lvl(k) { var l = MBStock.levels()[k]; return l ? l.q : 0; }

/* ---------- recipes to stock use ---------- */
test('the stock an order uses comes from the recipe: item and size, any size, amounts times quantity, rounded', function () {
  boot();
  eq(MBStock.usageFor([Object.assign({}, LATTE, { qty: 3 })]).inv, { 'bar|Milk': 0.6, 'bar|Beans': 3 }, 'the 16 oz recipe');
  eq(MBStock.usageFor([Object.assign({}, LATTE, { opt: '12 oz' })]).inv, { 'bar|Milk': 0.1 }, 'another size uses the recipe for any size');
  eq(MBStock.usageFor([{ name: 'Toast', opt: '', itemId: 'i2', qty: 2 }]).inv, { 'kitchen|Bread': 4 });
  near(MBStock.usageFor([Object.assign({}, LATTE, { qty: 3, opt: 'x' })]).inv['bar|Milk'], 0.3, '0.1 x 3 has no float tail');
  eq(MBStock.usageFor([LATTE, { name: 'Toast', itemId: 'i2', qty: 1 }]).inv, { 'bar|Milk': 0.2, 'bar|Beans': 1, 'kitchen|Bread': 2 }, 'several lines add up');
});
test('no recipe, or a recipe with no stock item, goes to the No recipe list; broken recipes do not crash it', function () {
  boot(); var u = MBStock.usageFor([{ name: 'Tea', opt: 'Hot', itemId: 'i9', qty: 1 }, { name: 'Water', opt: '', itemId: 'i3', qty: 1 }, { name: 'Zero', itemId: 'i1', qty: 0 }]);
  eq(u.inv, {}); eq(u.nr, ['Tea|Hot', 'Water|']);
  boot({ marinabays_recipes_v1: { recipes: [null, 5, { id: 'x', itemId: 'i1', ingredients: 'oops' }, { id: 'y', itemId: 'i1', size: '', ingredients: [null, { inv: 'bar|Milk', uses: 'abc' }, { inv: 'bar|Milk', uses: -1 }] }] } });
  eq(MBStock.usageFor([LATTE]).inv, {}); eq(MBStock.usageFor([LATTE]).nr, ['Latte|16 oz']);
});
test('a sale carries its stock use and its missing recipe lines in the same record', function () {
  var S = boot(); S.start(0, 'Ana'); var a = sale(S, [LATTE, { name: 'Tea', opt: 'Hot', itemId: 'i9', price: 50, qty: 1, addons: [] }]);
  eq(a.inv, { 'bar|Milk': 0.2, 'bar|Beans': 1 }); eq(a.nr, ['Tea|Hot']);
  eq(JSON.parse(store.marinabays_sales_v1).sales[0].inv, { 'bar|Milk': 0.2, 'bar|Beans': 1 }, 'saved in the order');
  eq(sale(S, [{ name: 'Water', itemId: 'i3', price: 10, qty: 1, addons: [] }]).inv, undefined, 'nothing used: no empty field');
});
test('selling works the same without the stock module or without recipes', function () {
  var S = boot({ marinabays_recipes_v1: { recipes: [] } }); S.start(0, 'Ana'); var a = sale(S); eq(!!a, true); eq(a.inv, undefined); eq(a.nr, ['Latte|16 oz']);
  delete global.MBStock; var b = S.makeSale([LATTE], { disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 999 }], type: 'dine' }); eq(b.inv, undefined);
});

/* ---------- levels ---------- */
test('level = last count + movements since - what sales used since', async function () {
  var S = boot(); S.start(0, 'Ana');
  eq(MBStock.add({ k: 'in', item: 'bar|Milk', q: 10, sup: 'Grocer', cost: 500 }).ok, true); near(lvl('bar|Milk'), 10);
  sale(S); sale(S); near(lvl('bar|Milk'), 9.6, 'two lattes used 0.4'); near(lvl('bar|Beans'), -2, 'beans were never counted or added, so the level is below zero (warned, not blocked)');
  MBStock.add({ k: 'waste', item: 'bar|Milk', q: 1, why: 'Spilled' }); near(lvl('bar|Milk'), 8.6);
  MBStock.add({ k: 'adj', item: 'bar|Milk', q: -0.6, why: 'Lost' }); near(lvl('bar|Milk'), 8);
  MBStock.add({ k: 'adj', item: 'bar|Milk', q: 2, why: 'Found' }); near(lvl('bar|Milk'), 10);
  MBStock.add({ k: 'transfer', item: 'bar|Milk', to: 'stock|Milk', q: 4 }); near(lvl('bar|Milk'), 6); near(lvl('stock|Milk'), 4);
  await sleep(3); MBStock.recordCount([{ item: 'bar|Milk', q: 5 }]); near(lvl('bar|Milk'), 5, 'a count sets the level');
  await sleep(3); sale(S); near(lvl('bar|Milk'), 4.8, 'only sales after the count come off');
});
test('levels follow a random mix of 300 sales, deletes, corrections, restores and movements (checked against a separate model)', async function () {
  var S = boot(); S.start(0, 'Ana'); var seed = 777; function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
  var live = [], model = { 'bar|Milk': 0, 'bar|Beans': 0 }, orders = [];
  for (var i = 0; i < 300; i++) {
    var r = rnd();
    if (r < 0.45) { var o = sale(S); orders.push({ id: o.id, on: true, ret: false }); }
    else if (r < 0.55 && orders.length) { var x = orders[Math.floor(rnd() * orders.length)]; if (x.on && S.deleteSale(x.id, MGR)) x.on = false; }
    else if (r < 0.62 && orders.length) { var y = orders[Math.floor(rnd() * orders.length)]; if (!y.on && S.restoreSale(y.id, { mgr: true })) y.on = true; }
    else if (r < 0.70 && orders.length) { var z = orders[Math.floor(rnd() * orders.length)]; if (z.on && !z.ret && S.markCorrected(z.id, rnd() < 0.5)) { z.ret = S.sales().filter(function (q) { return q.id === z.id; })[0].ret === 1; } }
    else if (r < 0.80) { MBStock.add({ k: 'in', item: 'bar|Milk', q: 5 }); model['bar|Milk'] += 5; }
    else if (r < 0.88) { MBStock.add({ k: 'waste', item: 'bar|Milk', q: 0.5, why: 'Spilled' }); model['bar|Milk'] -= 0.5; }
    else if (r < 0.94) { MBStock.add({ k: 'adj', item: 'bar|Beans', q: 3, why: 'Found' }); model['bar|Beans'] += 3; }
  }
  var used = orders.filter(function (o) { return o.on && !o.ret; }).length;
  model['bar|Milk'] -= used * 0.2; model['bar|Beans'] -= used * 1;
  near(lvl('bar|Milk'), model['bar|Milk'], 'milk'); near(lvl('bar|Beans'), model['bar|Beans'], 'beans'); eq(orders.length > 100, true);
});

/* ---------- undo ---------- */
test('a deleted order gives its stock back, a restore takes it again, a corrected order still counts unless Return to stock is ticked', function () {
  var S = boot(); S.start(0, 'Ana'); var a = sale(S), b = sale(S), c = sale(S); near(lvl('bar|Beans'), -3);
  S.deleteSale(a.id, MGR); near(lvl('bar|Beans'), -2, 'delete returns it'); S.restoreSale(a.id, { mgr: true }); near(lvl('bar|Beans'), -3, 'restore takes it again');
  S.markCorrected(b.id, false); near(lvl('bar|Beans'), -3, 'corrected, drink was made: still counts');
  S.markCorrected(c.id, true); near(lvl('bar|Beans'), -2, 'corrected with Return to stock: it comes back');
});
test('deleting a shift gives all its stock back and restoring the shift takes it again; Start fresh does the same; test orders never count', function () {
  var S = boot(); S.start(0, 'Ana'); sale(S); sale(S); S.close('Ana', 10); S.start(0, 'Bo'); sale(S); S.close('Bo', 10);
  near(lvl('bar|Beans'), -3); S.deleteShift(1, MGR); near(lvl('bar|Beans'), -1); S.restoreShift(1, { mgr: true }); near(lvl('bar|Beans'), -3);
  S.deleteAll(MGR); near(lvl('bar|Beans'), 0, 'start fresh returns all of it');
  S.restoreShift(2, { mgr: true }); near(lvl('bar|Beans'), -1);
  S.deleteAll(MGR); S.setTestMode(true); S = boot(null, { keep: true }); S.start(0, 'T'); sale(S); near(lvl('bar|Beans'), 0, 'a test order does not touch the stock');
});
test('a retry or a double tap uses the stock once', function () {
  var S = boot(); S.start(0, 'Ana'); var oid = S.newId('sale'); var a = S.makeSale([LATTE], { oid: oid, disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 999 }], type: 'dine' }), b = S.makeSale([LATTE], { oid: oid, disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 999 }], type: 'dine' });
  S.addSale(a); S.addSale(b); S.addSale(a); near(lvl('bar|Beans'), -1);
});
test('a sale that cannot be saved takes nothing off the stock', function () {
  var S = boot(); S.start(0, 'Ana'); sale(S); failKey = 'marinabays_sales_v1'; var x = S.makeSale([LATTE], { disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 999 }], type: 'dine' }); eq(S.addSale(x), false); failKey = null; near(lvl('bar|Beans'), -1);
});

/* ---------- warnings never block ---------- */
test('negative stock and a missing recipe warn and never block a sale', function () {
  var S = boot(); S.start(0, 'Ana'); for (var i = 0; i < 5; i++) eq(!!sale(S), true); eq(MBStock.negativeItems().length >= 2, true);
  eq(!!sale(S, [{ name: 'Tea', itemId: 'i9', price: 5, qty: 1, addons: [] }]), true); eq(MBStock.noRecipe()[0].name, 'Tea'); eq(MBStock.noRecipe()[0].n, 1);
  sale(S, [{ name: 'Tea', itemId: 'i9', price: 5, qty: 2, addons: [] }]); eq(MBStock.noRecipe()[0].n, 3); eq(MBStock.noRecipe().length, 1);
});
test('low stock: a limit per item, a warning once when a sale takes it down to the limit, never again for the same drop', function () {
  var S = boot(); S.start(0, 'Ana'); MBStock.add({ k: 'in', item: 'bar|Beans', q: 3 }); eq(MBStock.setMin('bar|Beans', 2), true); eq(MBStock.minOf('bar|Beans'), 2);
  var a = sale(S); eq(MBStock.crossings(a).map(function (x) { return x.key; }), ['bar|Beans'], 'down from 3 to 2, the limit: one warning'); eq(MBStock.lowItems().map(function (x) { return x.key; }), ['bar|Beans']);
  var b = sale(S); eq(MBStock.crossings(b), [], 'already low: no second warning'); eq(MBStock.lowItems()[0].q, 1);
  MBStock.setMin('bar|Beans', 0); eq(MBStock.minOf('bar|Beans'), 0); eq(MBStock.lowItems().length, 0);
  S = boot(); MBStock.add({ k: 'in', item: 'bar|Beans', q: 4 }); MBStock.setMin('bar|Beans', 2); S.start(0, 'Bo'); var c = sale(S);
  eq(MBStock.crossings(c).length, 0); var d = sale(S); eq(MBStock.crossings(d).map(function (x) { return x.key; }), ['bar|Beans'], 'the sale that takes it from 3 to 2 triggers the warning');
});

/* ---------- append only ---------- */
test('the movement log has no way to edit, remove or clear a record', function () {
  boot(); var bad = Object.keys(MBStock).filter(function (k) { return /^(clear|remove|delete|edit|update|reset|overwrite|replace|set(Day|All|Log))/i.test(k); });
  eq(bad, [], 'no such function: ' + bad); eq(typeof MBStock.add, 'function');
  var src2 = src('shared/js/stock.js'); eq(/localStorage\.removeItem|\.splice\(|\.pop\(|\.shift\(\)|delete o\.days|days\s*=\s*\{\}/.test(src2), false, 'the module never removes anything from the log');
});
test('every add only adds: the count goes up by one, old events are unchanged, ids are unique, a failed save changes nothing', function () {
  boot(); var seen = {}, before = '';
  for (var i = 0; i < 60; i++) { var prev = MBStock.all(); var r = MBStock.add({ k: 'in', item: 'bar|Milk', q: i + 1 }); eq(r.ok, true); var now = MBStock.all(); eq(now.length, prev.length + 1);
    var byId = {}; now.forEach(function (e) { byId[e.id] = JSON.stringify(e); }); prev.forEach(function (e) { eq(byId[e.id], JSON.stringify(e), 'an old event is unchanged'); }); if (seen[r.event.id]) throw new Error('repeat id'); seen[r.event.id] = 1; }
  before = store.marinabays_stockmv_v1; failKey = 'marinabays_stockmv_v1'; var f = MBStock.add({ k: 'in', item: 'bar|Milk', q: 1 }); failKey = null;
  eq(f.ok, false); eq(/out of space/.test(f.error), true, f.error); eq(store.marinabays_stockmv_v1, before); eq(MBStock.all().length, 60);
});
test('a movement is checked before it is saved: what happened, item, number, reason, and the other item for a transfer', function () {
  boot(); var bad = [{ k: 'x', item: 'bar|Milk', q: 1 }, { k: 'in', item: '', q: 1 }, { k: 'in', item: 'Milk', q: 1 }, { k: 'in', item: 'bar|Milk', q: 'abc' }, { k: 'in', item: 'bar|Milk', q: 0 }, { k: 'in', item: 'bar|Milk', q: -2 },
    { k: 'waste', item: 'bar|Milk', q: 1 }, { k: 'waste', item: 'bar|Milk', q: 1, why: '  ' }, { k: 'adj', item: 'bar|Milk', q: 0, why: 'Lost' }, { k: 'adj', item: 'bar|Milk', q: 1 },
    { k: 'transfer', item: 'bar|Milk', q: 1 }, { k: 'transfer', item: 'bar|Milk', to: 'bar|Milk', q: 1 }, { k: 'count', item: 'bar|Milk', q: -1 }, { k: 'in', item: 'bar|Milk', q: Infinity }];
  bad.forEach(function (b, i) { var r = MBStock.add(b); if (r.ok) throw new Error('accepted bad entry ' + i + ' ' + JSON.stringify(b)); if (!r.error) throw new Error('no message ' + i); });
  eq(MBStock.all().length, 0); eq(store.marinabays_stockmv_v1, undefined, 'nothing was written');
  eq(MBStock.add({ k: 'adj', item: 'bar|Milk', q: -2, why: 'Lost' }).ok, true, 'a minus adjustment is fine');
});
test('a broken saved log does not crash; events with no id are ignored', function () {
  boot({ marinabays_stockmv_v1: '{oops' }); eq(MBStock.all(), []); eq(MBStock.add({ k: 'in', item: 'bar|Milk', q: 1 }).ok, true);
  boot({ marinabays_stockmv_v1: { days: { '2026-12-01': [null, 5, { k: 'in' }, { id: 'a', t: 1, k: 'in', item: 'bar|Milk', q: 2 }], '2026-12-02': 'no' } } }); eq(MBStock.all().length, 1); near(lvl('bar|Milk'), 2);
});

/* ---------- counts ---------- */
test('a count records expected, counted and the difference, and skips blanks', async function () {
  boot(); MBStock.add({ k: 'in', item: 'bar|Milk', q: 10 }); await sleep(3);
  var r = MBStock.recordCount([{ item: 'bar|Milk', q: '8.5' }, { item: 'bar|Beans', q: '' }, { item: 'kitchen|Bread', q: 0 }], 'Ana'); eq(r.ok, true); eq(r.rows.length, 2);
  eq(r.rows[0], { item: 'bar|Milk', counted: 8.5, expected: 10, variance: -1.5 }); eq(r.rows[1].variance, 0);
  var v = MBStock.variances(); eq(v.length, 2); eq(v[0].sid, v[1].sid, 'one count session'); eq(v[0].by, 'Ana'); near(lvl('bar|Milk'), 8.5);
  var bad = MBStock.recordCount([{ item: 'bar|Milk', q: -3 }]); eq(bad.ok, false); near(lvl('bar|Milk'), 8.5);
});

/* ---------- settings ---------- */
test('reason codes: a built in list, your own list, kept in the settings through the settings module', function () {
  boot(null, { config: true }); eq(MBStock.reasons('waste').indexOf('Spoiled') > -1 && MBStock.reasons('adj').indexOf('Count correction') > -1, true);
  eq(MBStock.setReasons('waste', ['Burnt', ' Dropped ', '', 'Burnt']), true); eq(MBStock.reasons('waste'), ['Burnt', 'Dropped', 'Burnt']);
  MBStock.setReasons('adj', []); eq(MBStock.reasons('adj').indexOf('Damaged') > -1, true, 'empty means the built in list');
  eq(JSON.parse(store.marinabays_config_v1).stock.waste.indexOf('Burnt') > -1, true);
  boot(null, { keep: true, config: true }); eq(MBStock.reasons('waste').indexOf('Burnt') > -1, true, 'still there after a reload (the settings module does not drop it)');
  MBStock.setMin('bar|Milk', 3); MBConfig.save(); boot(null, { keep: true, config: true }); eq(MBStock.minOf('bar|Milk'), 3); eq(MBStock.reasons('waste').indexOf('Burnt') > -1, true, 'saving the other settings keeps the stock settings');
});
test('recipe ingredients with no stock item are listed', function () {
  boot(); var u = MBStock.unlinked(); eq(u.map(function (x) { return x.ingredient; }).sort(), ['Ice', 'Water']);
});

/* ---------- reports ---------- */
test('the shift report names the stock used', function () {
  var S = boot(); S.start(0, 'Ana'); sale(S); sale(S); var r = S.close('Ana', 10); var u = (S.shifts().hist[0].stockUsed || r.stockUsed || []);
  var rep = S.report(S.shifts().hist[0], {}); var m = {}; (rep.stockUsed || []).forEach(function (x) { m[x.name] = x.used; });
  near(m['Beans (Bar)'], 2); near(m['Milk (Bar)'], 0.4);
});

/* ---------- backup and cloud shape ---------- */
test('a restore adds the movements a backup has and never removes one', function () {
  boot(); MBStock.add({ k: 'in', item: 'bar|Milk', q: 1 }); MBStock.add({ k: 'in', item: 'bar|Milk', q: 2 }); var file = JSON.stringify(MBBackup.build());
  MBStock.add({ k: 'waste', item: 'bar|Milk', q: 1, why: 'Spilled' }); var all = MBStock.all().length;       // a newer movement made after the backup
  var d = JSON.parse(store.marinabays_stockmv_v1); var day = Object.keys(d.days)[0]; d.days[day] = d.days[day].filter(function (e) { return e.q !== 1 || e.k !== 'in'; }); store.marinabays_stockmv_v1 = JSON.stringify(d);   // this phone lost one old event
  var c = MBBackup.check(file); eq(c.ok, true, c.error); var pv = MBBackup.preview(c); eq(pv.stock.add, 1, 'one movement will be added');
  eq(MBBackup.restore(c).ok, true); eq(MBStock.all().length, all, 'the lost one is back and the newer waste stays');
  eq(MBBackup.undoRestore().ok, true);
});

/* ---------- speed ---------- */
test('levels with 6,000 and 20,000 orders: how long it takes', function () {
  var S = boot(); S.start(0, 'Ana');
  [6000, 20000].forEach(function (N) {
    var list = []; for (var i = 0; i < N; i++) list.push({ id: 'sale-' + i, rno: 'P1-' + String(i + 1).padStart(6, '0'), t: Date.now() - (N - i) * 1000, shift: 1, n: i + 1, q: i + 1, lines: [{ name: 'Latte', opt: '16 oz', itemId: 'i1', price: 100, qty: 1, addons: [] }], gross: 100, disc: 0, net: 100, pay: 'cash', pays: [], discs: [], inv: { 'bar|Milk': 0.2, 'bar|Beans': 1 }, v: 1, u: 1, sv: 2 });
    store.marinabays_sales_v1 = JSON.stringify({ sales: list }); var S2 = boot(null, { keep: true });
    var t0 = process.hrtime.bigint(); var l = MBStock.levels(); var ms = Number(process.hrtime.bigint() - t0) / 1e6;
    t0 = process.hrtime.bigint(); MBStock.lowItems(); MBStock.noRecipe(); var ms2 = Number(process.hrtime.bigint() - t0) / 1e6;
    console.log('     ' + N + ' orders: levels ' + Math.round(ms) + ' ms, low and no recipe lists ' + Math.round(ms2) + ' ms');
    near(l['bar|Beans'].q, -N); if (ms > 1500) throw new Error('too slow: ' + ms);
  });
});

(async function () {
  var fail = 0;
  for (var i = 0; i < tests.length; i++) { try { await tests[i].f(); console.log('PASS ' + tests[i].n); } catch (e) { fail++; console.log('FAIL ' + tests[i].n + '\n     ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e)); } }
  console.log(fail ? fail + ' failed' : 'all ' + tests.length + ' passed'); process.exit(fail ? 1 : 0);
})();
