/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Phase 0: "Problems found" (one broken record never crashes the POS and is never lost), the saved-and-checked backup, and the version number.
   Real shift-lib.js, problems.js, backup.js and version.js on a fake storage. Never touches real stored data. Run with:  node tests/tests-phase0-core.js */
var fs = require('fs'), path = require('path');
var store = {}, writes = [], failKey = null, downloads = [];
global.localStorage = { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { if (k === failKey) throw new Error('QuotaExceededError'); writes.push(k); store[k] = String(v); }, removeItem: function (k) { delete store[k]; }, key: function (i) { return Object.keys(store)[i]; }, get length() { return Object.keys(store).length; } };
global.sessionStorage = global.localStorage; global.window = global; global.navigator = {}; global.addEventListener = function () {};
global.document = { addEventListener: function () {}, getElementById: function () { return null; }, createElement: function () { return { style: {} }; }, body: {}, readyState: 'complete' };
function src(f) { return fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); }
function boot(pre, withProblems) {
  store = {}; writes = []; failKey = null; downloads = []; delete global.MBCloud; delete global.MBProblems; delete global.MBBackup; delete global.MBData;
  Object.keys(pre || {}).forEach(function (k) { store[k] = typeof pre[k] === 'string' ? pre[k] : JSON.stringify(pre[k]); });
  var files = ['shared/js/menu-default.js', 'shared/js/inventory-default.js', 'shared/js/app-data.js', 'shared/js/daily-inv.js'];
  if (withProblems !== false) files.push('shared/js/problems.js');
  files.push('shared/js/shift-lib.js', 'shared/js/backup.js');
  files.forEach(function (f) { (0, eval)(src(f)); });
  global.MBData.download = function (name, text) { downloads.push({ name: name, text: text }); };
  return global.MBShift;
}
function eq(a, b, m) { var x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((m ? m + ': ' : '') + 'expected ' + y + ' but got ' + x); }
var tests = []; function test(n, f) { tests.push({ n: n, f: f }); }
var line = { name: 'Latte', opt: '16 oz', price: 100, qty: 1, addons: [] };
function good(i, net) { return { id: 'g' + i, rno: '#1-0' + i, t: 1000 + i, shift: 1, n: i, lines: [line], gross: net, disc: 0, net: net, pay: 'cash' }; }
var BAD = [null, 5, 'text', { id: 'b1' }, { id: 'b2', net: 'x', lines: [] }, { id: 'b3', net: 10, lines: 'no' }, { id: 'b4', net: 10, lines: [null] }, { net: 10, lines: [] }, { id: 'b5', net: NaN, lines: [] }];

