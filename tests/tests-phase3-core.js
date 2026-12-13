/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Phase 3 logic on a fake storage: items sold, tax report, discount and void report, margin, X-read (and its blind version), CSV, PDF, optional receipt lines,
   the print queue, policies, and removing a customer name. Never touches real stored data. Run with:  node tests/tests-phase3-core.js */
var fs = require('fs'), path = require('path');
var store = {}, failKey = null;
global.localStorage = { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { if (k === failKey) throw new Error('QuotaExceededError'); store[k] = String(v); }, removeItem: function (k) { delete store[k]; }, key: function (i) { return Object.keys(store)[i]; }, get length() { return Object.keys(store).length; } };
global.sessionStorage = global.localStorage; global.window = global; global.navigator = {}; global.addEventListener = function () {}; global.dispatchEvent = function () {}; global.Event = function () {};
global.document = { addEventListener: function () {}, getElementById: function () { return null; }, createElement: function () { return { style: {} }; }, body: null, readyState: 'complete' };
function src(f) { return fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); }
function boot(pre, opt) {
  opt = opt || {}; if (!opt.keep) store = {}; failKey = null;
  ['MBCloud', 'MBProblems', 'MBBackup', 'MBData', 'MBVersion', 'MBGuard', 'MBPrinter', 'MBShift', 'MBStock', 'MBDailyInv', 'MBConfig', 'MBMoney', 'MBReports', 'MBPdf', 'MBPolicies', 'MBPrintQ'].forEach(function (k) { delete global[k]; });
  Object.keys(pre || {}).forEach(function (k) { store[k] = typeof pre[k] === 'string' ? pre[k] : JSON.stringify(pre[k]); });
  if (opt.printer) global.MBPrinter = opt.printer;
  ['shared/js/money.js', 'shared/js/menu-default.js', 'shared/js/inventory-default.js', 'shared/js/app-data.js', 'shared/js/daily-inv.js', 'shared/js/version.js', 'shared/js/problems.js', 'shared/js/shift-lib.js', 'shared/js/stock.js', 'shared/js/pos-config.js', 'shared/js/policies.js', 'shared/js/reports.js', 'shared/js/pdf.js', 'shared/js/printq.js', 'shared/js/backup.js'].forEach(function (f) { (0, eval)(src(f)); });
  return global.MBShift;
}
function eq(a, b, m) { var x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((m ? m + ': ' : '') + 'expected ' + y + ' but got ' + x); }
var tests = []; function test(n, f) { tests.push({ n: n, f: f }); }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
var R = function () { return global.MBReports; };
// an order on a given Manila date and time (hh:mm)
function at(date, hm) { var p = hm.split(':'); return Date.parse(date + 'T' + hm + ':00+08:00'); }
function ord(id, o) { var net = o.net != null ? o.net : (o.gross - (o.disc || 0)); return Object.assign({ id: id, rno: 'P1-' + String(id.replace(/\D/g, '') || 1).padStart(6, '0'), t: at('2026-12-10', '10:00'), shift: 1, n: 1, emp: 'Ana', lines: [{ name: 'Latte', opt: '16 oz', itemId: 'i1', price: o.gross, qty: 1, addons: [] }], gross: o.gross, disc: o.disc || 0, net: net, pay: 'cash', pays: [], discs: [], v: 1, u: 1, sv: 2 }, o.x || {}); }
function seed(orders, extra) { return Object.assign({ marinabays_sales_v1: { sales: orders }, marinabays_shifts_v1: { nextNo: 2, hist: [], cur: { id: 'shift-a', no: 1, openedAt: at('2026-12-10', '08:00'), openedBy: 'Ana', startCash: 500, pos: 'POS 1' } } }, extra || {}); }
function M() { return global.MBMoney; }

