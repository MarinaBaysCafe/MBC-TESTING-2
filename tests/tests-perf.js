/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* The POS with a busy shop's worth of saved sales (6,000 orders, about 100,000 pesos a day): the order list, the Orders button and a new sale must stay quick,
   and the totals must stay exact to the centavo. Needs jsdom. Limits are loose on purpose, a slow computer should not fail them. */
var K = require('./jsdom-kit'), ok = K.ok;
(async function () {
  await K.start();
  var N = 6000, now = Date.now(), day = 86400000, sales = [], i;
  for (i = 0; i < N; i++) {
    sales.push({ id: 'sale-' + i, type: 'dine', emp: 'Ana', pos: 'POS 1', rno: '#1-' + (i + 1), t: now - (N - i) * (25 * day / N), shift: 1 + Math.floor(i / 240), n: (i % 240) + 1, q: (i % 240) + 1,
      lines: [{ name: 'Latte', opt: '16 oz iced', price: 120.55, addons: [{ n: 'Pearls', p: 20 }], note: '', qty: 3, cup: '16oz dabba', lid: 'Flat lids', cat: 'captains-brew', itemId: 'flagship', optIdx: 0 }],
      gross: 421.65, disc: 0, net: 421.65, pay: 'cash', ca: 421.65, pays: [], discs: [], tend: 500, change: 78.35, cor: 0 });
  }
  var hist = [], cnt = Math.ceil(N / 240);
  for (i = 1; i <= cnt; i++) hist.push({ no: i, openedAt: now - (cnt - i + 1) * day, closedAt: now - (cnt - i) * day, start: 1000, actual: 5000, net: 100000, openedBy: 'Ana', pos: 'POS 1', id: 'sh' + i });
  var dom = await K.open('apps/pos/', { wait: 1500, seed: {
    marinabays_sales_v1: { sales: sales }, marinabays_config_v1: { tags: { ask: false } },
    marinabays_shifts_v1: { nextNo: cnt + 2, cur: { no: cnt + 1, openedAt: now - 3600000, start: 1000, openedBy: 'Ana', pos: 'POS 1', id: 'shcur' }, hist: hist },
    marinabays_cart_v1: [{ name: 'Latte', opt: '16 oz', price: 120, addons: [], note: '', qty: 2, k: 'k1' }] } });
  var w = dom.window, d = w.document, S = w.MBShift;
  ok(dom.errors.length === 0 && S.sales().length === N, 'busy shop: POS opens with ' + N + ' saved orders and no errors');
  var t0 = w.performance.now(); for (i = 0; i < 20000; i++) S.phDate(now - i * 1000000); var tDate = w.performance.now() - t0;
  ok(tDate < 400, 'busy shop: 20,000 date look-ups took ' + Math.round(tDate) + ' ms (under 400)');
  t0 = w.performance.now(); K.click(w, d.getElementById('ordBtn')); var tOrd = w.performance.now() - t0;
  ok(tOrd < 400 && d.querySelectorAll('#sheet button[data-oid]').length >= 1, 'busy shop: Orders list opened in ' + Math.round(tOrd) + ' ms (under 400)');
  K.click(w, d.querySelector('#sheet [data-close].primary'));
  // a new sale, through the real screens
  K.click(w, d.getElementById('openCart')); await K.sleep(20); K.click(w, d.getElementById('chargeBtn')); await K.sleep(20);
  t0 = w.performance.now(); K.click(w, d.getElementById('payGo')); await K.sleep(60); var tSale = w.performance.now() - t0 - 60;
  for (var rb = 0; rb < 2; rb++) { await K.sleep(20); var cb = d.querySelector('[data-cb="1"]'); if (!cb) break; K.click(w, cb); }   // Charge: read-back and payment pop-ups
  await K.sleep(40);
  var last = S.sales()[S.sales().length - 1];
  ok(S.sales().length === N + 1 && last.net === 240 && /Sale saved/.test(d.getElementById('sheet').textContent), 'busy shop: new sale saved with ' + N + ' orders already stored');
  ok(tSale < 600, 'busy shop: the sale took about ' + Math.max(0, Math.round(tSale)) + ' ms to save (under 600)');
  // the saved total survives a reload
  var raw = JSON.parse(w.localStorage.getItem('marinabays_sales_v1'));
  ok(raw.sales.length === N + 1, 'busy shop: all orders are in storage after the sale');
  // money stays exact to the centavo for a big day
  var tot = 0, c = 0; raw.sales.forEach(function (s) { c += Math.round(s.net * 100); }); tot = c / 100;
  ok(tot === Math.round((N * 421.65 + 240) * 100) / 100, 'busy shop: the sum of ' + (N + 1) + ' orders is exact: ' + tot.toFixed(2));
  K.done();
})().catch(function (e) { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
