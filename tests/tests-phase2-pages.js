/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Phase 2 on the real pages (jsdom): the Stock page (levels, low limit, waste, stock in, count with differences, reports, CSV, cashier sees waste only),
   the recipe link, the reason codes in Settings, and the low stock bar on Home. Fake browser only, never real data. Needs jsdom. */
var K = require('./jsdom-kit'), ok = K.ok, sleep = K.sleep;
var LISTS = { v: 2, sheets: { bar: '# Drinks\nMilk\nBeans', kitchen: 'Bread', stock: 'Milk' }, days: {}, settings: {} };
var RECIPES = { recipes: [{ id: 'r1', name: 'Latte', itemId: 'i1', size: '', ingredients: [{ n: 'Milk', a: '200', u: 'ml', c: '', inv: 'bar|Milk', uses: '0.2' }, { n: 'Ice', a: '5', u: 'cubes', c: '' }] }] };
var MENU = { categories: [{ id: 'c1', name: 'Coffee', group: 'Drinks', sizes: [], optionGroups: [] }], items: [{ id: 'i1', cat: 'c1', name: 'Latte', desc: '', options: [{ label: '12 oz', price: 100 }, { label: '16 oz', price: 120 }] }], addonGroups: [] };
function order(i, inv, nr) { var o = { id: 'sale-' + i, rno: 'P1-00000' + i, t: Date.now() - 1000 * (10 - i), shift: 1, n: i, q: i, lines: [{ name: 'Latte', opt: '', itemId: 'i1', price: 100, qty: 1, addons: [] }, { name: 'Tea', opt: 'Hot', itemId: 'i9', price: 50, qty: 1, addons: [] }], gross: 150, disc: 0, net: 150, pay: 'cash', pays: [], discs: [], v: 1, u: 1, sv: 2 }; if (inv) o.inv = inv; if (nr) o.nr = nr; return o; }
function base() {
  return { marinabays_dailyinv_v1: LISTS, marinabays_recipes_v1: RECIPES, marinabays_menu_v1: MENU,
    marinabays_sales_v1: { sales: [order(1, { 'bar|Milk': 0.2 }, ['Tea|Hot']), order(2, { 'bar|Milk': 0.2 }, ['Tea|Hot'])] },
    marinabays_shifts_v1: { nextNo: 2, hist: [], cur: { id: 'shift-a', no: 1, openedAt: Date.now() - 60000, openedBy: 'Ana', startCash: 100, pos: 'POS 1' } } };
}
function js(w, k) { return JSON.parse(w.localStorage.getItem(k)); }
function setv(w, el, v) { el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); el.dispatchEvent(new w.Event('change', { bubbles: true })); }
(async function () {
  await K.start();
  var dom = await K.open('apps/stock/', { seed: base(), wait: 1000 }), w = dom.window, d = w.document, $ = function (id) { return d.getElementById(id); };
  ok(dom.errors.length === 0, 'stock: opens with no script errors (' + dom.errors.join('|') + ')');
  var rows = [].map.call(d.querySelectorAll('#lvList .row'), function (r) { return r.textContent.replace(/\s+/g, ' ').trim(); });
  ok(rows.length === 4 && rows.some(function (r) { return /^Milk.*-0\.4$/.test(r); }), 'levels: the items from the Bar, Kitchen and Stockroom lists, with what two sales used (' + rows.join(' | ') + ')');
  ok(/4 items/.test($('lvSummary').textContent) && /below zero/.test($('lvSummary').textContent), 'levels: the summary says how many are below zero');
  // low limit
  K.click(w, d.querySelector('#lvList .row[data-k="bar|Milk"]')); await sleep(50);
  ok(!$('limitForm').hidden && /Bar · Milk/.test($('limitLabel').textContent), 'limit: tapping an item opens its limit box');
  setv(w, $('limitIn'), '3'); K.click(w, $('limitSave')); await sleep(50);
  ok(js(w, 'marinabays_config_v1').stock.min['bar|Milk'] === 3 && /Saved/.test($('limitMsg').textContent), 'limit: saved in the settings');
  // stock in
  K.click(w, d.querySelector('#tabs button[data-v="move"]')); await sleep(30);
  var kinds = [].map.call(d.querySelectorAll('#kinds button'), function (b) { return b.textContent; }); ok(kinds.join() === 'Stock in,Waste,Adjust,Move', 'move: a manager has all four');
  K.click(w, d.querySelector('#kinds button[data-k="in"]')); await sleep(30);
  setv(w, $('mvItem'), 'bar|Milk'); setv(w, $('mvQty'), '10'); setv(w, $('mvSup'), 'Grocer'); setv(w, $('mvCost'), '450'); K.click(w, $('mvSave')); await sleep(50);
  var mv = js(w, 'marinabays_stockmv_v1'), days = Object.keys(mv.days), e = mv.days[days[0]][0];
  ok(e.k === 'in' && e.q === 10 && e.sup === 'Grocer' && e.cost === 450 && /^mv-/.test(e.id) && e.dev, 'move: stock in saved with supplier, cost, a UUID id and the phone id');
  ok(/Stock in saved/.test($('mvMsg').textContent), 'move: it says what was saved');
  // waste needs a reason
  K.click(w, d.querySelector('#kinds button[data-k="waste"]')); await sleep(30);
  setv(w, $('mvItem'), 'bar|Milk'); setv(w, $('mvQty'), '1'); K.click(w, $('mvSave')); await sleep(30);
  ok(/Choose a reason/.test($('mvMsg').textContent) && js(w, 'marinabays_stockmv_v1').days[days[0]].length === 1, 'waste: refused without a reason, nothing saved');
  setv(w, $('mvWhy'), 'Spilled'); K.click(w, $('mvSave')); await sleep(30);
  ok(js(w, 'marinabays_stockmv_v1').days[days[0]].length === 2 && js(w, 'marinabays_stockmv_v1').days[days[0]][1].why === 'Spilled', 'waste: saved with the reason');
  // count
  K.click(w, d.querySelector('#tabs button[data-v="count"]')); await sleep(50);
  var inp = d.querySelector('#cntList input[data-ck="bar|Milk"]'); ok(!!inp, 'count: lists the items with the expected level');
  setv(w, inp, '8'); K.click(w, $('cntSave')); await sleep(80);
  ok(/Count saved for 1 item/.test($('cntMsg').textContent) && /8\.6/.test($('cntResult').textContent) && /-0\.6/.test($('cntResult').textContent), 'count: shows expected 8.6, counted 8 and the difference -0.6 (' + $('cntResult').textContent.replace(/\s+/g, ' ').slice(0, 80) + ')');
  // reports
  K.click(w, d.querySelector('#tabs button[data-v="reports"]')); await sleep(50);
  ok(/Tea/.test($('rpNoRecipe').textContent) && /2 sold/.test($('rpNoRecipe').textContent), 'reports: No recipe lists Tea sold twice');
  ok(/Ice/.test($('rpUnlinked').textContent), 'reports: the recipe ingredient with no stock item is listed');
  ok(/-0\.6/.test($('rpVar').textContent) && /Stock in/.test($('rpMoves').textContent) && /Waste/.test($('rpMoves').textContent), 'reports: count difference and movements are listed');
  K.click(w, $('rpCsv')); await sleep(80);
  ok(/^marina-bays-stock-movements-.*\.csv$/.test(w.__downloaded || ''), 'reports: the CSV is downloaded');
  var csv = await new Promise(function (r) { var f = new w.FileReader(); f.onload = function () { r(f.result); }; f.readAsText(w.__blob); });
  ok(csv.split('\r\n').length === 4 && /Stock in/.test(csv) && /Spilled/.test(csv) && /Grocer/.test(csv), 'reports: the CSV has the header and all 3 movements');
  ok(js(w, 'marinabays_sales_v1').sales.length === 2, 'stock: the orders are untouched');
  w.close();

  // a cashier phone: waste only
  var cs = base(); cs.marinabays_role_v1 = { role: 'cashier' };
  dom = await K.open('apps/stock/', { seed: cs, wait: 1000 }); w = dom.window; d = w.document; $ = function (id) { return d.getElementById(id); };
  ok(dom.errors.length === 0 && d.documentElement.classList.contains('mb-limited'), 'cashier: the phone is limited');
  var ck = [].map.call(d.querySelectorAll('#kinds button'), function (b) { return b.textContent; }); ok(ck.join() === 'Waste', 'cashier: only Waste can be recorded (' + ck + ')');
  ok(d.getElementById('v-move').classList.contains('on') && !d.getElementById('v-levels').classList.contains('on'), 'cashier: opens on the waste form');
  setv(w, $('mvItem'), 'bar|Milk'); setv(w, $('mvQty'), '2'); setv(w, $('mvWhy'), 'Dropped'); K.click(w, $('mvSave')); await sleep(60);
  var cm = js(w, 'marinabays_stockmv_v1'); ok(cm && cm.days[Object.keys(cm.days)[0]][0].k === 'waste', 'cashier: waste saved'); w.close();

  // recipe link
  dom = await K.open('apps/recipes/', { seed: base(), wait: 1000 }); w = dom.window; d = w.document; $ = function (id) { return d.getElementById(id); };
  ok(dom.errors.length === 0, 'recipes: opens with no script errors (' + dom.errors.join('|') + ')');
  K.click(w, d.querySelector('#rlist button[data-id="r1"]')); await sleep(80);
  var edit = d.getElementById('editBtn'); if (edit) { K.click(w, edit); await sleep(80); }
  var sel = d.querySelector('#ings .g-i'); ok(!!sel, 'recipes: each ingredient has a stock item pick');
  if (sel) {
    var opts = [].map.call(sel.querySelectorAll('option'), function (o) { return o.value; });
    ok(opts.indexOf('bar|Milk') > -1 && opts.indexOf('kitchen|Bread') > -1 && opts.indexOf('stock|Milk') > -1, 'recipes: the pick list has the Bar, Kitchen and Stockroom items (' + opts.join(',') + ')');
    ok(sel.value === 'bar|Milk' && d.querySelector('#ings .g-s').value === '0.2', 'recipes: the saved link and uses show');
    var sels = d.querySelectorAll('#ings .g-i'); setv(w, sels[1], 'kitchen|Bread'); /* uses left empty */
    K.click(w, d.getElementById('saveBtn')); await sleep(100);
    var rr = js(w, 'marinabays_recipes_v1').recipes[0]; ok(rr.ingredients[0].inv === 'bar|Milk' && rr.ingredients[0].uses === '0.2' && rr.ingredients[1].inv === 'kitchen|Bread', 'recipes: the link and the uses are saved with the recipe');
    ok(/no Uses number/.test(d.getElementById('toast').textContent), 'recipes: it warns that a link with no Uses number takes nothing off the stock (' + d.getElementById('toast').textContent + ')');
  }
  w.close();

  // settings reasons
  dom = await K.open('apps/settings/', { seed: {}, wait: 1000 }); w = dom.window; d = w.document; $ = function (id) { return d.getElementById(id); };
  ok(dom.errors.length === 0 && /Spoiled/.test($('whyWaste').placeholder), 'settings: the reasons box shows the built in list');
  setv(w, $('whyWaste'), 'Burnt\nDropped\nburnt'); K.click(w, $('whySave')); await sleep(60);
  ok(JSON.stringify(js(w, 'marinabays_config_v1').stock.waste) === '["Burnt","Dropped"]' && /saved/i.test($('whyMsg').textContent), 'settings: waste reasons saved, no repeats'); w.close();
  var s2 = base(); s2.marinabays_config_v1 = { stock: { waste: ['Burnt', 'Dropped'], adj: [], min: {} } };
  dom = await K.open('apps/stock/', { seed: s2, wait: 1000 }); w = dom.window; d = w.document; $ = function (id) { return d.getElementById(id); };
  K.click(w, d.querySelector('#tabs button[data-v="move"]')); await sleep(30); K.click(w, d.querySelector('#kinds button[data-k="waste"]')); await sleep(30);
  ok([].map.call($('mvWhy').options, function (o) { return o.text; }).join() === 'Choose a reason,Burnt,Dropped', 'stock: the waste form offers your own reasons'); w.close();

  // home bar
  var hs = base(); hs.marinabays_config_v1 = { stock: { waste: [], adj: [], min: { 'bar|Milk': 5 } } }; hs.marinabays_stockmv_v1 = { days: { '2026-12-11': [{ id: 'mv-1', t: Date.now() - 5000, k: 'in', item: 'bar|Milk', q: 5, dev: 'x' }] } };
  dom = await K.open('apps/home/', { seed: hs, wait: 1200 }); w = dom.window; d = w.document;
  ok(dom.errors.length === 0 && !d.getElementById('stockBar').hidden && /1 stock item is low: Milk/.test(d.getElementById('stockBar').textContent) && /Selling is not stopped/.test(d.getElementById('stockBar').textContent), 'home: a bar says Milk is low and that selling is not stopped (' + d.getElementById('stockBar').textContent + ')');
  w.close();
  dom = await K.open('apps/home/', { seed: base(), wait: 1000 }); w = dom.window; d = w.document;
  ok(!d.getElementById('stockBar').hidden && !/ low/.test(d.getElementById('stockBar').textContent) && /below zero/.test(d.getElementById('stockBar').textContent), 'home: with no limit set it only mentions items below zero, not low ones'); w.close();
  var clean = base(); clean.marinabays_sales_v1 = { sales: [] };
  dom = await K.open('apps/home/', { seed: clean, wait: 1000 }); w = dom.window; d = w.document;
  ok(d.getElementById('stockBar').hidden, 'home: no bar when there is nothing to warn about'); w.close();
  K.done();
})().catch(function (e) { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