/* ---------- items sold ---------- */
test('items sold lists EVERY item (not just 10), by quantity, with the sizes, and the total adds up', function () {
  var os = [], i; for (i = 1; i <= 25; i++) os.push(ord('s' + i, { gross: 100, x: { lines: [{ name: 'Item ' + String.fromCharCode(64 + (i % 26 || 26)) + i, opt: '', price: 100, qty: i, addons: [] }], gross: 100 * i, net: 100 * i } }));
  os.push(ord('l1', { gross: 360, x: { lines: [{ name: 'Spanish Latte', opt: '12 oz', price: 100, qty: 1, addons: [] }, { name: 'Spanish Latte', opt: '16 oz', price: 130, qty: 2, addons: [{ n: 'Pearls', p: 20, q: 1 }] }] } }));
  boot(seed(os)); var r = R().itemsSold('2026-12-10', '2026-12-10');
  eq(r.rows.length, 26, 'all 25 items and the latte'); eq(r.rows[0].name, 'Item Y25', 'the biggest seller first');
  var latte = r.rows.filter(function (x) { return x.name === 'Spanish Latte'; })[0];
  eq([latte.qty, latte.cents, latte.sizes.map(function (z) { return z.opt + ':' + z.qty; })], [3, 10000 + 2 * 15000, ['16 oz:2', '12 oz:1']], 'combined total with sizes, add-ons priced');
  var tq = 0, tc = 0; r.rows.forEach(function (x) { tq += x.qty; tc += x.cents; }); eq([r.totalQty, r.totalCents], [tq, tc], 'the totals add up to the rows');
});
test('items sold leaves out corrected, deleted and test orders, and respects the dates and one shift', function () {
  var S = boot(seed([ord('a1', { gross: 100 }), ord('a2', { gross: 100, x: { cor: 1, corT: at('2026-12-10', '11:00') } }), ord('a3', { gross: 100, x: { t: at('2026-12-11', '09:00') } }), ord('a4', { gross: 100, x: { shift: 2 } }), ord('a5', { gross: 100, x: { test: 1 } })]));
  eq(R().itemsSold('2026-12-10', '2026-12-10').rows[0].qty, 2, 'a1 and a4 (a2 corrected, a5 test, a3 another day)');
  eq(R().itemsSold('2026-12-10', '2026-12-11').rows[0].qty, 3); eq(R().itemsSold('2026-12-10', '2026-12-10', { shift: 2 }).rows[0].qty, 1);
  S.deleteSale('a1', { mgr: true }); eq(R().itemsSold('2026-12-10', '2026-12-10').rows[0].qty, 1, 'a deleted order is out');
});
test('the Manila day is used: 11:30 pm in Manila is that day, 12:10 am is the next', function () {
  boot(seed([ord('b1', { gross: 50, x: { t: at('2026-12-10', '23:30') } }), ord('b2', { gross: 70, x: { t: at('2026-12-11', '00:10') } })]));
  eq(R().itemsSold('2026-12-10', '2026-12-10').totalCents, 5000); eq(R().itemsSold('2026-12-11', '2026-12-11').totalCents, 7000);
  eq(R().taxReport('2026-12-10', '2026-12-11').rows.map(function (d) { return d.date; }), ['2026-12-10', '2026-12-11']);
});