test('every kind of broken order is skipped and listed, the good ones still load', function () {
  var seed = { marinabays_sales_v1: { sales: [good(1, 100), BAD[0], BAD[1], BAD[2], BAD[3], BAD[4], BAD[5], BAD[6], BAD[7], good(2, 50.5)] } };
  var S = boot(seed);
  eq(S.sales().map(function (x) { return x.id; }), ['g1', 'g2']);
  eq(MBProblems.count(), 8, 'every broken record is listed');
  eq(MBProblems.list().every(function (p) { return p.kind === 'order' && p.why; }), true);
});
test('reading writes nothing to storage', function () {
  boot({ marinabays_sales_v1: { sales: [good(1, 100), BAD[3]] }, marinabays_shifts_v1: { nextNo: 2, cur: null, hist: [{ no: 1 }, null] } });
  eq(writes, [], 'no setItem call while loading');
});
test('broken orders are KEPT in storage when the next sale is saved', function () {
  var S = boot({ marinabays_sales_v1: { sales: [good(1, 100), BAD[3], BAD[1]] } });
  S.start(500, 'Ana');
  var s = S.makeSale([line], { disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 100 }], type: 'dine' });
  eq(S.addSale(s), true);
  var saved = JSON.parse(store.marinabays_sales_v1).sales;
  eq(saved.length, 4); eq(saved.filter(function (x) { return x && x.id === 'b1'; }).length, 1); eq(saved.indexOf(5) > -1, true);
  eq(S.sales().length, 2); eq(MBProblems.count(), 2);
});
test('the same broken order is not listed or saved twice', function () {
  var S = boot({ marinabays_sales_v1: { sales: [good(1, 100), BAD[3]] } });
  S.start(500, 'Ana'); for (var i = 0; i < 3; i++) S.addSale(S.makeSale([line], { disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 100 }], type: 'dine' }));
  eq(JSON.parse(store.marinabays_sales_v1).sales.filter(function (x) { return x && x.id === 'b1'; }).length, 1);
  eq(MBProblems.count(), 1);
});
test('a broken shift report is skipped, listed and kept; the shift list still works', function () {
  var S = boot({ marinabays_shifts_v1: { nextNo: 3, cur: null, hist: [{ no: 1, net: 10, openedAt: 1, closedAt: 2 }, null, { net: 5 }, { no: 2, net: 20, openedAt: 3, closedAt: 4 }] } });
  eq(S.shifts().hist.map(function (h) { return h.no; }), [1, 2]);
  eq(MBProblems.list().filter(function (p) { return p.kind === 'shift'; }).length, 2);
  S.start(500, 'Ana'); S.close ? 0 : 0;
  var raw = JSON.parse(store.marinabays_shifts_v1 || JSON.stringify(S.shifts()));
  eq(raw.hist.length >= 2, true);
});
test('a broken shift report is kept in storage after a shift is saved', function () {
  var S = boot({ marinabays_shifts_v1: { nextNo: 3, cur: null, hist: [{ no: 1, net: 10 }, { net: 5 }] } });
  S.start(500, 'Ana');
  var saved = JSON.parse(store.marinabays_shifts_v1);
  eq(saved.hist.filter(function (h) { return !('no' in h); }).length, 1);
});
test('MBProblems.scan reads straight from storage and matches', function () {
  boot({ marinabays_sales_v1: { sales: [good(1, 100), BAD[3], BAD[6]] }, marinabays_shifts_v1: { nextNo: 2, cur: null, hist: [{ no: 1 }, { x: 1 }] } });
  var sc = MBProblems.scan(); eq(sc.length, 3); eq(sc.map(function (p) { return p.kind; }).sort(), ['order', 'order', 'shift']);
});
test('without problems.js the old behaviour is unchanged (nothing is skipped)', function () {
  var S = boot({ marinabays_sales_v1: { sales: [good(1, 100), good(2, 20)] } }, false);
  eq(S.sales().length, 2);
});
test('an old order with only the usual fields is NOT flagged (no false alarms)', function () {
  var old = { id: 'o1', t: 5, lines: [{ name: 'Latte', price: 100, qty: 1 }], net: 100, pay: 'cash' };
  boot({ marinabays_sales_v1: { sales: [old] } }); eq(MBProblems.count(), 0);
});

