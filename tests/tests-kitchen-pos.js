/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* The POS with the kitchen: Charge asks two things first, the sale makes a kitchen ticket (food only), the done screen shows the
   kitchen line and the two copies, and Mark corrected / Delete / Correct order change the ticket. Needs jsdom. */
var K = require('./jsdom-kit'), FX = require('./fixtures'), ok = K.ok, sleep = K.sleep;
function q(d, s) { return d.querySelector(s); }
var LATTE = { name: 'Latte', opt: '16 oz', price: 120, addons: [], note: '', qty: 1, k: 'k1', cat: 'c1' };     // Drinks section: not food
var MOCHA = { name: 'Mocha', opt: 'Regular', price: 100, addons: [], note: 'less sugar', qty: 2, k: 'k2', cat: 'c2' };   // Food section: food
function kitchen(w) { return JSON.parse(w.localStorage.getItem('marinabays_kitchen_v1') || '{"tickets":[]}').tickets; }
async function openPos(lines) {
  var dom = await K.open('apps/pos/', { wait: 900, seed: {
    marinabays_cart_v1: lines, marinabays_menu_v1: FX.menu(), marinabays_config_v1: Object.assign(FX.config(), { tags: { ask: false } }) } });
  dom.window.MBShift.start(100, 'Ana');
  return dom;
}
// Charge: the read-back and the payment pop-ups, both confirmed
async function charge(w, d) {
  K.click(w, d.getElementById('openCart')); await sleep(30);
  K.click(w, d.getElementById('chargeBtn')); await sleep(30);
  K.click(w, d.getElementById('payGo')); await sleep(30);
  var first = !!q(d, '.mdl [data-cb="1"]');
  var readBack = q(d, '.mdl [data-cb="1"]'); if (readBack) K.click(w, readBack); await sleep(30);
  var pay = q(d, '.mdl [data-cb="1"]'); if (pay) K.click(w, pay); await sleep(60);
  return first;
}

(async function () {
  await K.start();

  // ---- a sale with food: two pop-ups first, then the sale, then a kitchen ticket with the food only
  var dom = await openPos([LATTE, MOCHA]), w = dom.window, d = w.document;
  ok(dom.errors.length === 0, 'POS opens with no errors (' + dom.errors.join(' | ') + ')');
  var first = await charge(w, d);
  ok(first, 'Charge first shows the read-back pop-up (Read the order back)');
  var sales = w.MBShift.sales();
  ok(sales.length === 1 && sales[0].rno && /^#1-01-\d{6}$/.test(sales[0].rno), 'after the two pop-ups the sale is saved with the new receipt number: ' + (sales[0] && sales[0].rno));
  var t = kitchen(w);
  ok(t.length === 1 && t[0].lines.length === 1 && t[0].lines[0].name === 'Mocha' && t[0].lines[0].qty === 2, 'one kitchen ticket with the food only (the Latte is not on it)');
  ok(t[0].lines[0].note === 'less sugar' && t[0].type === 'dine' && t[0].rno === sales[0].rno, 'the ticket has the note, the type and the same receipt number');
  var done = d.getElementById('sheet').textContent;
  ok(/Sale saved/.test(done), 'the done screen opens');
  ok(!!q(d, 'button[data-pr="bar"]') && /Print Bar Copy/.test(q(d, 'button[data-pr="bar"]').textContent), 'Print Bar Copy is on the done screen');
  ok(!!q(d, 'button[data-pr="kit"]') && /Print Kitchen Copy/.test(q(d, 'button[data-pr="kit"]').textContent), 'Print Kitchen Copy is there because the order has food');
  var st = q(d, '#kStat');
  ok(!!st && /^Not sent: /.test(st.textContent) && !!q(d, '#kStat #kRetry'), 'not signed in on this test phone: the line says not sent and offers Retry: "' + (st && st.textContent) + '"');

  // ---- a drinks-only sale: no kitchen ticket and no kitchen copy
  dom = await openPos([LATTE]); w = dom.window; d = w.document;
  await charge(w, d);
  ok(kitchen(w).length === 0, 'a drinks-only order sends nothing to the kitchen');
  ok(!q(d, 'button[data-pr="kit"]') && !!q(d, 'button[data-pr="bar"]'), 'drinks only: no Print Kitchen Copy, Print Bar Copy still there');
  ok(q(d, '#kStat') && /No food/.test(q(d, '#kStat').textContent), 'the kitchen line says there is no food');

  // ---- Mark corrected and Delete make the ticket VOID (through the Orders screen)
  dom = await openPos([MOCHA]); w = dom.window; d = w.document;
  await charge(w, d);
  var id = w.MBShift.sales()[0].id;
  ok(w.MBShift.markCorrected(id, true) === true, 'Mark corrected works (the order is kept, marked Corrected)');
  var tk = kitchen(w)[0];
  ok(tk && tk.void === 1 && tk.voidWhy === 'corrected', 'Mark corrected: the ticket shows VOID (corrected)');
  dom = await openPos([MOCHA]); w = dom.window; d = w.document;
  await charge(w, d);
  id = w.MBShift.sales()[0].id;
  ok(w.MBShift.deleteSale(id), 'Delete works on an order of the open shift');
  tk = kitchen(w).filter(function (x) { return x.oid === id; })[0];
  ok(tk && tk.void === 1 && tk.voidWhy === 'deleted', 'Delete: the ticket shows VOID (deleted)');

  // ---- Correct order: the new order updates the same ticket (UPDATED), it does not void it
  dom = await openPos([MOCHA]); w = dom.window; d = w.document;
  await charge(w, d);
  var old = w.MBShift.sales()[0];
  var fixed = w.MBShift.makeSale([MOCHA, Object.assign({}, MOCHA, { name: 'Croissant', opt: '', k: 'k3', qty: 1 })], { disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 500 }], type: 'dine' });
  fixed.fix = old.id;
  ok(w.MBShift.addSale(fixed) && w.MBShift.markCorrected(old.id, true, true), 'Correct order saves the new order and marks the old one Corrected');
  // the POS sends it the same way charge.js does
  w.MBKitchen.send(fixed);
  tk = kitchen(w)[0];
  ok(tk.rev === 1 && tk.void === 0 && tk.lines.some(function (l) { return l.name === 'Mocha' && l.hl === 0; }), 'Correct order: the ticket is UPDATED, unchanged food is not highlighted');
  ok(tk.ids.indexOf(old.id) > -1 && tk.ids.indexOf(fixed.id) > -1, 'the ticket follows both orders');

  // ---- the POS line when cloud is off on this phone

  K.ok(true, 'kitchen POS flow finished');
  console.log(K.fail ? K.fail + ' failed' : 'all ' + K.pass + ' passed');
  process.exit(K.fail ? 1 : 0);
})().catch(function (e) { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