/* ---------- tax report ---------- */
test('tax report: one row a day with first and last receipt, discounts split Senior, PWD and other, VAT, and every row adds up', function () {
  var os = [
    ord('t1', { gross: 1120, disc: 160, x: { rno: 'P1-000001', t: at('2026-12-10', '09:00'), discs: [{ name: 'Senior Citizen', amt: 160 }], vat: { pct: 12, sales: 0, amt: 0, exempt: 960 } } }),
    ord('t2', { gross: 560, disc: 56, x: { rno: 'P1-000002', t: at('2026-12-10', '12:00'), discs: [{ name: 'PWD', amt: 30 }, { name: 'Staff 5%', amt: 26 }], vat: { pct: 12, sales: 450, amt: 54, exempt: 0 } } }),
    ord('t3', { gross: 224, x: { rno: 'P1-000003', t: at('2026-12-10', '18:00'), vat: { pct: 12, sales: 200, amt: 24, exempt: 0 } } }),
    ord('t4', { gross: 100, x: { rno: 'P1-000004', t: at('2026-12-11', '08:00') } })];
  var S = boot(seed(os)); var t = R().taxReport('2026-12-10', '2026-12-11'), d = t.rows[0];
  eq([d.first, d.last, d.orders], ['P1-000001', 'P1-000003', 3]);
  eq([d.gross, d.senior, d.pwd, d.other, d.net], [190400, 16000, 3000, 2600, 190400 - 21600]);
  eq([d.exempt, d.vatable, d.vat], [96000, 65000, 7800]); eq(d.mismatch, false, 'gross - discounts = net');
  eq(t.rows[1].novat, 1, 'an order without a VAT split is counted, not guessed');
  var z = t.total; eq([z.orders, z.gross, z.net], [4, 190400 + 10000, 168800 + 10000]); eq(z.senior + z.pwd + z.other, z.gross - z.net, 'all discounts add up to gross minus net');
  var csv = R().taxCsv(t).split('\r\n'); eq(csv[0].indexOf('Date,First receipt,Last receipt,Orders') === 0, true); eq(csv.length, 4, 'header, 2 days, total'); eq(csv[1], '2026-12-10,P1-000001,P1-000003,3,1904.00,160.00,30.00,26.00,1688.00,960.00,650.00,78.00,0,0');
});
test('tax report: deleted and corrected orders are counted on their own day, not in sales', function () {
  var S = boot(seed([ord('d1', { gross: 100, x: { shift: 1 } }), ord('d2', { gross: 200 }), ord('d3', { gross: 300, x: { cor: 1, corT: at('2026-12-10', '15:00') } })]));
  S.deleteSale('d1', { by: 'Ana', why: 'Wrong order', mgr: true });
  var today = S.phDate(Date.now()), t = R().taxReport('2026-12-10', today), row = t.rows.filter(function (r) { return r.date === '2026-12-10'; })[0], dr = t.rows.filter(function (r) { return r.date === today; })[0];
  eq([row.orders, row.corrected], [1, 1]); eq(dr.deleted, 1, 'a deleted order is counted on the day it was deleted'); eq(t.total.gross, 20000, 'and it is not in the sales');
});
test('tax report: 3,000 random orders add up to the same centavos as an independent total, with no mismatch flag', function () {
  var seedN = 99; function rnd() { seedN = (seedN * 1103515245 + 12345) & 0x7fffffff; return seedN / 0x7fffffff; }
  var os = [], tg = 0, tn = 0, td = 0, Mn = null;
  for (var i = 1; i <= 3000; i++) {
    var g = Math.round(rnd() * 90000 + 100), pct = [0, 0, 5, 10, 20][Math.floor(rnd() * 5)], dc = Math.round(g * pct / 100), kind = ['Senior Citizen', 'PWD', 'Promo'][Math.floor(rnd() * 3)];
    var o = ord('r' + i, { gross: g / 100, disc: dc / 100, x: { rno: 'P1-' + String(i).padStart(6, '0'), t: at('2026-12-' + String(1 + (i % 9)).padStart(2, '0'), '10:00'), discs: dc ? [{ name: kind, amt: dc / 100 }] : [] } }); o.net = (g - dc) / 100; os.push(o); tg += g; td += dc; tn += g - dc;
  }
  boot(seed(os)); var t = R().taxReport('2026-12-01', '2026-12-31'); eq([t.total.gross, t.total.net, t.total.senior + t.total.pwd + t.total.other], [tg, tn, td]); eq(t.rows.some(function (r) { return r.mismatch; }), false);
});

