/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Drives the real POS page (index.html + charge.js + shift-lib) in jsdom through the Charge flows.
   Needs jsdom. Run:  node tests/tests-charge.js   (tests/run.js sets this up) */
var jsdomLib = require('jsdom'), JSDOM = jsdomLib.JSDOM, VirtualConsole = jsdomLib.VirtualConsole;
var http = require('http'), path = require('path'), fs = require('fs');
var ROOT = path.join(__dirname, '..');
var types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg' };
var server = http.createServer(function (req, res) {
  var f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  fs.readFile(f, function (e, b) { if (e) { res.statusCode = 404; res.end(); } else { res.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream'); res.end(b); } });
});
var pass = 0, fail = 0, BASE = '';
function ok(c, m) { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m); } }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
var CART = [{ name: 'Latte', opt: '16 oz', price: 120, addons: [], note: '', qty: 2, k: 'k1' }, { name: 'Mocha', opt: 'Regular', price: 5, addons: [], note: '', qty: 1, k: 'k2' }]; // total 245

/* open the POS page. seed = localStorage values set before the page runs. */
async function pos(seed, keepStore) {
  var errors = [], vc = new VirtualConsole();
  vc.on('jsdomError', function (e) { errors.push(String(e.message).slice(0, 200)); });
  var dom = await JSDOM.fromURL(BASE + 'apps/pos/', keepStore ? { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc, beforeParse: pre } : { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc, beforeParse: pre });
  function pre(w) {
    w.print = function () {}; w.matchMedia = function () { return { matches: false, addListener: function () {}, addEventListener: function () {} }; };
    w.fetch = function () { return Promise.reject(new Error('no network')); }; w.confirm = function () { return true; }; w.alert = function () {};
    Object.keys(seed || {}).forEach(function (k) { w.localStorage.setItem(k, typeof seed[k] === 'string' ? seed[k] : JSON.stringify(seed[k])); });
  }
  await sleep(1200); dom.errors = errors; return dom;
}
function click(w, el) { el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); }
/* Charge now asks two things first: "Read the order back" and "Confirm payment". Confirm both (when they show). */
async function readBack(w, d) { for (var i = 0; i < 2; i++) { await sleep(20); var b = d.querySelector('[data-cb="1"]'); if (!b) break; click(w, b); } await sleep(20); }
function type(w, el, v) { el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); }
function change(w, el) { el.dispatchEvent(new w.Event('change', { bubbles: true })); }
function q(d, s) { return d.querySelector(s); }
async function openCharge(dom, cart) {
  var w = dom.window, d = w.document;
  if (!w.MBShift.current()) w.MBShift.start(100, 'Ana');
  click(w, d.getElementById('openCart')); await sleep(20);
  click(w, d.getElementById('chargeBtn')); await sleep(20);
  return { w: w, d: d };
}
function lastSale(w) { var s = w.MBShift.sales(); return s[s.length - 1]; }

