/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* The POS screens added in the POS update (edit an order line, the Change box) and the "waiting to sync" chip. Needs jsdom. */
var K = require('./jsdom-kit'), FX = require('./fixtures'), ok = K.ok, sleep = K.sleep;
function q(d, s) { return d.querySelector(s); }
function cart(w) { return JSON.parse(w.localStorage.getItem('marinabays_cart_v1') || '[]'); }
var LATTE = { name: 'Latte', opt: '16 oz', price: 120, addons: [], note: '', qty: 2, k: 'i1|0||', itemId: 'i1', optIdx: 0 };
var MOCHA = { name: 'Mocha', opt: 'Regular', price: 5, addons: [], note: '', qty: 1, k: 'k2' };       // not on the menu: it can still be edited
function seed(lines, extra) { var s = { marinabays_cart_v1: lines, marinabays_menu_v1: FX.menu(), marinabays_config_v1: Object.assign(FX.config(), { tags: { ask: false } }) }; Object.keys(extra || {}).forEach(function (k) { s[k] = extra[k]; }); return s; }
async function open(lines) { var dom = await K.open('apps/pos/', { wait: 900, seed: seed(lines) }); dom.window.MBShift.start(100, 'Ana'); return dom; }

(async function () {
  await K.start();

  // ---- edit an order line
  var dom = await open([LATTE, MOCHA]), w = dom.window, d = w.document;
  ok(dom.errors.length === 0, 'POS opens with no errors (' + dom.errors.join(' | ') + ')');
  K.click(w, d.getElementById('openCart')); await sleep(40);
  ok(d.querySelectorAll('.line[data-edit]').length === 2, 'the order shows both lines, each one can be tapped to edit');
  K.click(w, q(d, '.line[data-edit="0"] .l1')); await sleep(40);
  ok(/Edit this item/.test(d.getElementById('sheet').textContent) && /Latte/.test(d.getElementById('sheet').textContent), 'tapping a line opens its edit sheet');
  ok(/₱240/.test(q(d, '#edSave').textContent), 'the Save button shows the line total (2 x 120 = 240)');
  K.click(w, q(d, '[data-edq="1"]')); await sleep(10);
  ok(q(d, '#edQty').textContent === '3' && /₱360/.test(q(d, '#edSave').textContent), 'one more: quantity 3, Save shows 360');
  K.click(w, q(d, '[data-edq="-1"]')); K.click(w, q(d, '[data-edq="-1"]')); await sleep(10);
  ok(q(d, '#edQty').textContent === '1' && /₱120/.test(q(d, '#edSave').textContent), 'two fewer: quantity 1, Save shows 120');
  K.click(w, q(d, '[data-edq="1"]')); K.click(w, q(d, '[data-edq="1"]')); K.click(w, q(d, '[data-edq="1"]'));
  K.type(w, q(d, '#edNote'), 'less sugar'); K.click(w, q(d, '#edSave')); await sleep(40);
  var c = cart(w); ok(c[0].qty === 4 && c[0].note === 'less sugar' && c[0].price === 120, 'saved: quantity 4 and the note are in the order, the price did not change');
  ok(/₱485/.test(d.getElementById('cartTotal').textContent) || /485/.test(d.getElementById('sheet').textContent), 'the order total follows the edit (4 x 120 + 5 = 485)');

  if (!q(d, '.line[data-edit="0"]')) { K.click(w, d.getElementById('openCart')); await sleep(40); }
  K.click(w, q(d, '.line[data-edit="0"] .l1')); await sleep(40);
  var big = q(d, 'input[name="eopt"][value="1"]');
  ok(!!big, 'a menu item offers its other size in the edit sheet');
  if (big) { K.click(w, big); await sleep(10); ok(/₱560/.test(q(d, '#edSave').textContent), 'the other size changes the line price (4 x 140 = 560)'); K.click(w, q(d, '#edSave')); await sleep(40); c = cart(w); ok(c[0].price === 140 && /22/.test(c[0].opt), 'saved: price 140 and the 22 oz size'); }

  K.click(w, q(d, '.line[data-edit="1"] .l1')); await sleep(40);
  K.click(w, q(d, '[data-edrm]')); await sleep(60);
  ok(cart(w).length === 1 && cart(w)[0].name === 'Latte', 'Remove item takes the line out of the order');
  w.close();

  // ---- the Change box on the Charge sheet
  dom = await open([{ name: 'Latte', opt: '16 oz', price: 120, addons: [], note: '', qty: 2, k: 'k1' }, MOCHA]); w = dom.window; d = w.document;       // total 245
  K.click(w, d.getElementById('openCart')); await sleep(30); K.click(w, d.getElementById('chargeBtn')); await sleep(30);
  var lab = function () { return d.getElementById('chgLabel').textContent; }, val = function () { return d.getElementById('payChange').textContent.replace(/[^0-9.]/g, ''); };
  ok(!!d.getElementById('chgBox'), 'the Charge sheet has a Change box');
  K.type(w, d.getElementById('pm-cash'), '300');
  ok(lab() === 'Change' && Number(val()) === 55 && !d.getElementById('chgBox').classList.contains('warn'), 'paid 300 for 245: Change 55, not marked');
  K.type(w, d.getElementById('pm-cash'), '200');
  ok(lab() === 'Still needed' && Number(val()) === 45 && d.getElementById('chgBox').classList.contains('warn'), 'paid 200 for 245: Still needed 45, marked red');
  K.type(w, d.getElementById('pm-cash'), '245');
  ok(lab() === 'Change' && Number(val()) === 0 && !d.getElementById('chgBox').classList.contains('warn'), 'paid exactly 245: Change 0, not marked');
  K.type(w, d.getElementById('pm-cash'), '500'); K.click(w, d.getElementById('payGo')); await sleep(80);
  for (var rb = 0; rb < 2; rb++) { await sleep(20); var cb = d.querySelector('[data-cb="1"]'); if (!cb) break; K.click(w, cb); }   // Charge: read-back and payment pop-ups
  await sleep(40);
  var s = w.MBShift.sales()[w.MBShift.sales().length - 1];
  ok(s && s.net === 245 && s.tend === 500 && s.change === 255, 'paid 500 for 245: sale saved with change 255');
  ok(/Change/.test(d.querySelector('.bigchg-l').textContent) && /255/.test(d.querySelector('.bigchg').textContent) && /245/.test(d.querySelector('.bigsub').textContent), 'the done screen shows the change big (255) and the total (245)');
  w.close();

  // ---- orders waiting to sync (the chip)
  dom = await open([MOCHA]); w = dom.window; d = w.document;
  var chip = d.getElementById('syncChip'), asked = null, st = { state: 'synced', user: 'a@b.c' }, pend = { sales: 3, shifts: 1 };
  ok(!!chip && chip.hidden, 'the chip is hidden when this device is not signed in to the cloud');
  w.MBCloud = { configured: true, status: function () { return st; }, pending: function (names) { asked = names; return pend; }, onStatus: function () {} };
  w.dispatchEvent(new w.Event('online')); await sleep(10);
  ok(!chip.hidden && chip.textContent === '4 orders waiting to sync' && !/bad/.test(chip.className), 'signed in with 4 waiting: "4 orders waiting to sync"');
  ok(JSON.stringify(asked) === '["sales","shifts"]', 'it only asks about sales and shifts (asking about every list is slow)');
  pend = { sales: 1, shifts: 0 }; w.dispatchEvent(new w.Event('online')); await sleep(10);
  ok(chip.textContent === '1 order waiting to sync', 'one waiting: "1 order waiting to sync"');
  st = { state: 'offline', user: 'a@b.c' }; pend = { sales: 2, shifts: 0 }; w.dispatchEvent(new w.Event('offline')); await sleep(10);
  ok(!chip.hidden && chip.textContent === 'Offline · 2 waiting' && /bad/.test(chip.className), 'offline with 2 waiting: "Offline · 2 waiting", marked red');
  st = { state: 'error', user: 'a@b.c' }; pend = { sales: 0, shifts: 0 }; w.dispatchEvent(new w.Event('online')); await sleep(10);
  ok(chip.textContent === 'Sync problem' && /bad/.test(chip.className), 'a sync problem with nothing waiting: "Sync problem"');
  st = { state: 'synced', user: 'a@b.c' }; w.dispatchEvent(new w.Event('online')); await sleep(10);
  ok(chip.hidden, 'all synced: the chip goes away');
  pend = { sales: 5, shifts: 0 }; w.dispatchEvent(new w.Event('focus')); await sleep(10);
  ok(chip.hidden, 'coming back to the page does not check again within 20 seconds (it would slow the till)');
  st = { state: 'synced', user: null }; pend = { sales: 5, shifts: 0 }; w.dispatchEvent(new w.Event('online')); await sleep(10);
  ok(chip.hidden, 'signed out: the chip stays hidden, the app works on this device alone');
  ok(dom.errors.length === 0, 'no page errors (' + dom.errors.join(' | ') + ')');
  K.done();
})().catch(function (e) { console.log('CRASH', e && e.stack || e); process.exit(1); });
