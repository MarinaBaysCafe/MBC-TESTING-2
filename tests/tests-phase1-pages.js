/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Phase 1 on the real pages (jsdom): the Deleted list and Restore on the Data page, Start fresh moving everything to Deleted instead of erasing,
   Test mode, the "Update needed" and "TEST MODE" bars, and ending a shift with held orders. Fake browser only, never real data. Needs jsdom. */
var K = require('./jsdom-kit'), ok = K.ok, sleep = K.sleep;
function dump(w) { var o = {}; for (var i = 0; i < w.localStorage.length; i++) { var k = w.localStorage.key(i); o[k] = w.localStorage.getItem(k); } return o; }
function stored(w, k) { return JSON.parse(w.localStorage.getItem(k)); }
// build a device with two closed shifts (2 and 1 orders) by using the real library inside a page
async function seedDevice() {
  var dom = await K.open('apps/data/', { seed: {}, wait: 800 }), w = dom.window, S = w.MBShift;
  var line = { name: 'Latte', opt: '16 oz', price: 100, qty: 1, addons: [] };
  function sell() { var s = S.makeSale([line], { disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 100 }], type: 'dine' }); S.addSale(s); return s; }
  S.start(500, 'Ana'); sell(); sell(); S.close('Ana', 700); S.start(100, 'Bo'); sell(); S.close('Bo', 200);
  var seed = dump(w); w.close(); return seed;
}
(async function () {
  await K.start();
  var seed = await seedDevice();

  // Deleted list and restore
  var dom = await K.open('apps/data/', { seed: seed, wait: 900 }), w = dom.window, d = w.document;
  ok(/Nothing is deleted/.test(d.getElementById('delInfo').textContent), 'data: nothing is listed as deleted at first');
  ok(w.MBShift.deleteShift(1, { by: 'Manager', why: 'Test order', mgr: true }), 'data: a shift is deleted (soft)'); var seed2 = dump(w); w.close();
  dom = await K.open('apps/data/', { seed: seed2, wait: 900 }); w = dom.window; d = w.document;
  ok(dom.errors.length === 0, 'data: opens with a deleted shift, no script errors (' + dom.errors.join('|') + ')');
  ok(/1 item is deleted/.test(d.getElementById('delInfo').textContent) && /Shift 1/.test(d.getElementById('delList').textContent) && /Test order/.test(d.getElementById('delList').textContent), 'data: the Deleted list shows the shift, who and why');
  ok(w.MBShift.sales().length === 1 && stored(w, 'marinabays_sales_v1').sales.length === 3, 'data: only the live shift counts, but all 3 orders are still stored');
  K.click(w, d.querySelector('#delList [data-rs]')); await sleep(300);
  ok(w.MBShift.sales().length === 3 && w.MBShift.shifts().hist.length === 2, 'data: Restore brings the shift and its orders back');
  ok(/Nothing is deleted/.test(d.getElementById('delInfo').textContent), 'data: the list is empty again');
  var lg = JSON.parse(w.localStorage.getItem('marinabays_audit_v1') || '[]'); ok(lg.length && lg[0].a === 'Restore shift' && lg[0].af && lg[0].af.status === 'active', 'data: the restore is in the activity log with before and after');
  w.close();

  // Start fresh moves everything to Deleted
  dom = await K.open('apps/data/', { seed: seed, wait: 900 }); w = dom.window; d = w.document;
  var before = stored(w, 'marinabays_sales_v1').sales.length;
  var ct = d.getElementById('confirmText'); ct.value = 'RESET'; ct.dispatchEvent(new w.Event('input', { bubbles: true }));
  [].forEach.call(d.querySelectorAll('.check input'), function (c) { if (c.id !== 'rSales') c.checked = false; });
  K.click(w, d.getElementById('resetBtn')); await sleep(200);
  ok(!!d.getElementById('mdlOk') && !!d.getElementById('mdlWhy') && !!d.getElementById('mdlNote'), 'start fresh: asks for a reason (a list and a details line)');
  K.click(w, d.getElementById('mdlOk')); await sleep(400);
  var all = stored(w, 'marinabays_sales_v1').sales, sh = stored(w, 'marinabays_shifts_v1');
  ok(all.length === before && all.every(function (x) { return x.del && x.del.why; }), 'start fresh: all ' + before + ' orders are still stored, every one marked Deleted with a reason');
  ok(sh.hist.length === 2 && sh.hist.every(function (h) { return h.del; }) && sh.nextNo >= 3, 'start fresh: the shift reports are kept, marked Deleted, and numbering carries on');
  ok(w.MBShift.sales().length === 0 && w.MBShift.shifts().hist.length === 0, 'start fresh: sales and reports are empty');
  var lg2 = JSON.parse(w.localStorage.getItem('marinabays_audit_v1') || '[]'); ok(lg2.some(function (x) { return x.a === 'Delete all sales and shifts' && x.bf && x.af; }), 'start fresh: the activity log has it');
  w.close();

  // Start fresh is refused while a shift is open
  var seed3 = JSON.parse(JSON.stringify(seed)); var sh3 = JSON.parse(seed3.marinabays_shifts_v1); sh3.cur = { id: 'shift-x', no: 9, openedAt: Date.now(), openedBy: 'Cy', startCash: 1, pos: 'POS 1' }; seed3.marinabays_shifts_v1 = JSON.stringify(sh3);
  dom = await K.open('apps/data/', { seed: seed3, wait: 900 }); w = dom.window; d = w.document;
  ct = d.getElementById('confirmText'); ct.value = 'RESET'; ct.dispatchEvent(new w.Event('input', { bubbles: true }));
  K.click(w, d.getElementById('resetBtn')); await sleep(300);
  ok(!d.getElementById('mdlOk') && stored(w, 'marinabays_sales_v1').sales.every(function (x) { return !x.del; }), 'start fresh: with a shift open nothing is deleted'); w.close();

  // Test mode
  dom = await K.open('apps/data/', { seed: {}, wait: 900 }); w = dom.window; d = w.document;
  K.click(w, d.getElementById('testToggle')); await sleep(200); K.click(w, d.getElementById('mdlOk')); await sleep(200);
  ok(w.localStorage.getItem('marinabays_testmode_v1') === '1', 'test mode: turned on from the Data page'); w.close();
  dom = await K.open('apps/shift/', { seed: { marinabays_testmode_v1: '1' }, wait: 900 }); w = dom.window; d = w.document;
  ok(!!d.getElementById('mbTestMode') && /TEST MODE/.test(d.getElementById('mbTestMode').textContent), 'test mode: a TEST MODE bar shows on every page'); w.close();
  dom = await K.open('apps/shift/', { seed: {}, wait: 800 }); w = dom.window; d = w.document;
  ok(!d.getElementById('mbTestMode') && !d.getElementById('mbUpdateNeeded'), 'normal mode: no bar'); w.close();

  // Update needed bar
  dom = await K.open('apps/pos/', { seed: { marinabays_schema_v1: { v: 99 } }, wait: 900 }); w = dom.window; d = w.document;
  ok(!!d.getElementById('mbUpdateNeeded') && /Update needed/.test(d.getElementById('mbUpdateNeeded').textContent), 'update needed: a bar shows when the data is newer than the app');
  ok(w.MBShift.start(1, 'Ana') !== undefined && w.localStorage.getItem('marinabays_shifts_v1') === null, 'update needed: nothing is saved'); w.close();

  // Ending a shift with a held order is blocked
  var live = { marinabays_shifts_v1: { nextNo: 2, hist: [], cur: { id: 'shift-a', no: 1, openedAt: Date.now() - 60000, openedBy: 'Ana', startCash: 500, pos: 'POS 1' } }, marinabays_held_v1: [{ id: 'h1', cart: [], t: 1 }] };
  dom = await K.open('apps/shift/', { seed: live, wait: 1000 }); w = dom.window; d = w.document;
  K.click(w, d.getElementById('endBtn')); await sleep(200);
  var act = d.getElementById('enActual'); if (act) { act.value = '500'; act.dispatchEvent(new w.Event('input', { bubbles: true })); }
  K.click(w, d.getElementById('enOnly')); await sleep(300);
  ok(w.MBShift.current() != null && /held in the POS/.test(d.getElementById('toast').textContent), 'end shift: a held order blocks it, with a clear message (' + d.getElementById('toast').textContent + ')');
  w.close();
  live.marinabays_held_v1 = [];
  dom = await K.open('apps/shift/', { seed: live, wait: 1000 }); w = dom.window; d = w.document;
  K.click(w, d.getElementById('endBtn')); await sleep(200); act = d.getElementById('enActual'); act.value = '500'; act.dispatchEvent(new w.Event('input', { bubbles: true }));
  K.click(w, d.getElementById('enOnly')); await sleep(400);
  ok(w.MBShift.current() == null && w.MBShift.shifts().hist.length === 1, 'end shift: with nothing held it ends as before'); w.close();
  K.done();
})().catch(function (e) { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