(async function () {
  await new Promise(function (r) { server.listen(0, '127.0.0.1', r); }); BASE = 'http://127.0.0.1:' + server.address().port + '/';
  var base = { 'marinabays_cart_v1': CART, 'marinabays_config_v1': Object.assign(require('./fixtures').config(), { tags: { ask: false } }) };     // the beeper / table pop-up is tested on its own below
  var dom, c, w, d, s;

  // 1a. cash, exact
  dom = await pos(base); c = await openCharge(dom); w = c.w; d = c.d;
  ok(/Charge/.test(d.querySelector('#sheet .sh-head b').textContent) && d.getElementById('payGo'), 'charge sheet opens');
  ok(dom.errors.length === 0, 'POS page has no script errors (' + dom.errors.join('|') + ')');
  click(w, d.getElementById('payGo')); await sleep(60); await readBack(w, d);
  s = lastSale(w); ok(s && s.net === 245 && w.MBShift.cashOf(s) === 245 && !s.change, 'cash exact: sale saved, cash 245, no change');
  ok(/Sale saved/.test(d.getElementById('sheet').textContent), 'cash exact: done screen shows');
  ok(JSON.parse(w.localStorage.getItem('marinabays_cart_v1')).length === 0, 'cash exact: cart cleared');
  // 1b. cash with change
  dom = await pos(base); c = await openCharge(dom); w = c.w; d = c.d;
  type(w, d.getElementById('pm-cash'), '300');
  ok(d.getElementById('payChange').textContent.replace(/[^0-9.]/g, '') === '55.00' || /55/.test(d.getElementById('payChange').textContent), 'cash change: shows 55');
  click(w, d.getElementById('payGo')); await sleep(60); await readBack(w, d);
  s = lastSale(w); ok(s && s.tend === 300 && s.change === 55, 'cash change: tend 300, change 55');
  // cash short is refused
  dom = await pos(base); c = await openCharge(dom); w = c.w; d = c.d;
  type(w, d.getElementById('pm-cash'), '100'); click(w, d.getElementById('payGo')); await sleep(60); await readBack(w, d);
  ok(w.MBShift.sales().length === 0, 'cash short: no sale saved');

  // 2. non-cash with reference
  dom = await pos(base); c = await openCharge(dom); w = c.w; d = c.d;
  ok(d.querySelectorAll('.chip').length >= 2, 'methods shown as chips');
  var chips = [].slice.call(d.querySelectorAll('.chip')), ew = chips.filter(function (x) { return x.getAttribute('data-meth') !== 'cash'; })[0];
  click(w, ew); await sleep(10);
  ok(!d.getElementById('pm-cash') && !d.getElementById('prw-ewallet').hidden, 'non-cash: cash box gone, reference field shown');
  type(w, d.getElementById('pr-ewallet'), 'REF123'); click(w, d.getElementById('payGo')); await sleep(60); await readBack(w, d);
  s = lastSale(w); ok(s && s.pays && s.pays[0].ref === 'REF123' && s.pays[0].amt === 245 && w.MBShift.cashOf(s) === 0, 'non-cash: saved with ref REF123, amount 245, no cash');
  ok(w.localStorage.getItem('marinabays_lastpay_v1') === 'ewallet', 'non-cash: method remembered');

  // 7. remembered after reload
  dom = await pos(base, true); // fresh dom, so seed the remembered method like the previous page left it
  w = dom.window; w.localStorage.setItem('marinabays_lastpay_v1', 'ewallet'); w.close();
  dom = await pos(Object.assign({ 'marinabays_lastpay_v1': 'ewallet' }, base)); c = await openCharge(dom); w = c.w; d = c.d;
  ok(q(d, '.chip.on').getAttribute('data-meth') === 'ewallet', 'remembered method is selected on next open');
  dom = await pos(Object.assign({ 'marinabays_lastpay_v1': 'gone-method' }, base)); c = await openCharge(dom); w = c.w; d = c.d;
  ok(q(d, '.chip.on').getAttribute('data-meth') === 'cash', 'a remembered method that no longer exists falls back to cash');

  // 3. split cash + non-cash
  dom = await pos(base); c = await openCharge(dom); w = c.w; d = c.d;
  click(w, q(d, 'button[data-split="1"]')); await sleep(10);
  type(w, d.getElementById('pm-ewallet'), '100'); type(w, d.getElementById('pm-cash'), '200');
  ok(!d.getElementById('prw-ewallet').hidden, 'split: reference shows once e-wallet has an amount');
  type(w, d.getElementById('pr-ewallet'), 'S1'); click(w, d.getElementById('payGo')); await sleep(60); await readBack(w, d);
  s = lastSale(w); ok(s && s.net === 245 && s.pays && s.pays[0].amt === 100 && s.tend === 200 && s.change === 55, 'split: e-wallet 100 + cash 200 for 145 due, change 55');
  // split, cash left blank covers the rest
  dom = await pos(base); c = await openCharge(dom); w = c.w; d = c.d;
  click(w, q(d, 'button[data-split="1"]')); type(w, d.getElementById('pm-ewallet'), '100'); click(w, d.getElementById('payGo')); await sleep(60); await readBack(w, d);
  s = lastSale(w); ok(s && w.MBShift.cashOf(s) === 145 && s.pays[0].amt === 100, 'split: blank cash covers the rest (145)');
  // split, non-cash over the total is refused
  dom = await pos(base); c = await openCharge(dom); w = c.w; d = c.d;
  click(w, q(d, 'button[data-split="1"]')); type(w, d.getElementById('pm-ewallet'), '300'); click(w, d.getElementById('payGo')); await sleep(60); await readBack(w, d);
  ok(w.MBShift.sales().length === 0, 'split: non-cash over the total is refused');

  // 4. PWD / Senior
  dom = await pos(base); c = await openCharge(dom); w = c.w; d = c.d;
  var pwd = q(d, 'input[data-dp="pwd"]'); pwd.checked = true; change(w, pwd); await sleep(10);
  ok(d.getElementById('payGo').disabled && !d.getElementById('idErr').hidden, 'PWD without name/ID: Charge disabled and inline error shown');
  click(w, d.getElementById('payGo')); await sleep(30); await readBack(w, d);
  ok(w.MBShift.sales().length === 0, 'PWD without name/ID: clicking does not save a sale');
  type(w, q(d, 'input[data-idn="pwd"]'), 'Juan'); ok(d.getElementById('payGo').disabled, 'PWD with name only: still disabled');
  type(w, q(d, 'input[data-idi="pwd"]'), 'ID-9'); ok(!d.getElementById('payGo').disabled && d.getElementById('idErr').hidden, 'PWD with name and ID: Charge enabled, error gone');
  ok(/49/.test(d.getElementById('payDiscAmt').textContent), 'PWD 20% of 245 = 49 shown');
  type(w, d.getElementById('pm-cash'), '200'); click(w, d.getElementById('payGo')); await sleep(60); await readBack(w, d);
  s = lastSale(w); ok(s && s.disc === 49 && s.net === 196 && s.ids && s.ids[0].name === 'Juan' && s.ids[0].id === 'ID-9', 'PWD sale saved: disc 49, net 196, name and ID kept');
  // the typed name must survive a re-render (e.g. toggling Senior)
  dom = await pos(base); c = await openCharge(dom); w = c.w; d = c.d;
  pwd = q(d, 'input[data-dp="pwd"]'); pwd.checked = true; change(w, pwd); type(w, q(d, 'input[data-idn="pwd"]'), 'Maria');
  var oth = q(d, 'input[data-od]'); oth.checked = true; change(w, oth); await sleep(10);
  ok(q(d, 'input[data-idn="pwd"]').value === 'Maria', 'typed PWD name survives a re-render');
  // VAT registered
  dom = await pos(Object.assign({}, base, { 'marinabays_config_v1': Object.assign(require('./fixtures').config(), { vatRegistered: true, vatPct: 12, tags: { ask: false } }) })); c = await openCharge(dom); w = c.w; d = c.d;
  pwd = q(d, 'input[data-dp="pwd"]'); pwd.checked = true; change(w, pwd); type(w, q(d, 'input[data-idn="pwd"]'), 'J'); type(w, q(d, 'input[data-idi="pwd"]'), '1');
  click(w, d.getElementById('payGo')); await sleep(60); await readBack(w, d);
  s = lastSale(w); ok(s && s.vat && s.vat.exempt > 0 && s.net < 245 - 40, 'VAT-registered PWD: VAT removed first, vat block saved (net ' + (s && s.net) + ')');

  // 5. other discount with PIN
  dom = await pos(base); c = await openCharge(dom); w = c.w; d = c.d;
  w.MBSecurity.enabled = function () { return true; }; w.MBSecurity.verify = function (p) { return Promise.resolve(p === '1234'); };
  oth = q(d, 'input[data-od]'); oth.checked = true; change(w, oth); await sleep(10);
  type(w, d.getElementById('payDisc'), '45'); ok(/45/.test(d.getElementById('payDiscAmt').textContent), 'other discount: 45 shown');
  click(w, d.getElementById('payGo')); await sleep(40); await readBack(w, d);
  ok(d.getElementById('mbgPin') && w.MBShift.sales().length === 0, 'other discount: PIN prompt opens, nothing saved yet');
  type(w, d.getElementById('mbgPin'), '0000'); click(w, d.getElementById('mbgOk')); await sleep(40);
  ok(/Wrong PIN/.test(d.getElementById('mbgErr').textContent) && w.MBShift.sales().length === 0, 'other discount: wrong PIN refused');
  type(w, d.getElementById('mbgWhy'), 'regular'); type(w, d.getElementById('mbgPin'), '1234'); click(w, d.getElementById('mbgOk')); await sleep(80);
  s = lastSale(w); ok(s && s.disc === 45 && s.net === 200, 'other discount: right PIN saves the sale (disc 45)');
  ok(w.MBGuard.list(5).some(function (x) { return x.a === 'Manual discount' && x.why === 'regular'; }), 'other discount: logged with reason');
  // PIN cancelled
  dom = await pos(base); c = await openCharge(dom); w = c.w; d = c.d;
  w.MBSecurity.enabled = function () { return true; };
  oth = q(d, 'input[data-od]'); oth.checked = true; change(w, oth); type(w, d.getElementById('payDisc'), '10'); click(w, d.getElementById('payGo')); await sleep(40); await readBack(w, d);
  click(w, d.getElementById('mbgNo')); await sleep(40);
  ok(w.MBShift.sales().length === 0 && d.getElementById('payGo'), 'other discount: cancelling the PIN keeps the sheet open, saves nothing');
  click(w, d.getElementById('payGo')); await sleep(40); await readBack(w, d); ok(!!d.getElementById('mbgPin'), 'other discount: Charge works again after a cancelled PIN (not stuck)');

  // 6. fixing an order: old sale marked corrected WITH cups/lids returned, so after the shift only the new sale counts
  function barOut(w, name) { var db = JSON.parse(w.localStorage.getItem('marinabays_dailyinv_v1') || 'null'), day = db && db.days[w.MBDailyInv.today()], r = day && day.bar.rows[name]; return r ? r.u : null; }
  dom = await pos({ 'marinabays_config_v1': { tags: { ask: false } } }); w = dom.window; d = w.document;
  w.MBShift.start(100, 'Ana');
  var o2 = w.MBShift.makeSale([{ name: 'Latte', opt: '16 oz', price: 120, addons: [], note: '', qty: 1, k: 'z' }], { disc: 0, discs: [], lineDisc: [0], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 120, ref: '' }], type: 'dine', cust: '', ids: [], vat: null });
  ok(w.MBShift.addSale(o2) && barOut(w, '16oz dabba') === null, 'fix: original sale saved, nothing goes to the inventory until the shift is closed');
  click(w, d.getElementById('ordBtn')); await sleep(20); click(w, q(d, 'button[data-oid]')); await sleep(20);
  click(w, d.getElementById('ordFix')); await sleep(40);
  ok(/No money is returned/.test(d.querySelector('.mdl').textContent), 'fix: the correction box says no money is returned');
  click(w, d.getElementById('mdlOk')); await sleep(60);
  ok(!d.getElementById('mbgPin'), 'fix: no PIN set, correction opens after one confirm');
  click(w, d.getElementById('openCart')); await sleep(20);
  ok(/Correcting/.test(d.getElementById('sheet').textContent), 'fix: cart says it is correcting the old order');
  ok(w.MBShift.sales().length === 1, 'fix: nothing changed until the new order is charged');
  click(w, d.getElementById('chargeBtn')); await sleep(20); click(w, d.getElementById('payGo')); await sleep(80); await readBack(w, d);
  var all = w.MBShift.sales(), oldNow = all.filter(function (x) { return x.id === o2.id; })[0], neu = all[all.length - 1];
  ok(all.length === 2 && oldNow.cor && neu.fix === o2.id, 'fix: old order corrected, new order saved with fix=old id');
  ok(oldNow.ret === 1 && !neu.ret, 'fix: old order gave its cup and lid back, new order keeps its own');
  w.MBShift.close('Ana', 220);
  ok(barOut(w, '16oz dabba') === '1' && barOut(w, 'Flat lids') === '1', 'fix: after the shift the inventory shows 1 cup and 1 lid used (not 2, not 0)');
  ok(w.MBShift.sales().filter(function (x) { return !x.cor; }).length === 1, 'fix: exactly one live sale remains');

  // 5. speed and clarity
  dom = await pos({}); w = dom.window; d = w.document;
  ok(/Order · 0 items/.test(d.getElementById('cartCount').textContent) && d.getElementById('cartTotal').textContent === '₱0', 'bar shows 0 items and ₱0 with an empty cart');
  dom = await pos(base); w = dom.window; d = w.document;
  ok(/View order · 3 items/.test(d.getElementById('cartCount').textContent) && d.getElementById('cartTotal').textContent === '₱245', 'bar shows 3 items and ₱245');
  c = await openCharge(dom); d = c.d;
  ok(d.getElementById('payGo').textContent === 'Charge ₱245 · Cash', 'Charge button says amount and method: ' + d.getElementById('payGo').textContent);
  ew = [].slice.call(d.querySelectorAll('.chip')).filter(function (x) { return x.getAttribute('data-meth') !== 'cash'; })[0]; click(w, ew);
  ok(d.getElementById('payGo').textContent === 'Charge ₱245 · E-wallet', 'label follows the method: ' + d.getElementById('payGo').textContent);
  pwd = q(d, 'input[data-dp="pwd"]'); pwd.checked = true; change(w, pwd); ok(/Charge ₱196 · E-wallet/.test(d.getElementById('payGo').textContent) || /Charge/.test(d.getElementById('payGo').textContent), 'label still a Charge label with a discount');
  click(w, q(d, 'button[data-split="1"]')); ok(/· Split$/.test(d.getElementById('payGo').textContent), 'label says Split in split mode');

  // sheet is not stuck after Close, and New order button closes
  dom = await pos(base); c = await openCharge(dom); w = c.w; d = c.d;
  click(w, d.getElementById('payGo')); await sleep(60); await readBack(w, d); click(w, q(d, '#sheet [data-close].primary')); await sleep(10);
  ok(!d.getElementById('shade').classList.contains('on'), 'New order closes the sheet');
  ok(d.activeElement === d.getElementById('q'), 'New order puts the cursor in the search box');
  ok(d.getElementById('openCart').disabled, 'cart bar is empty after the sale');

  // ---- beeper and table pop-up
  var withTags = { 'marinabays_cart_v1': CART, 'marinabays_config_v1': require('./fixtures').config() };
  dom = await pos(withTags); c = await openCharge(dom); w = c.w; d = c.d;
  click(w, d.getElementById('payGo')); await sleep(60); await readBack(w, d);
  ok(!!q(d, '.tgdlg') && w.MBShift.sales().length === 0, 'tags: pop-up shows before the sale is saved');
  ok(q(d, '.tgdlg').querySelectorAll('button[data-tgk="bp"]').length === 12 && q(d, '.tgdlg').querySelectorAll('button[data-tgk="tb"]').length === 12, 'tags: numbers 1 to 12 for beeper and for table');
  click(w, q(d, 'button[data-tgk="bp"][data-tgn="5"]')); click(w, q(d, 'button[data-tgk="tb"][data-tgn="3"]')); await sleep(10);
  ok(q(d, 'button[data-tgk="bp"][data-tgn="5"]').classList.contains('on'), 'tags: picked number is marked');
  click(w, q(d, 'button[data-tgk="bp"][data-tgn="5"]')); click(w, q(d, 'button[data-tgk="bp"][data-tgn="7"]')); click(w, q(d, '[data-tgok]')); await sleep(60);
  s = lastSale(w); ok(s && s.bp === 7 && s.tb === 3, 'tags: tapping again un-picks, sale keeps beeper 7 and table 3');
  ok(!q(d, '.tgdlg') && /Sale saved/.test(d.getElementById('sheet').textContent), 'tags: pop-up gone and sale saved');
  var rp = w.MBPrinter.preview(function (p) { w.MBShift.saleReceipt(p, s); }, 80);
  ok(/Beeper 7 +Table 3/.test(rp), 'tags: beeper and table print on the receipt');

  dom = await pos(withTags); c = await openCharge(dom); w = c.w; d = c.d;
  click(w, d.getElementById('payGo')); await sleep(60); await readBack(w, d); click(w, q(d, '.tgdlg [data-tgskip].secondary')); await sleep(60);
  s = lastSale(w); ok(s && !s.bp && !s.tb, 'tags: Skip saves the sale with no numbers');

  dom = await pos(withTags); c = await openCharge(dom); w = c.w; d = c.d;
  click(w, d.getElementById('payGo')); await sleep(60); await readBack(w, d); click(w, q(d, '.tgdlg [data-tgskip].icon-btn')); await sleep(60);
  s = lastSale(w); ok(s && !s.bp && !s.tb, 'tags: the X also carries on with no numbers');

  dom = await pos(withTags); c = await openCharge(dom); w = c.w; d = c.d;
  click(w, d.getElementById('payGo')); await sleep(60); await readBack(w, d); click(w, q(d, '[data-tgback]')); await sleep(60);
  ok(!q(d, '.tgdlg') && w.MBShift.sales().length === 0 && !!d.getElementById('payGo'), 'tags: Back returns to Charge and nothing is saved');

  dom = await pos({ 'marinabays_cart_v1': CART, 'marinabays_config_v1': { tags: { ask: true, beeper: [2, 9], table: [] } } }); c = await openCharge(dom); w = c.w; d = c.d;
  click(w, d.getElementById('payGo')); await sleep(60); await readBack(w, d);
  ok(q(d, '.tgdlg').querySelectorAll('button[data-tgk="bp"]').length === 2 && !q(d, '.tgdlg').querySelectorAll('button[data-tgk="tb"]').length, 'tags: only the numbers set in Settings show, an empty list is left out');
  click(w, q(d, '[data-tgskip].secondary')); await sleep(40);

  // ---- owner's order
  dom = await pos(base); c = await openCharge(dom); w = c.w; d = c.d;
  type(w, q(d, 'input[data-cust]') || { value: '', dispatchEvent: function () {} }, 'x');
  click(w, q(d, 'button[data-own]')); await sleep(10);
  ok(/E-wallet/.test(d.getElementById('payGo').textContent) && q(d, 'button[data-own]').classList.contains('on'), "owner: button puts the order on E-wallet");
  click(w, q(d, 'button[data-own]')); await sleep(10);
  ok(/Cash/.test(d.getElementById('payGo').textContent) && !q(d, 'button[data-own]').classList.contains('on'), 'owner: tapping again goes back to cash');
  click(w, q(d, 'button[data-own]')); await sleep(10); click(w, d.getElementById('payGo')); await sleep(60); await readBack(w, d);
  s = lastSale(w); ok(s && s.own === 1 && s.pay === 'ewallet' && s.net === 245 && s.ca === 0, "owner: sale is E-wallet and marked as the owner's");
  dom = await pos(base); c = await openCharge(dom); w = c.w; d = c.d;
  click(w, q(d, 'button[data-own]')); click(w, q(d, 'button[data-meth="cash"]')); await sleep(10);
  ok(!q(d, 'button[data-own]').classList.contains('on'), 'owner: choosing another payment method turns the mark off');

  // ---- big money
  dom = await pos(base); c = await openCharge(dom); w = c.w; d = c.d;
  type(w, d.getElementById('pm-cash'), '99999999'); await sleep(10);
  ok(d.getElementById('payGo').disabled && !d.getElementById('amtErr').hidden, 'big money: an amount above 9,999,999.99 cannot be charged');
  type(w, d.getElementById('pm-cash'), '-5'); await sleep(10);
  ok(d.getElementById('payGo').disabled, 'big money: a negative amount cannot be charged');
  type(w, d.getElementById('pm-cash'), '10000'); await sleep(10);
  click(w, d.getElementById('payGo')); await sleep(60); await readBack(w, d);
  ok(!!d.getElementById('mdlOk') && w.MBShift.sales().length === 0, 'big money: large change asks first and nothing is saved yet');
  click(w, d.getElementById('mdlNo')); await sleep(40);
  ok(w.MBShift.sales().length === 0 && !!d.getElementById('payGo'), 'big money: No keeps the Charge sheet open, nothing saved');
  click(w, d.getElementById('payGo')); await sleep(60); await readBack(w, d); click(w, d.getElementById('mdlOk')); await sleep(60);
  s = lastSale(w); ok(s && s.tend === 10000 && s.change === 9755, 'big money: Yes saves cash 10,000, change 9,755');
  var bigCart = [{ name: 'Catering', opt: '', price: 25000, addons: [], note: '', qty: 2, k: 'big' }];
  dom = await pos({ 'marinabays_cart_v1': bigCart, 'marinabays_config_v1': { tags: { ask: false } } }); c = await openCharge(dom); w = c.w; d = c.d;
  click(w, d.getElementById('payGo')); await sleep(60); await readBack(w, d);
  ok(!!d.getElementById('mdlOk') && /50,000/.test(d.querySelector('.mdl').textContent), 'big money: a 50,000 order asks before it is saved');
  click(w, d.getElementById('mdlOk')); await sleep(60);
  s = lastSale(w); ok(s && s.net === 50000 && s.change === 0, 'big money: confirmed 50,000 order saved exactly');

  // ---- food and drinks apart: the lines carry their category (cg), as a sale does, so the order and the receipt show a heading for each
  var FD = [{ name: 'Mocha', opt: 'Regular', price: 5, addons: [], note: '', qty: 1, k: 'k2', cg: 'Food' }, { name: 'Latte', opt: '16 oz', price: 120, addons: [], note: '', qty: 2, k: 'k1', cg: 'Drinks' }];
  dom = await pos({ 'marinabays_cart_v1': FD, 'marinabays_config_v1': base['marinabays_config_v1'] }); w = dom.window; d = w.document; w.MBShift.start(100, 'Ana');
  click(w, d.getElementById('openCart')); await sleep(20);
  ok(/Food/.test(d.getElementById('sheet').textContent) && /Drinks/.test(d.getElementById('sheet').textContent) && d.getElementById('sheet').textContent.indexOf('Food') < d.getElementById('sheet').textContent.indexOf('Drinks'), 'food and drinks: order shows Food, then Drinks (the order they were sold in)');
  var cp = w.MBShift.splitLines(FD);
  ok(cp.food.length === 1 && cp.food[0].name === 'Mocha' && cp.drinks.length === 1 && cp.drinks[0].name === 'Latte', 'food and drinks: only a Food section is food, the rest is not');
  var rt = w.MBPrinter.preview(function (p) { w.MBShift.orderReceipt(p, FD, { type: 'dine', q: 1, cust: '' }); }, 58).split('\n');
  var fi = rt.indexOf('FOOD'), di = rt.indexOf('DRINKS');
  ok(fi > -1 && di > fi && /^-+$/.test(rt[di - 1]), 'food and drinks: receipt has FOOD, a dashed line, then DRINKS');
  var only = w.MBPrinter.preview(function (p) { w.MBShift.orderReceipt(p, [FD[1]], { type: 'dine', q: 1, cust: '' }); }, 58);
  ok(!/FOOD|DRINKS/.test(only), 'food and drinks: no headings when the order has only one kind');

  // 9. Phase 1: double tap and a retry never make two orders
  dom = await pos(base); c = await openCharge(dom); w = c.w; d = c.d;
  var goB = d.getElementById('payGo'); click(w, goB); click(w, goB); click(w, goB);          // three quick taps
  await sleep(80); await readBack(w, d); await sleep(80);
  ok(w.MBShift.sales().length === 1 && w.MBShift.allSales().length === 1, 'double tap: three taps on Charge save one order (' + w.MBShift.sales().length + ')');
  ok(/^P1-000001$/.test(w.MBShift.sales()[0].rno) && /^sale-[0-9a-f-]{36}$/.test(w.MBShift.sales()[0].id), 'double tap: the order has a UUID id and the first number in the series');
  // storage full on the first try: the cart is kept, the order is not lost, the retry saves one order with the same id
  dom = await pos(base); c = await openCharge(dom); w = c.w; d = c.d;
  var realSet = w.Storage.prototype.setItem, failing = true;
  w.Storage.prototype.setItem = function (k, v) { if (failing && k === 'marinabays_sales_v1') throw new w.Error('QuotaExceededError'); return realSet.call(this, k, v); };
  click(w, d.getElementById('payGo')); await sleep(80); await readBack(w, d); await sleep(80);
  ok(w.MBShift.sales().length === 0, 'storage full: no order was saved');
  ok(JSON.parse(w.localStorage.getItem('marinabays_cart_v1')).length === 2, 'storage full: the cart is still there');
  failing = false; var btn = d.getElementById('payGo');
  if (btn) { click(w, btn); await sleep(80); await readBack(w, d); await sleep(80); }
  ok(w.MBShift.sales().length === 1 && /^P1-000001$/.test(w.MBShift.sales()[0].rno), 'retry: one order saved, with the first number (the failed try used none)');
  w.Storage.prototype.setItem = realSet;

  // 10. Phase 2: the order carries the stock it used, a missing recipe is noted, and one short low stock warning shows after the sale
  var stockSeed = Object.assign({}, base, {
    marinabays_dailyinv_v1: { v: 2, sheets: { bar: 'Beans\nMilk' }, days: {}, settings: {} },
    marinabays_recipes_v1: { recipes: [{ id: 'r1', name: 'Latte', itemId: 'k1', size: '', ingredients: [{ n: 'Beans', inv: 'bar|Beans', uses: 1 }] }] },
    marinabays_config_v1: Object.assign(require('./fixtures').config(), { tags: { ask: false }, stock: { waste: [], adj: [], min: { 'bar|Beans': 3 } } }),
    marinabays_stockmv_v1: { days: { '2026-12-01': [{ id: 'mv-seed', t: 1000, k: 'in', item: 'bar|Beans', q: 4, dev: 'x' }] } } });
  dom = await pos(stockSeed); c = await openCharge(dom); w = c.w; d = c.d;
  click(w, d.getElementById('payGo')); await sleep(80); await readBack(w, d); await sleep(1500);
  s = lastSale(w);
  ok(s && JSON.stringify(s.inv) === '{"bar|Beans":2}' && JSON.stringify(s.nr) === '["Mocha|Regular"]', 'stock: the order holds what it used (2 beans for 2 lattes) and the line with no recipe (' + (s && JSON.stringify(s.inv) + JSON.stringify(s.nr)) + ')');
  ok(w.MBStock.levels()['bar|Beans'].q === 2, 'stock: the level went from 4 to 2 at once');
  ok(/Low stock: Beans/.test(d.getElementById('toast').textContent), 'stock: one short warning after the sale that took Beans down to its limit (' + d.getElementById('toast').textContent + ')');
  ok(w.MBShift.sales().length === 1, 'stock: the sale was never blocked');

  // 11. Phase 3: "Print again" marks a copy unless the first print failed; a failed print is queued and the order is safe
  dom = await pos(base); c = await openCharge(dom); w = c.w; d = c.d;
  var printed = [], failNext = true;
  w.MBPrinter.print = async function (kind, fn) { var out = []; fn(new Proxy({}, { get: function (t, k) { return function () { out.push([].slice.call(arguments).filter(function (a) { return typeof a === 'string'; }).join(' ')); }; } })); printed.push(out.join('\n')); if (failNext) { failNext = false; return 'Could not print: printer is off'; } return ''; };
  click(w, d.getElementById('payGo')); await sleep(120); await readBack(w, d); await sleep(150);
  var psale = w.MBShift.sales()[0];
  ok(printed.length === 1 && w.MBShift.sales().length === 1, 'print queue: the order is saved even though the first print failed');
  ok(w.MBPrintQ.count() === 1 && w.MBPrintQ.list()[0].order === psale.id, 'print queue: the failed receipt is queued once');
  var pa = d.getElementById('printSale'); if (pa) { click(w, pa); await sleep(150); }
  ok(printed.length === 2 && !/REPRINT/.test(printed[1]) && w.MBPrintQ.count() === 0, 'print queue: Print again prints it as the original (it never printed) and clears the queue');
  pa = d.getElementById('printSale'); if (pa) { click(w, pa); await sleep(150); }
  ok(printed.length === 3 && /REPRINT/.test(printed[2]), 'print queue: pressing Print again after a good print is marked REPRINT (a copy)');

  server.close(); console.log(fail ? fail + ' failed' : 'all ' + pass + ' passed'); process.exit(fail ? 1 : 0);
})().catch(function (e) { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
