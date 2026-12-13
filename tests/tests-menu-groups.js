/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* The category list on the Menu home screen: add, rename, reorder, remove, and the pick list in the section editor.
   Test tool only, needs jsdom. Run:  node tests/tests-menu-groups.js */
var kit = require('./jsdom-kit'), ok = kit.ok, sleep = kit.sleep;
var MENU = { categories: [
  { id: 'c1', name: 'Coffee', group: 'Drinks', sizes: [], optionGroups: [] },
  { id: 'c2', name: 'Cakes', group: 'Food', sizes: [], optionGroups: [] },
  { id: 'c3', name: 'Tea', group: 'drinks', sizes: [], optionGroups: [] } ],
  items: [{ id: 'i1', cat: 'c1', name: 'Latte', desc: '', options: [{ label: '12 oz', price: 100 }] }], addonGroups: [] };
function saved(w) { return JSON.parse(w.localStorage.getItem('marinabays_menu_v1')); }
(async function () {
  await kit.start();
  var dom = await kit.open('apps/menu/', { seed: { marinabays_menu_v1: MENU }, wait: 1500 }), w = dom.window, d = w.document, $ = function (id) { return d.getElementById(id); };
  var names = function () { return [].map.call(d.querySelectorAll('#grpList .gcard b'), function (b) { return b.textContent; }); };
  ok(names().join('|') === 'Drinks|Food', 'old menu: the list is read from the sections, Drinks and drinks are one category: ' + names());
  ok(saved(w).groups === undefined, 'reading an old menu does not write anything');
  // add
  kit.click(w, $('addGrp')); await sleep(30);
  kit.type(w, $('gName'), 'Pastries'); kit.click(w, $('saveGroup')); await sleep(60);
  ok(saved(w).groups.join('|') === 'Drinks|Food|Pastries', 'add a category: saved into the menu: ' + (saved(w).groups || []));
  // a name that exists (any case) is refused
  kit.click(w, $('addGrp')); await sleep(30);
  kit.type(w, $('gName'), 'food'); kit.click(w, $('saveGroup')); await sleep(30);
  ok(saved(w).groups.length === 3, 'a name that already exists (any case) is refused');
  // back to the list, move up
  d.querySelector('.tab[data-v="menu"]') && kit.click(w, d.querySelector('.tab[data-v="menu"]')); await sleep(30);
  var up = d.querySelector('button[data-gup="2"]'); if (up) { kit.click(w, up); await sleep(30); }
  ok(saved(w).groups.join('|') === 'Drinks|Pastries|Food', 'move a category up changes the order: ' + saved(w).groups);
  // rename: every section that used it follows
  kit.click(w, d.querySelector('#grpList .gcard[data-g="0"]')); await sleep(30);
  kit.type(w, $('gName'), 'Beverages'); kit.click(w, $('saveGroup')); await sleep(60);
  var s = saved(w);
  ok(s.groups[0] === 'Beverages' && s.categories.filter(function (c) { return c.group === 'Beverages'; }).length === 2 && !s.categories.some(function (c) { return /^drinks$/i.test(c.group); }), 'rename moves both sections (Drinks and drinks) to the new name');
  // section editor offers the list and saves the choice
  var cc = d.querySelector('#catList [data-id="c2"]');
  if (!cc) { kit.click(w, d.querySelector('#grpList .gcard[data-g="2"]')); await sleep(30); cc = d.querySelector('#catList [data-id="c2"]'); }
  ok(!!cc, 'the Food category lists its section');
  kit.click(w, cc); await sleep(30);
  var opts = [].map.call($('cGroup').options, function (o) { return o.value; });
  ok(opts.indexOf('Pastries') > -1 && opts.indexOf('Beverages') > -1 && $('cGroup').value === 'Food', 'section editor: a pick list with the categories, the current one selected: ' + opts);
  $('cGroup').value = 'Pastries'; kit.click(w, $('saveCat')); await sleep(30);
  ok(saved(w).categories.filter(function (c) { return c.id === 'c2'; })[0].group === 'Pastries', 'the section keeps the category picked');
  // remove: asks first, sections lose the category, nothing deleted
  var before = saved(w).items.length;
  var gi = saved(w).groups.indexOf('Beverages');
  kit.click(w, d.querySelector('.tab[data-v="menu"]')); await sleep(30);
  kit.click(w, d.querySelector('#grpList .gcard[data-g="' + gi + '"]')); await sleep(30);
  kit.click(w, $('delGroup')); await sleep(30);
  s = saved(w);
  ok(dom.asked.some(function (m) { return /Beverages/.test(m); }), 'remove asks first and names the category');
  ok(s.groups.indexOf('Beverages') === -1 && s.categories.length === 3 && s.items.length === before && s.categories.filter(function (c) { return !c.group; }).length === 2, 'remove: sections stay, their category is cleared, items are kept');
  ok(dom.errors.length === 0, 'no page errors: ' + dom.errors.join(' / '));
  kit.done();
})().catch(function (e) { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
