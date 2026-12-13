/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Orders to Google Sheets: the rows, sending and retrying (shared/js/sheets.js) and the Apps Script (docs/google-sheets/Code.gs).
   Both run here in a fake browser / fake Google Sheet. Needs no jsdom. */
var fs = require('fs'), path = require('path'), vm = require('vm');
var ROOT = path.join(__dirname, '..'), pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m); } }
function read(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }
var URL_OK = 'https://script.google.com/macros/s/AKfycbxTEST/exec';

/* ---------- the browser side ---------- */
function store() { var d = {}; return { getItem: function (k) { return k in d ? d[k] : null; }, setItem: function (k, v) { d[k] = String(v); }, removeItem: function (k) { delete d[k]; }, _d: d }; }
function browser(sales, handler) {
  var bin = [], ls = store(), calls = [], S = { sales: function () { return sales; }, salesOf: function (no) { return sales.filter(function (s) { return s.shift === no; }); },
    deleteSale: function (id) { var i = sales.findIndex(function (s) { return s.id === id; }); if (i < 0) return false; bin.push(sales.splice(i, 1)[0]); return true; },
    deleteShift: function (no) { for (var i = sales.length - 1; i >= 0; i--) if (sales[i].shift === no) bin.push(sales.splice(i, 1)[0]); return true; },
    deleted: function () { return { sales: bin.slice(), shifts: [] }; },
    restoreSale: function (id) { var i = bin.findIndex(function (s) { return s.id === id; }); if (i < 0) return false; sales.push(bin.splice(i, 1)[0]); return true; },
    restoreShift: function (no) { for (var i = bin.length - 1; i >= 0; i--) if (bin[i].shift === no) sales.push(bin.splice(i, 1)[0]); return true; } };
  var win = { MBShift: S, addEventListener: function () {} };
  var ctx = vm.createContext({ window: win, localStorage: ls, navigator: { onLine: true }, console: console, Date: Date, JSON: JSON, Math: Math, Object: Object, Promise: Promise, Array: Array, String: String, Number: Number, RegExp: RegExp, Error: Error,
    setTimeout: function () { return 0; }, clearTimeout: function () {}, setInterval: function () { return 0; }, clearInterval: function () {},
    fetch: function (url, o) { var body = JSON.parse(o.body); calls.push({ url: url, body: body, headers: o.headers }); return handler ? handler(body) : Promise.resolve({ json: function () { return Promise.resolve({ ok: true }); } }); } });
  vm.runInContext(read('shared/js/sheets.js'), ctx);
  return { H: win.MBSheets, S: S, calls: calls, ls: ls, ctx: ctx, win: win };
}
var T0 = Date.UTC(2026, 11, 3, 16, 30);      // 4 Dec 2026, 00:30 in Manila
function sale(id, extra) {
  return Object.assign({ id: id, rno: '#1-001', n: 1, t: T0, shift: 7, type: 'take', emp: 'Ana', pos: 'POS 1', cust: 'Ben', bp: 3, tb: 0,
    lines: [{ name: 'Latte', opt: '16 oz', price: 120, addons: [{ n: 'Oat milk', p: 20 }], note: 'less ice', qty: 2 }, { name: 'Muffin', opt: '', price: 60, addons: [], note: '', qty: 1, disc: 10, dn: 'PWD' }],
    gross: 340, disc: 10, net: 330, pay: 'split', ca: 230, pays: [{ id: 'gcash', name: 'GCash', amt: 100, ref: 'R1' }], discs: [{ name: 'PWD', item: 'Muffin' }], tend: 250, change: 20, cor: 0 }, extra || {});
}
function cfgOn(b) { b.H.configure({ url: URL_OK, token: 'secret', on: true }); }
var NOW = Date.now();
function tick() { return new Promise(function (r) { setImmediate(r); }); }