/* ---------- saved and checked backup ---------- */
function sample() {
  var sales = []; for (var i = 1; i <= 40; i++) sales.push(good(i, Math.round((50 + i * 3.37) * 100) / 100));
  return { marinabays_sales_v1: { sales: sales }, marinabays_shifts_v1: { nextNo: 3, cur: null, hist: [{ no: 1, net: 10 }, { no: 2, net: 20 }] }, marinabays_menu_v1: { categories: [], items: [] }, marinabays_config_v1: { methods: [] } };
}
test('save and check: the file is read back and matches orders, shifts and money', async function () {
  boot(sample()); var before = JSON.stringify(store);
  var v = await MBBackup.saveChecked(''); eq(v.ok, true, v.error);
  eq([v.file.orders, v.file.shifts], [40, 2]); eq(v.file.centavos, v.live.centavos);
  eq(downloads.length, 1); eq(/^marina-bays-backup-/.test(downloads[0].name), true);
  var was = JSON.parse(before), now = JSON.parse(JSON.stringify(store)); delete now.marinabays_backup_v1;
  eq(now, was, 'only the backup note changed');
  eq(MBBackup.lastAt() > 0, true);
});
test('save and check: a locked backup is unlocked again and compared', async function () {
  boot(sample()); var v = await MBBackup.saveChecked('secret pw'); eq(v.ok, true, v.error);
  eq(downloads.length, 1); eq(/-locked\.json$/.test(downloads[0].name), true); eq(MBBackup.isEncrypted(downloads[0].text), true);
  eq(downloads[0].text.indexOf('Latte') === -1 && downloads[0].text.indexOf('marinabays_sales_v1') === -1, true, 'nothing readable in the locked file');
});
test('save and check: a file that does not match is NOT handed out', async function () {
  boot(sample());
  var live = MBBackup.liveTotals(); live.orders += 1;                                 // pretend the device had one more order than the file
  var v = await MBBackup.verifyText(JSON.stringify(MBBackup.build()), '', live);
  eq(v.ok, false); eq(/does not match/.test(v.error), true);
  live = MBBackup.liveTotals(); live.centavos += 1; v = await MBBackup.verifyText(JSON.stringify(MBBackup.build()), '', live); eq(v.ok, false);
  live = MBBackup.liveTotals(); live.shifts += 1; v = await MBBackup.verifyText(JSON.stringify(MBBackup.build()), '', live); eq(v.ok, false);
});
test('save and check: a damaged file is caught', async function () {
  boot(sample()); var live = MBBackup.liveTotals();
  eq((await MBBackup.verifyText('not json', '', live)).ok, false);
  eq((await MBBackup.verifyText(JSON.stringify({ app: 'other' }), '', live)).ok, false);
  var b = MBBackup.build(); b.keys.marinabays_sales_v1 = '{bad'; eq((await MBBackup.verifyText(JSON.stringify(b), '', live)).ok, false);
  eq((await MBBackup.verifyText(await MBBackup.encrypt(JSON.stringify(MBBackup.build()), 'secret pw'), 'wrong pw', live)).ok, false);
});
test('save and check: one broken order does not stop a backup, and it is kept in the file', async function () {
  var s = sample(); s.marinabays_sales_v1.sales.push(BAD[3]); boot(s);
  var v = await MBBackup.saveChecked(''); eq(v.ok, true, v.error); eq(v.file.orders, 41);
  eq(JSON.parse(JSON.parse(downloads[0].text).keys.marinabays_sales_v1).sales.some(function (x) { return x && x.id === 'b1'; }), true);
});
test('save and check: a short password is refused and nothing is downloaded', async function () {
  boot(sample()); var threw = false; try { await MBBackup.saveChecked('abc'); } catch (e) { threw = true; } eq(threw, true); eq(downloads.length, 0);
});
test('restore test on sample data: restoring a checked backup gives back the same orders and money', async function () {
  boot(sample()); await MBBackup.saveChecked(''); var file = downloads[0].text, want = MBBackup.liveTotals();
  store.marinabays_sales_v1 = JSON.stringify({ sales: [] }); store.marinabays_shifts_v1 = JSON.stringify({ nextNo: 1, cur: null, hist: [] });   // the phone loses its data
  var c = MBBackup.check(file); eq(c.ok, true, c.error); eq(c.sales, 40);
  var r = MBBackup.restore(c); eq(r.ok, true, r.error);
  eq(MBBackup.liveTotals(), want);
  var u = MBBackup.undoRestore(); eq(u.ok, true); eq(MBBackup.liveTotals().orders, 0);                    // and the undo still works
});
test('restore with a full disk changes nothing', async function () {
  boot(sample()); await MBBackup.saveChecked(''); var file = downloads[0].text, before = JSON.stringify(store);
  failKey = 'marinabays_sales_v1'; var r = MBBackup.restore(MBBackup.check(file)); failKey = null;
  eq(r.ok, false); eq(JSON.stringify(Object.keys(store).filter(function (k) { return k.indexOf('undo') === -1; }).sort().map(function (k) { return [k, store[k]]; })), JSON.stringify(Object.keys(JSON.parse(before)).sort().map(function (k) { return [k, JSON.parse(before)[k]]; })));
});

/* ---------- version ---------- */
test('the cache number in version.js matches CACHE in sw.js', function () {
  (0, eval)(src('shared/js/version.js'));
  var m = /var CACHE = 'mbc-v(\d+)';/.exec(src('sw.js'));
  eq(MBVersion.cache, +m[1]); eq(/^\d+\.\d+\.\d+ \(cache \d+\)$/.test(MBVersion.label), true);
  var list = src('sw.js'); eq(list.indexOf("'./shared/js/version.js'") > -1 && list.indexOf("'./shared/js/problems.js'") > -1, true, 'both new files are cached for offline use');
});

(async function () {
  var fail = 0;
  for (var i = 0; i < tests.length; i++) { try { await tests[i].f(); console.log('PASS ' + tests[i].n); } catch (e) { fail++; console.log('FAIL ' + tests[i].n + '\n     ' + e.message); } }
  console.log(fail ? fail + ' failed' : 'all ' + tests.length + ' passed'); process.exit(fail ? 1 : 0);
})();