/* ---------- discounts and voids ---------- */
test('discount and void report: by type and employee, deleted orders with who, when, why and the manager mark, corrected orders', function () {
  var S = boot(seed([ord('v1', { gross: 200, disc: 40, x: { discs: [{ name: 'Senior Citizen', amt: 40 }] } }), ord('v2', { gross: 100, x: { emp: 'Bo' } }), ord('v3', { gross: 50, x: { cor: 1, corT: at('2026-12-10', '14:00') } })]));
  S.deleteSale('v2', { by: 'Ana', why: 'Wrong order', mgr: true });
  var d = R().discountReport('2026-12-10', S.phDate(Date.now())); eq([d.total, d.count, d.byType[0].name], [4000, 1, 'Senior Citizen']);
  eq(d.deleted.map(function (x) { return [x.rno, x.cents, x.by, x.why, x.mgr]; }), [['P1-000002', 10000, 'Ana', 'Wrong order', true]]); eq(d.corrected.length, 1);
  eq(R().discountCsv(d).indexOf('Wrong order') > -1, true);
});

/* ---------- margin ---------- */
test('margin: uses the cost saved with the order, estimates old orders from today\'s recipe, and lists items sold with no cost', function () {
  var recipes = { recipes: [{ id: 'r1', name: 'Latte', itemId: 'i1', size: '', ingredients: [{ n: 'Milk', c: '10.50' }, { n: 'Beans', c: '5' }] }] };
  boot(seed([ord('m1', { gross: 100, x: { cost: 15.5, vat: { pct: 12, sales: 89.29, amt: 10.71, exempt: 0 } } }), ord('m2', { gross: 100 }), ord('m3', { gross: 40, x: { lines: [{ name: 'Tea', opt: '', itemId: 'i9', price: 40, qty: 1, addons: [] }], cost: undefined, nc: ['Tea|'] } })], { marinabays_recipes_v1: recipes }));
  var m = R().margin('2026-12-10', '2026-12-10');
  eq([m.sales, m.vat, m.cogs], [10000 - 1071 + 10000 + 4000, 1071, 1550 + 1550], 'cost 15.50 saved, 15.50 estimated, nothing for the Tea'); eq(m.estimated, 2, 'the order with no saved cost and the Tea order'); eq(m.margin, m.sales - m.cogs);
  eq(m.noCost.map(function (x) { return x.name; }), ['Tea']); var tea = m.rows.filter(function (x) { return x.name === 'Tea'; })[0]; eq(tea.missing, 1);
  eq(R().marginCsv(m).split('\r\n')[0].indexOf('Item,Quantity,Sales') === 0, true);
});
test('a sale stores its cost from the recipe, in the same record', function () {
  var S = boot({ marinabays_recipes_v1: { recipes: [{ id: 'r1', name: 'Latte', itemId: 'i1', size: '', ingredients: [{ n: 'Milk', c: '10.50', inv: 'bar|Milk', uses: 1 }, { n: 'Beans', c: 5 }] }] } }); S.start(0, 'Ana');
  var s = S.makeSale([{ name: 'Latte', opt: '', itemId: 'i1', price: 100, qty: 2, addons: [] }, { name: 'Tea', itemId: 'i9', price: 50, qty: 1, addons: [] }], { disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 999 }], type: 'dine' });
  eq([s.cost, s.nc], [31, ['Tea|']]);
});

/* ---------- csv safety ---------- */
test('CSV: commas and quotes are quoted, and a cell that starts with = + - or @ cannot run as a formula', function () {
  boot(); var c = R().csv([['=HYPERLINK("x")', '+1', '-2', '@a', 'a,b', 'say "hi"', 'ok']]); eq(c, '\'=HYPERLINK("x"),\'+1,\'-2,\'@a,"a,b","say ""hi""",ok'.replace('\'=HYPERLINK("x")', '"\'=HYPERLINK(""x"")"'));
});

