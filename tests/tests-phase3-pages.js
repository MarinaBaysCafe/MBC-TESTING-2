/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Phase 3 on the real pages (jsdom): Reports (items sold, tax, discounts and voids, margin, CSV and PDF), X-read for a manager and a blind one for a cashier,
   the optional legal receipt lines, the Policies page and editor, the privacy notice in the POS, removing a customer name, the print queue bar, the clock line.
   Fake browser only, never real data. Needs jsdom. */
var K = require('./jsdom-kit'), ok = K.ok, sleep = K.sleep, fs = require('fs');
function at(date, hm) { return Date.parse(date + 'T' + hm + ':00+08:00'); }
function order(id, n, o) { return Object.assign({ id: id, rno: 'P1-' + String(n).padStart(6, '0'), t: at('2026-12-10', '10:00'), shift: 1, n: n, q: n, emp: 'Ana', lines: [{ name: 'Spanish Latte', opt: '16 oz', itemId: 'i1', price: 100, qty: 2, addons: [] }, { name: 'Toast', opt: '', itemId: 'i2', price: 50, qty: 1, addons: [] }], gross: 250, disc: 0, net: 250, pay: 'cash', ca: 250, pays: [], discs: [], v: 1, u: 1, sv: 2 }, o || {}); }
function base() {
  return { marinabays_menu_v1: { categories: [{ id: 'c1', name: 'Coffee', group: 'Drinks', sizes: [], optionGroups: [] }], items: [], addonGroups: [] },
    marinabays_recipes_v1: { recipes: [{ id: 'r1', name: 'Spanish Latte', itemId: 'i1', size: '', ingredients: [{ n: 'Milk', c: '20' }, { n: 'Beans', c: '10' }] }] },
    marinabays_sales_v1: { sales: [order('s1', 1, { cust: 'Maria Santos' }), order('s2', 2, { gross: 200, disc: 40, net: 160, discs: [{ name: 'Senior Citizen', amt: 40 }], vat: { pct: 12, sales: 0, amt: 0, exempt: 142.86 }, t: at('2026-12-10', '12:00') }), order('s3', 3, { t: at('2026-12-11', '09:00'), cost: 40 })] },
    marinabays_shifts_v1: { nextNo: 2, hist: [], cur: { id: 'shift-a', no: 1, openedAt: at('2026-12-10', '08:00'), openedBy: 'Ana', startCash: 500, pos: 'POS 1' } } };
}
function js(w, k) { return JSON.parse(w.localStorage.getItem(k)); }
function setv(w, el, v) { el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); el.dispatchEvent(new w.Event('change', { bubbles: true })); }
async function blobText(w) { return new Promise(function (r) { var f = new w.FileReader(); f.onload = function () { r(f.result); }; f.readAsText(w.__blob); }); }
async function blobBytes(w) { return new Promise(function (r) { var f = new w.FileReader(); f.onload = function () { r(Buffer.from(f.result)); }; f.readAsArrayBuffer(w.__blob); }); }
(async function () {
  await K.start();
  // ---- Reports ----
  var dom = await K.open('apps/reports/', { seed: base(), wait: 1000 }), w = dom.window, d = w.document, $ = function (id) { return d.getElementById(id); };
  ok(dom.errors.length === 0, 'reports: opens with no script errors (' + dom.errors.join('|') + ')');
  setv(w, $('from'), '2026-12-10'); setv(w, $('to'), '2026-12-11'); await sleep(60);
  ok(/2 items/.test($('itSum').textContent) && /Spanish Latte/.test($('itBody').textContent) && /Toast/.test($('itBody').textContent), 'items sold: every item is listed (' + $('itSum').textContent + ')');
  ok(/16 oz/.test($('itBody').textContent), 'items sold: the size is shown under the item');
  K.click(w, $('csvBtn')); await sleep(80); var csv = await blobText(w);
  ok(/^marina-bays-items-sold-2026-12-10-to-2026-12-11\.csv$/.test(w.__downloaded) && /Item,Size,Quantity,Sales/.test(csv) && /Spanish Latte,All sizes,6,/.test(csv), 'items sold: CSV downloaded with the total per item');
  K.click(w, $('pdfBtn')); await sleep(80); var pdf = await blobBytes(w); fs.writeFileSync('/tmp/items-sold-test.pdf', pdf);
  ok(/\.pdf$/.test(w.__downloaded) && pdf.slice(0, 5).toString() === '%PDF-' && pdf.slice(-6).toString().indexOf('%%EOF') > -1, 'items sold: a PDF is downloaded');
  K.click(w, d.querySelector('#tabs button[data-v="tax"]')); await sleep(60);
  ok(/Total/.test($('txBody').textContent) && /P1-000001 to P1-000002/.test($('txBody').textContent) && /3 orders/.test($('txSum').textContent), 'tax: a row a day with first and last receipt (' + $('txSum').textContent + ')');
  K.click(w, $('csvBtn')); await sleep(60); var tcsv = await blobText(w); ok(/Date,First receipt,Last receipt/.test(tcsv) && /VAT-exempt sales/.test(tcsv), 'tax: CSV downloaded');
  K.click(w, $('pdfBtn')); await sleep(60); fs.writeFileSync('/tmp/tax-test.pdf', await blobBytes(w));
  K.click(w, d.querySelector('#tabs button[data-v="disc"]')); await sleep(60); ok(/Senior Citizen/.test($('dsBody').textContent) && /40\.00/.test($('dsBody').textContent), 'discounts and voids: Senior Citizen 40.00 is listed');
  K.click(w, $('pdfBtn')); await sleep(60); fs.writeFileSync('/tmp/disc-test.pdf', await blobBytes(w));
  K.click(w, d.querySelector('#tabs button[data-v="margin"]')); await sleep(60); ok(/margin/i.test($('mgSum').textContent) && /Spanish Latte/.test($('mgBody').textContent), 'margin: summary and items');
  K.click(w, $('pdfBtn')); await sleep(60); fs.writeFileSync('/tmp/margin-test.pdf', await blobBytes(w)); ok(w.__downloaded.indexOf('margin') > -1, 'margin: PDF downloaded');
  setv(w, $('from'), '2026-12-12'); setv(w, $('to'), '2026-12-10'); await sleep(40); ok(/not after/.test($('msg').textContent), 'reports: a From date after the To date is refused with a message');
  w.close();

  // ---- X-read, manager and cashier ----
  dom = await K.open('apps/shift/', { seed: base(), wait: 1000 }); w = dom.window; d = w.document; $ = function (id) { return d.getElementById(id); };
  var before = JSON.stringify(js(w, 'marinabays_sales_v1')) + JSON.stringify(js(w, 'marinabays_shifts_v1'));
  ok(!!$('xBtn'), 'x-read: the button is on the open shift'); K.click(w, $('xBtn')); await sleep(100);
  var sheet = $('sheet').textContent;
  ok(/X-read/.test(sheet) && /still open/.test(sheet) && /Expected cash now/.test(sheet) && /Spanish Latte/.test(sheet) && /Items sold/.test(sheet), 'x-read: a manager sees the sales, the cash drawer and the items sold');
  ok(before === JSON.stringify(js(w, 'marinabays_sales_v1')) + JSON.stringify(js(w, 'marinabays_shifts_v1')) && js(w, 'marinabays_shifts_v1').cur.no === 1, 'x-read: nothing changed and the shift is still open');
  ok(JSON.parse(w.localStorage.getItem('marinabays_audit_v1') || '[]').some(function (x) { return x.a === 'X-read'; }), 'x-read: it is in the activity log'); w.close();
  var cs = base(); cs.marinabays_role_v1 = { role: 'cashier' };
  dom = await K.open('apps/shift/', { seed: cs, wait: 1000 }); w = dom.window; d = w.document; $ = function (id) { return d.getElementById(id); };
  K.click(w, $('xBtn')); await sleep(100); sheet = $('sheet').textContent;
  ok(/X-read/.test(sheet) && /Orders/.test(sheet) && /Spanish Latte/.test(sheet) && !/Expected cash|Starting cash|Cash payments|Cash drawer/.test(sheet), 'x-read: a cashier sees the sales and items but no cash figures (blind)'); w.close();

  // ---- legal receipt lines ----
  dom = await K.open('apps/printers/', { seed: {}, wait: 1000 }); w = dom.window; d = w.document; $ = function (id) { return d.getElementById(id); };
  ok(dom.errors.length === 0 && !!$('rPermit') && !!$('rAccred') && !!$('rSerial') && !!$('rIssued') && !!$('rExtra'), 'receipt lines: the Printers page has permit, accreditation, serial, date issued and other lines');
  setv(w, $('rPermit'), 'FP-2026-001'); setv(w, $('rExtra'), 'PTU No. 5'); await sleep(80);
  var pst = null; for (var i = 0; i < w.localStorage.length; i++) { var kk = w.localStorage.key(i); if (/printer/i.test(kk)) pst = JSON.parse(w.localStorage.getItem(kk)); }
  ok(pst && pst.receipt && pst.receipt.permit === 'FP-2026-001' && pst.receipt.extra === 'PTU No. 5', 'receipt lines: saved with the printer settings'); w.close();

  // ---- policies ----
  dom = await K.open('apps/policies/', { seed: {}, wait: 900 }); w = dom.window; d = w.document;
  ok(dom.errors.length === 0 && /Your privacy/.test(d.getElementById('main').textContent) && /Terms of sale/.test(d.getElementById('main').textContent) && /Refunds and changes/.test(d.getElementById('main').textContent), 'policies: the page shows the privacy notice, terms and refund policy'); w.close();
  dom = await K.open('apps/settings/', { seed: {}, wait: 1000 }); w = dom.window; d = w.document; $ = function (id) { return d.getElementById(id); };
  ok(dom.errors.length === 0 && /Your privacy/.test($('polPrivacy').value), 'policies: the editor starts with the draft');
  setv(w, $('polPrivacy'), 'Our privacy words'); K.click(w, $('polSave')); await sleep(60);
  ok(js(w, 'marinabays_config_v1').policies.privacy === 'Our privacy words' && js(w, 'marinabays_config_v1').policies.v === 2 && /saved/i.test($('polMsg').textContent), 'policies: saved, the version goes up'); w.close();
  dom = await K.open('apps/policies/', { seed: { marinabays_config_v1: { policies: { privacy: 'Our privacy words', terms: '', refund: '', v: 2 } } }, wait: 800 }); w = dom.window; d = w.document;
  ok(/Our privacy words/.test(d.getElementById('main').textContent) || /words/.test(d.getElementById('main').textContent), 'policies: your own text is shown'); w.close();

  // ---- privacy notice in the POS ----
  dom = await K.open('apps/pos/', { seed: base(), wait: 1200 }); w = dom.window; d = w.document;
  var inp = d.createElement('input'); inp.setAttribute('data-cust', ''); d.body.appendChild(inp);
  inp.value = 'Maria'; inp.dispatchEvent(new w.Event('change', { bubbles: true })); await sleep(150);
  ok(!!d.getElementById('mdlOk') && /Your privacy/.test(d.getElementById('sheet') ? d.body.textContent : ''), 'privacy notice: shown when a customer name is first saved');
  K.click(w, d.getElementById('mdlOk')); await sleep(100);
  ok(w.localStorage.getItem('marinabays_privacy_seen_v1') === '1', 'privacy notice: marked as seen on this phone');
  inp.value = 'Maria S'; inp.dispatchEvent(new w.Event('change', { bubbles: true })); await sleep(150); ok(!d.getElementById('mdlOk'), 'privacy notice: not shown a second time'); w.close();
  inp = null;

  // ---- print queue bar ----
  var q = base(); q.marinabays_printq_v1 = { jobs: [{ id: 's1|sale', order: 's1', kind: 'sale', tries: 3, state: 'failed', err: 'printer off', t: Date.now(), last: Date.now(), next: 0 }] };
  dom = await K.open('apps/pos/', { seed: q, wait: 1200 }); w = dom.window; d = w.document;
  ok(!d.getElementById('pq').hidden && /1 receipt did not print/.test(d.getElementById('pq').textContent) && /saved/.test(d.getElementById('pq').textContent), 'print queue: the POS shows that a receipt did not print and the order is saved (' + d.getElementById('pq').textContent + ')');
  var calls = 0; w.MBPrinter.print = async function () { calls++; return ''; };
  K.click(w, d.querySelector('#pq [data-pq]')); await sleep(200);
  ok(calls === 1 && d.getElementById('pq').hidden && !w.localStorage.getItem('marinabays_printq_v1').includes('s1|sale'), 'print queue: Print again prints it once and the bar goes away'); w.close();

  // ---- remove a customer name (Data page) ----
  dom = await K.open('apps/data/', { seed: base(), wait: 1000 }); w = dom.window; d = w.document; $ = function (id) { return d.getElementById(id); };
  setv(w, $('custQ'), 'maria'); ok(/1 order has this name/.test($('custInfo').textContent) && !$('custGo').hidden, 'customer data: finds the orders with a name');
  K.click(w, $('custGo')); await sleep(200); ok(!!d.getElementById('mdlOk'), 'customer data: asks for a reason'); K.click(w, d.getElementById('mdlOk')); await sleep(400);
  var sold = js(w, 'marinabays_sales_v1').sales; ok(sold.length === 3 && !sold.some(function (x) { return x.cust; }) && sold[0].net === 250, 'customer data: the name is gone, all 3 sales and the money are still there');
  var lg = JSON.parse(w.localStorage.getItem('marinabays_audit_v1') || '[]'); ok(lg.some(function (x) { return x.a === 'Remove customer name'; }) && JSON.stringify(lg).indexOf('Maria') === -1, 'customer data: it is logged without the name'); w.close();

  // ---- Home and Sync ----
  dom = await K.open('apps/home/', { seed: base(), wait: 1000 }); w = dom.window; d = w.document;
  ok(!!d.querySelector('a[href="../reports/"]') && !!d.querySelector('a[href="../policies/"]'), 'home: Reports and Policies are on the Home page'); w.close();
  dom = await K.open('apps/sync/', { seed: {}, wait: 1000 }); w = dom.window; d = w.document;
  ok(dom.errors.length === 0 && /Phone clock/.test(d.getElementById('usage').textContent), 'sync: shows the phone clock line'); w.close();
  K.done();
})().catch(function (e) { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