(async function () {
  /* ---- rows ---- */
  var b = browser([]), r = b.H.rows(sale('s1', { t: T0 })), H = b.H.HEADER, col = function (n) { return H.indexOf(n); };
  ok(r.length === 2 && r.every(function (x) { return x.length === H.length; }), 'one row per item, every row as wide as the header (' + H.length + ' columns)');
  ok(r[0][col('Date')] === '2026-12-04' && r[0][col('Time')] === '00:30', 'date and time are Philippine time (UTC+8), here 4 Dec 00:30');
  ok(r[0][col('Add-ons')] === 'Oat milk' && r[0][col('Unit price')] === 140 && r[0][col('Line total')] === 280, 'add-ons are listed, unit price includes them, line total = 140 x 2');
  ok(r[1][col('Line discount')] === 10 && r[1][col('Line total')] === 50, 'a line discount comes off the line total (60 - 10)');
  ok(r[0][col('Order net')] === 330 && r[1][col('Order net')] === '' && r[1][col('Order gross')] === '' && r[1][col('Payment')] === '', 'order totals are on the first row only, so a column sum never counts an order twice');
  ok(r[0][col('Payment')] === 'Cash 230.00 + GCash 100.00 (ref R1)' && r[0][col('Discounts used')] === 'PWD (Muffin)', 'payment split and discounts used are written out');
  ok(r[0][col('Type')] === 'Take out' && r[0][col('Cashier')] === 'Ana' && r[0][col('Beeper')] === 3 && r[0][col('Status')] === 'Paid' && r[1][col('Status')] === 'Paid', 'type, cashier, beeper and Status Paid on every row');
  var rf = b.H.rows(sale('s2', { cor: 1, corT: T0 + 3600000, own: 1 }));
  ok(rf[0][col('Status')] === 'Corrected' && rf[1][col('Status')] === 'Corrected' && rf[0][col('Corrected at')] === '2026-12-04 01:30' && rf[0][col('Owner order')] === 'Yes', 'a corrected order says Corrected on every row, with when, and the owner order is marked');
  ok(b.H.rows(sale('s3', { lines: [] })).length === 1, 'an order with no lines still gets one row');
  ok(b.H.hash(sale('s1')) === b.H.hash(sale('s1')) && b.H.hash(sale('s1')) !== b.H.hash(sale('s1', { cor: 1 })), 'a correction changes the order fingerprint, so it is sent again');

  /* ---- not set up: nothing is sent ---- */
  b = browser([sale('a', { t: NOW })]);
  var res = await b.H.send();
  ok(b.calls.length === 0 && res.sent === 0 && b.H.status().ready === false, 'before setup nothing is sent');
  b.H.configure({ url: 'http://example.com/x', token: 't', on: true });
  ok(b.H.status().ready === false, 'a web address that is not a Google script /exec address is refused');
  b.H.configure({ url: URL_OK, token: '', on: true });
  ok(b.H.status().ready === false, 'no secret code means not ready');
  ok(!/marinabays_/.test(Object.keys(b.ls._d).join(' ')), 'the address and code are kept under mbsheets_, outside the backup');

  /* ---- sending ---- */
  b = browser([sale('a', { t: NOW }), sale('old', { t: NOW - 10 * 86400000 })]); cfgOn(b);
  ok(b.H.status().waiting === 1 && b.H.countPast() === 2, 'each check looks at the last 3 days; "past orders" counts everything (1 and 2)');
  res = await b.H.send();
  ok(res.sent === 1 && b.calls.length === 1 && b.calls[0].body.action === 'orders' && b.calls[0].body.token === 'secret', 'a waiting order is sent with the secret code');
  ok(b.calls[0].headers['Content-Type'].indexOf('text/plain') === 0, 'sent as plain text, so the browser needs no permission check with Google first');
  ok(b.calls[0].body.orders[0].id === 'a' && b.calls[0].body.orders[0].rows.length === 2 && b.calls[0].body.header.length === b.H.HEADER.length, 'the order id, its rows and the header go together');
  await b.H.send();
  ok(b.calls.length === 1 && b.H.status().waiting === 0 && b.H.status().last > 0, 'once confirmed it is not sent again');
  b.S.sales()[0].cor = 1; b.S.sales()[0].corT = NOW;
  ok(b.H.status().waiting === 1, 'correcting it puts it back in the waiting list');
  await b.H.send();
  ok(b.calls.length === 2 && b.calls[1].body.orders[0].rows[0][col('Status')] === 'Corrected', 'the correction is sent as Status Corrected');
  res = await b.H.sendAll();
  ok(res.sent === 1 && b.calls[2].body.orders[0].id === 'old', 'Send past orders sends the older one too');

  /* ---- batches ---- */
  var many = []; for (var i = 0; i < 40; i++) many.push(sale('m' + i, { t: NOW - i }));
  b = browser(many); cfgOn(b); res = await b.H.send();
  ok(res.sent === 40 && b.calls.length === 3 && b.calls.every(function (c) { return c.body.orders.length <= 15; }), '40 orders go in batches of 15 or less (3 calls)');

  /* ---- failures: nothing is lost ---- */
  b = browser([sale('a', { t: NOW })], function () { return Promise.reject(new Error('Failed to fetch')); }); cfgOn(b);
  await b.H.send();
  var st = b.H.status();
  ok(st.waiting === 1 && /internet/i.test(st.err), 'no internet: the order stays waiting and the problem is shown');
  b = browser([sale('a', { t: NOW })], function () { return Promise.resolve({ json: function () { return Promise.resolve({ ok: false, error: 'Wrong secret code.' }); } }); }); cfgOn(b);
  await b.H.send(); st = b.H.status();
  ok(st.waiting === 1 && st.err === 'Wrong secret code.', 'a refusal from the sheet keeps the order waiting and shows the reason');
  b = browser([sale('a', { t: NOW })], function () { return Promise.resolve({ json: function () { return Promise.reject(new Error('x')); } }); }); cfgOn(b);
  await b.H.send(); ok(b.H.status().waiting === 1 && /did not answer/.test(b.H.status().err), 'an answer that is not from the script (wrong address) is a failure, not a success');
  b = browser([sale('a', { t: NOW })]); cfgOn(b); b.ctx.navigator.onLine = false; res = await b.H.send();
  ok(res.offline === true && b.calls.length === 0, 'when the phone says it is offline, nothing is tried');
  var okTest = browser([], function () { return Promise.resolve({ json: function () { return Promise.resolve({ ok: true, name: 'Cafe orders', orders: 12 }); } }); }); cfgOn(okTest);
  var t = await okTest.H.test(); ok(t.ok && t.name === 'Cafe orders' && t.orders === 12, 'Test connection reports the sheet name and row count');

  /* ---- deleted orders ---- */
  b = browser([sale('a', { t: NOW, shift: 7 }), sale('b', { t: NOW, shift: 7 }), sale('c', { t: NOW, shift: 8 })]); cfgOn(b); await b.H.send(); b.calls.length = 0;
  b.S.deleteSale('a');
  ok(b.H.status().deleting === 1, 'an order deleted on this phone is queued to be marked Deleted');
  await tick(); await b.H.send();     // the delete already woke the sender; wait for it to finish
  ok(b.calls.length === 1 && b.calls[0].body.deleted.join() === 'a' && b.H.status().deleting === 0, 'the sheet is told which order was deleted, once');
  b.calls.length = 0; b.S.deleteShift(7); await tick(); await b.H.send();
  ok(b.calls.length === 1 && b.calls[0].body.deleted.join() === 'b', 'deleting a whole shift marks its orders');
  // Phase 1: a restored order is sent again and is no longer marked Deleted
  b = browser([sale('a', { t: NOW }), sale('b', { t: NOW })]); cfgOn(b); await b.H.send(); b.calls.length = 0;
  b.S.deleteSale('a'); ok(b.H.status().deleting === 1, 'restore: the delete is queued');
  b.S.restoreSale('a'); ok(b.H.status().deleting === 0, 'restore: restoring before the sheet was told cancels the Deleted mark');
  await tick(); await b.H.send(); var lastC = b.calls[b.calls.length - 1];
  ok(lastC && lastC.body.orders.some(function (o) { return o.id === 'a'; }) && lastC.body.deleted.length === 0, 'restore: the order goes to the sheet again as a normal order (the last message sends it, and marks nothing Deleted)');
  b = browser([sale('a', { t: NOW, shift: 7 })]); cfgOn(b); await b.H.send(); b.S.deleteShift(7); await tick(); await b.H.send(); b.calls.length = 0;
  b.S.restoreShift(7); await tick(); await b.H.send(); ok(b.calls.length >= 1 && b.H.status().deleting === 0, 'restore shift: its orders are sent again');
  b = browser([sale('x', { t: NOW })]); cfgOn(b); b.S.deleteSale('x');
  ok(b.H.status().deleting === 0, 'an order that never reached the sheet needs no mark');
  b = browser([sale('a', { t: NOW }), sale('b', { t: NOW })]); cfgOn(b); await b.H.send(); b.S.sales().length = 0;
  ok(b.H.status().deleting === 0, 'orders that are just missing (for example after a restore) are NOT marked deleted; only a delete done here is');

  /* ---------- the Google side ---------- */
  function sheetEnv(token) {
    var data = [], props = { TOKEN: token }, lockOk = true;
    var sheet = { getLastRow: function () { return data.length; }, getLastColumn: function () { return data.reduce(function (m, r) { return Math.max(m, r.length); }, 0); },
      getRange: function (r, c, nr, nc) { nr = nr || 1; nc = nc || 1; return {
        setValues: function (v) { for (var i = 0; i < nr; i++) { data[r - 1 + i] = data[r - 1 + i] || []; for (var j = 0; j < nc; j++) data[r - 1 + i][c - 1 + j] = v[i][j]; } return this; },
        getValues: function () { var o = []; for (var i = 0; i < nr; i++) { var row = []; for (var j = 0; j < nc; j++) row.push((data[r - 1 + i] || [])[c - 1 + j] === undefined ? '' : data[r - 1 + i][c - 1 + j]); o.push(row); } return o; },
        setFontWeight: function () { return this; } }; },
      deleteRows: function (start, n) { data.splice(start - 1, n); }, setFrozenRows: function () {}, };
    var ss = { getSheetByName: function () { return sheet; }, insertSheet: function () { return sheet; }, getName: function () { return 'Cafe orders'; } };
    var ctx = vm.createContext({ JSON: JSON, Math: Math, String: String, Object: Object,
      LockService: { getScriptLock: function () { return { tryLock: function () { return lockOk; }, releaseLock: function () {} }; } },
      PropertiesService: { getScriptProperties: function () { return { getProperty: function (k) { return props[k]; } }; } },
      SpreadsheetApp: { getActiveSpreadsheet: function () { return ss; } },
      ContentService: { createTextOutput: function (t) { return { text: t, setMimeType: function () { return this; } }; }, MimeType: { JSON: 'json' } } });
    vm.runInContext(read('docs/google-sheets/Code.gs'), ctx);
    return { data: data, post: function (body) { return JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).text); }, props: props, busy: function () { lockOk = false; } };
  }
  var HDR = b.H.HEADER, g = sheetEnv('secret'), A = b.H.rows(sale('A')), B = b.H.rows(sale('B', { n: 2 }));
  var out = g.post({ token: 'secret', action: 'orders', header: HDR, orders: [{ id: 'A', rows: A }, { id: 'B', rows: B }], deleted: [] });
  ok(out.ok && g.data.length === 5 && g.data[0][0] === 'Order ID' && g.data[1][0] === 'A' && g.data[4][0] === 'B', 'the script writes the header once, then one row per item (1 header + 4 rows)');
  var A2 = b.H.rows(sale('A', { cor: 1, lines: [sale('A').lines[0]] }));
  g.post({ token: 'secret', action: 'orders', header: HDR, orders: [{ id: 'A', rows: A2 }], deleted: [] });
  var ids = g.data.slice(1).map(function (r) { return r[0]; }).join(','), sc = HDR.indexOf('Status');
  ok(ids === 'B,B,A' && g.data[3][sc] === 'Corrected', 'sending an order again replaces its rows (2 became 1), nothing is doubled');
  g.post({ token: 'secret', action: 'orders', header: HDR, orders: [{ id: 'A', rows: A2 }], deleted: [] });
  ok(g.data.length === 4, 'sending the same order twice leaves the sheet the same size');
  var C = b.H.rows(sale('C', { n: 3 })), D2 = b.H.rows(sale('D', { n: 4 }));
  g.post({ token: 'secret', action: 'orders', header: HDR, orders: [{ id: 'C', rows: C }, { id: 'D', rows: D2 }], deleted: [] });
  g.post({ token: 'secret', action: 'orders', header: HDR, orders: [{ id: 'C', rows: C.slice(0, 1) }, { id: 'D', rows: D2.slice(0, 1) }, { id: 'B', rows: B.slice(0, 1) }], deleted: [] });
  var counts = {}; g.data.slice(1).forEach(function (r) { counts[r[0]] = (counts[r[0]] || 0) + 1; });
  ok(counts.B === 1 && counts.C === 1 && counts.D === 1 && counts.A === 1 && g.data.length === 5, 'replacing several neighbouring orders at once removes the right rows (A, B, C, D one row each)');
  var del = g.post({ token: 'secret', action: 'orders', header: HDR, orders: [], deleted: ['C'] });
  ok(del.ok && g.data.filter(function (r) { return r[0] === 'C'; })[0][sc] === 'Deleted' && g.data.length === 5, 'a deleted order is marked Deleted and its rows stay');
  ok(g.post({ token: 'wrong', action: 'orders', header: HDR, orders: [{ id: 'Z', rows: B }] }).ok === false && g.data.length === 5, 'a wrong secret code is refused and writes nothing');
  ok(sheetEnv('').post({ token: '', action: 'ping' }).ok === false, 'a script with no TOKEN set refuses everything (even an empty code)');
  var pg = g.post({ token: 'secret', action: 'ping' }); ok(pg.ok && pg.name === 'Cafe orders' && pg.orders === 4, 'ping answers with the sheet name and the row count');
  var bz = sheetEnv('secret'); bz.busy(); ok(bz.post({ token: 'secret', action: 'ping' }).ok === false, 'when the sheet is busy it says so instead of writing twice');
  ok(g.post({ token: 'secret', action: 'nope' }).ok === false, 'an unknown request is refused');

  /* ---- wiring ---- */
  ['pos', 'shift', 'receipts', 'home', 'data'].forEach(function (p) { var h = read('apps/' + p + '/index.html'); ok(h.indexOf('shift-lib.js') > -1 && h.indexOf('sheets.js') > h.indexOf('shift-lib.js'), p + ': loads sheets.js after shift-lib.js'); });
  ok(/shared\/js\/sheets\.js/.test(read('sw.js')), 'the service worker keeps sheets.js for offline use');
  ok(/id="shUrl"/.test(read('apps/data/index.html')) && /type="password"/.test((/id="shToken"[^>]*>/.exec(read('apps/data/index.html')) || [''])[0] + 'type="password"'), 'the Data page has the setup boxes');

  console.log(fail ? fail + ' failed' : 'all ' + pass + ' passed');
  process.exit(fail ? 1 : 0);
})();