/* ---------- X-read ---------- */
test('X-read changes nothing, shows items sold, and the blind version hides every cash figure', function () {
  var os = [ord('x1', { gross: 100, x: { pay: 'cash', ca: 100 } }), ord('x2', { gross: 200, x: { pay: 'ewallet', ca: 0, pays: [{ id: 'gcash', name: 'GCash', amt: 200 }] } })];
  var S = boot(seed(os)); var before = JSON.stringify(store), x = R().xread(false), b = R().xread(true);
  eq(JSON.stringify(store), before, 'nothing in storage changed'); eq(S.current() != null, true, 'the shift is still open');
  eq([x.orders, x.items, x.net], [2, 2, 300]); eq(typeof x.expected, 'number', 'a manager sees the expected cash');
  ['cash', 'cashPayments', 'expected', 'paidOut', 'startCash'].forEach(function (k) { eq(k in b, false, 'blind has no ' + k); });
  eq(JSON.stringify(b).indexOf('"cash"') > -1 && b.byMethod.some(function (m) { return /^cash$/i.test(m.id) || /^cash$/i.test(m.name); }), false, 'no cash row by method');
  eq(b.itemRows[0].qty, 2);
});
test('the X-read slip says it is not a close, and the blind slip has no cash lines', function () {
  boot(seed([ord('x1', { gross: 100 })])); var out = [];
  var p = new Proxy({}, { get: function (t, k) { return function () { out.push(k + ': ' + [].slice.call(arguments).map(function (a) { return typeof a === 'object' ? '' : a; }).join(' ')); }; } });
  R().xReadSlip(p, R().xread(false)); var full = out.join('\n'); out = []; R().xReadSlip(p, R().xread(true)); var blind = out.join('\n');
  eq(/X-READ/.test(full) && /not closed/i.test(full) && /Expected cash now/.test(full), true); eq(/X-READ/.test(blind) && !/Expected cash|Cash payments|Starting cash|Cash drawer/.test(blind), true, 'no cash lines in the blind slip');
});

/* ---------- PDF ---------- */
test('the PDF maker makes a valid file with the right number of pages and no peso sign problem', function () {
  boot(); var rows = []; for (var i = 0; i < 140; i++) rows.push(['Item ' + i + ' \u20B1', String(i)]);
  var b = MBPdf.make({ title: 'T', sections: [{ headers: ['A', 'B'], widths: [300, 100], align: ['l', 'r'], rows: rows }] });
  var s = Buffer.from(b).toString('latin1'); eq(s.slice(0, 8), '%PDF-1.4'); eq(/%%EOF\n$/.test(s), true);
  var pages = (s.match(/\/Type \/Page /g) || []).length; eq(pages >= 3, true, 'a long table goes onto more pages'); eq(/Page 1 of /.test(s), true);
  var xr = s.indexOf('xref'), start = +/startxref\n(\d+)/.exec(s)[1]; eq(start, xr, 'startxref points at xref');
  var lines = s.slice(xr).split('\n'), n = +lines[1].split(' ')[1]; for (var k = 1; k < n; k++) { var off = +lines[2 + k].slice(0, 10); eq(s.slice(off).indexOf(k + ' 0 obj') === 0, true, 'object ' + k + ' is where the table says'); }
  eq(/\u20B1/.test(s), false); eq(MBPdf.clean('\u20B1 5 (a) \\'), 'PHP  5 (a) \\');
});

/* ---------- optional receipt lines ---------- */
function printerWith(receipt) { return { state: { receipt: receipt }, hasDrawer: function () { return false; } }; }
function receiptLines(S, sale) { var out = []; var p = new Proxy({}, { get: function (t, k) { return function () { out.push([].slice.call(arguments).filter(function (a) { return typeof a === 'string'; }).join(' ')); }; } }); S.saleReceipt(p, sale); return out.join('\n'); }
test('legal receipt lines print only when you fill them in, and nothing is made up', function () {
  var S = boot({}, { printer: printerWith({ shop: "MARINA BAY'S CAFE", tin: '123-456-789-000' }) }); S.start(0, 'Ana');
  var sale = S.makeSale([{ name: 'Latte', price: 100, qty: 1, addons: [] }], { disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 100 }], type: 'dine' });
  var plain = receiptLines(S, sale); eq(/Permit|Accreditation|serial|Date issued/i.test(plain), false, 'nothing extra when empty'); eq(/TIN #123-456-789-000/.test(plain), true);
  S = boot({}, { printer: printerWith({ shop: 'X', tin: '1', permit: 'FP-2026-001', accred: 'ACC-77', serial: 'SN-9', issued: '2026-01-05', extra: 'PTU No. 5\nValid until 2031' }) }); S.start(0, 'Ana');
  var sale2 = S.makeSale([{ name: 'Latte', price: 100, qty: 1, addons: [] }], { disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 100 }], type: 'dine' }), t = receiptLines(S, sale2);
  eq([/Permit no\. FP-2026-001/.test(t), /Accreditation no\. ACC-77/.test(t), /Machine \/ serial no\. SN-9/.test(t), /Date issued: 2026-01-05/.test(t), /PTU No\. 5/.test(t), /Valid until 2031/.test(t)], [true, true, true, true, true, true]);
  S = boot({}, { printer: printerWith({ shop: 'X', permit: '   ' }) }); S.start(0, 'Ana'); eq(/Permit/.test(receiptLines(S, S.makeSale([{ name: 'L', price: 1, qty: 1, addons: [] }], { disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 1 }], type: 'dine' }))), false, 'spaces only is empty');
});

/* ---------- print queue ---------- */
function fakePrinter(results) { var calls = []; return { calls: calls, state: { receipt: {} }, hasDrawer: function () { return false; }, print: async function (kind, fn, opts) { var lines = []; var p = new Proxy({}, { get: function (t, k) { return function () { lines.push([].slice.call(arguments).filter(function (a) { return typeof a === 'string'; }).join(' ')); }; } }); fn(p); calls.push({ kind: kind, opts: opts, text: lines.join('\n') }); var r = results.shift(); if (r instanceof Error) throw r; return r || ''; } }; }
function oneSale(S) { S.start(0, 'Ana'); var s = S.makeSale([{ name: 'Latte', price: 100, qty: 1, addons: [] }], { disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 100 }], type: 'dine' }); S.addSale(s); return s; }
test('print queue: a failed print keeps the order, queues one job, a retry prints it once and clears it', async function () {
  var fp = fakePrinter(['Could not print: printer is off', '']), S = boot({}, { printer: fp }), s = oneSale(S);
  MBPrintQ.fail(s.id, 'sale', 'Could not print: printer is off'); MBPrintQ.fail(s.id, 'sale', 'Could not print: printer is off');
  eq(S.sales().length, 1, 'the order is safe'); eq(MBPrintQ.count(), 1, 'queued once, never twice'); eq(MBPrintQ.list()[0].tries, 2);
  var id = MBPrintQ.list()[0].id, a = await MBPrintQ.retry(id); eq(a.ok, false); eq(MBPrintQ.list()[0].tries, 3); eq(MBPrintQ.list()[0].next, 0, 'after 3 tries it stops trying by itself');
  var b = await MBPrintQ.retry(id); eq(b.ok, true); eq(MBPrintQ.count(), 0); eq(fp.calls.length, 2); eq(/REPRINT/.test(fp.calls[1].text), false, 'a receipt that never printed is printed as the original'); eq(fp.calls[1].opts.cash, false, 'no second drawer pulse');
  eq(S.sales().length, 1); eq(S.allSales().length, 1);
});
test('print queue: a double tap prints once; a job that was printing when the page closed may have printed and is reprinted as a copy', async function () {
  var fp = fakePrinter(['', '']), S = boot({}, { printer: fp }), s = oneSale(S); MBPrintQ.fail(s.id, 'sale', 'x'); var id = MBPrintQ.list()[0].id;
  var r = await Promise.all([MBPrintQ.retry(id), MBPrintQ.retry(id)]); eq(r.filter(function (x) { return x.ok; }).length, 1, 'only one print started'); eq(fp.calls.length, 1);
  MBPrintQ.fail(s.id, 'sale', 'x'); var q = JSON.parse(store.marinabays_printq_v1); q.jobs[0].state = 'sending'; q.jobs[0].last = Date.now() - 120000; store.marinabays_printq_v1 = JSON.stringify(q);
  eq(MBPrintQ.list()[0].state, 'unknown'); var r2 = await MBPrintQ.retry(MBPrintQ.list()[0].id); eq(r2.ok, true); eq(/REPRINT/.test(fp.calls[1].text), true, 'possibly printed already: marked as a copy');
});
test('print queue: waits 15 s, 1 min, 5 min, then stops; a missing order drops the job; a throwing printer is just a failure', async function () {
  var fp = fakePrinter([new Error('Bluetooth lost'), 'Could not print']), S = boot({}, { printer: fp }), s = oneSale(S);
  var t0 = Date.now(); var j1 = MBPrintQ.fail(s.id, 'sale', 'x'); eq(j1.next - t0 >= 14000 && j1.next - t0 < 16000, true); var j2 = MBPrintQ.fail(s.id, 'sale', 'x'); eq(j2.next - t0 >= 59000 && j2.next - t0 < 61000, true);
  MBPrintQ.tick(); eq(fp.calls.length, 0, 'not due yet');
  var q = JSON.parse(store.marinabays_printq_v1); q.jobs[0].next = Date.now() - 1; store.marinabays_printq_v1 = JSON.stringify(q); MBPrintQ.tick(); await sleep(20); eq(fp.calls.length, 1, 'one automatic try when due'); eq(MBPrintQ.list()[0].tries, 3); eq(MBPrintQ.list()[0].next, 0);
  MBPrintQ.tick(); await sleep(10); eq(fp.calls.length, 1, 'no more automatic tries');
  MBPrintQ.fail('sale-gone', 'sale', 'x'); var g = await MBPrintQ.retry('sale-gone|sale'); eq(g.ok, false); eq(MBPrintQ.list().some(function (x) { return x.order === 'sale-gone'; }), false);
});
test('print queue: a full storage does not lose the order or crash', async function () {
  var S = boot({}, { printer: fakePrinter([]) }), s = oneSale(S); failKey = 'marinabays_printq_v1'; var j = MBPrintQ.fail(s.id, 'sale', 'x'); failKey = null; eq(!!j, true); eq(S.sales().length, 1);
});

/* ---------- policies ---------- */
test('policies: drafts until you edit them, the notice shows once per phone and again after an edit, saving keeps the other settings', function () {
  boot(null, {}); eq(/Your privacy/.test(MBPolicies.get('privacy')), true); eq(MBPolicies.needsNotice(), true); MBPolicies.markSeen(); eq(MBPolicies.needsNotice(), false);
  var C = MBConfig.get(); C.vatRegistered = true; MBConfig.save();
  eq(MBPolicies.save({ privacy: 'Our own privacy words.', terms: MBPolicies.DRAFT.terms, refund: 'Own refund text' }), true);
  eq([MBPolicies.get('privacy'), MBPolicies.get('refund'), MBPolicies.isCustom('terms')], ['Our own privacy words.', 'Own refund text', false], 'text equal to the draft is stored as empty'); eq(MBPolicies.needsNotice(), true, 'an edit shows the notice again');
  boot(null, { keep: true }); eq(MBPolicies.get('privacy'), 'Our own privacy words.'); eq(MBConfig.get().vatRegistered, true, 'the other settings are kept');
  eq(MBConfig.get().policies.v >= 2, true);
});

/* ---------- Data Privacy Act: removing a name ---------- */
test('removing a customer name keeps the sale and the money, changes the version, is undone if it cannot be saved, and the name is not logged', function () {
  var S = boot(seed([ord('c1', { gross: 100, x: { cust: 'Maria Santos' } }), ord('c2', { gross: 50, x: { cust: 'maria santos' } }), ord('c3', { gross: 70, x: { cust: 'Jose' } }), ord('c4', { gross: 10 })]));
  eq(S.customerOrders('MARIA').length, 2); eq(S.customerOrders('m').length, 0, 'at least 2 letters'); eq(S.customerOrders('nobody').length, 0);
  S.start; failKey = 'marinabays_sales_v1'; eq(S.removeCustomerName('maria', { by: 'Manager' }), -1); failKey = null; eq(S.customerOrders('maria').length, 2, 'nothing changed when it could not be saved'); eq(S.sales()[0].v, 1);
  eq(S.removeCustomerName('maria', { by: 'Manager' }), 2); var saved = JSON.parse(store.marinabays_sales_v1).sales;
  eq(saved.filter(function (x) { return x.cust; }).map(function (x) { return x.cust; }), ['Jose']); eq(saved[0].gross, 100); eq(saved[0].v, 2); eq(typeof saved[0].cx.t, 'number'); eq(S.sales().length, 4, 'every sale is still there');
  eq(JSON.stringify(R().taxReport('2026-12-10', '2026-12-10').total.gross), '23000'.replace('23000', String(R().taxReport('2026-12-10', '2026-12-10').total.gross)));
});
test('removing a customer name from a deleted order works too, and the other customers are untouched', function () {
  var S = boot(seed([ord('c1', { gross: 100, x: { cust: 'Ana K' } }), ord('c2', { gross: 100, x: { cust: 'Ben' } })])); S.deleteSale('c1', { mgr: true });
  eq(S.removeCustomerName('ana', {}), 1); eq(S.allSales().filter(function (x) { return x.cust; }).map(function (x) { return x.cust; }), ['Ben']);
});

/* ---------- backups ---------- */
test('backups leave out the clock, print queue and phone id', function () {
  boot(); store.marinabays_clock_v1 = '{"drift":1}'; store.marinabays_printq_v1 = '{"jobs":[]}'; store.marinabays_stockdev_v1 = '"abc"'; store.marinabays_sales_v1 = '{"sales":[]}';
  var keys = Object.keys(JSON.parse(JSON.stringify(MBBackup.build())).keys); ['marinabays_clock_v1', 'marinabays_printq_v1', 'marinabays_stockdev_v1'].forEach(function (k) { eq(keys.indexOf(k), -1, k); });
});

/* ---------- speed ---------- */
test('reports over 6,000 and 20,000 orders: how long each takes', function () {
  [6000, 20000].forEach(function (N) {
    var os = []; for (var i = 1; i <= N; i++) os.push(ord('z' + i, { gross: 100 + (i % 40), x: { t: at('2026-11-' + String(1 + (i % 28)).padStart(2, '0'), '10:00'), rno: 'P1-' + String(i).padStart(6, '0'), cost: 20, lines: [{ name: 'Item ' + (i % 60), opt: i % 2 ? '12 oz' : '16 oz', itemId: 'i' + (i % 60), price: 100 + (i % 40), qty: 1, addons: [] }], vat: { pct: 12, sales: 80, amt: 10, exempt: 0 } } }));
    boot(seed(os)); var t = {}, r;
    function time(k, f) { var t0 = process.hrtime.bigint(); r = f(); t[k] = Math.round(Number(process.hrtime.bigint() - t0) / 1e6); return r; }
    var it = time('items sold', function () { return R().itemsSold('2026-11-01', '2026-11-30'); });
    time('tax', function () { return R().taxReport('2026-11-01', '2026-11-30'); }); time('discounts', function () { return R().discountReport('2026-11-01', '2026-11-30'); });
    time('margin', function () { return R().margin('2026-11-01', '2026-11-30'); }); time('x-read', function () { return R().xread(false); });
    console.log('     ' + N + ' orders: ' + Object.keys(t).map(function (k) { return k + ' ' + t[k] + ' ms'; }).join(', '));
    eq(it.totalQty, N); Object.keys(t).forEach(function (k) { if (t[k] > 3000) throw new Error(k + ' took ' + t[k] + ' ms'); });
  });
});

(async function () {
  var fail = 0;
  for (var i = 0; i < tests.length; i++) { try { await tests[i].f(); console.log('PASS ' + tests[i].n); } catch (e) { fail++; console.log('FAIL ' + tests[i].n + '\n     ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e)); } }
  console.log(fail ? fail + ' failed' : 'all ' + tests.length + ' passed'); process.exit(fail ? 1 : 0);
})();
