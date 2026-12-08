/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Shared data for the point of sale, menu editor and recipes.
   The menu is data, not code. It starts from menu-default.js and, once edited in the app,
   is kept on the device under MENU_KEY. Recipes are kept under RECIPES_KEY. */
(function () {
  var MENU_KEY = 'marinabays_menu_v1';
  var RECIPES_KEY = 'marinabays_recipes_v1';
  var INV_KEY = 'marinabays_inventory_v1';
  var AVAIL_KEY = 'marinabays_avail_v1';

  function uid(p) { return (p || 'x') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function peso(n) { return '₱' + Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function pesoShort(n) {
    n = Number(n);
    return '₱' + n.toLocaleString('en-PH', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  }
  /* Stale-tab merge (same idea as shift-lib): before a save, keep the entries another tab saved that this tab does not have.
     Entries deleted in this tab are marked with markGone(id) so the merge never brings them back. */
  var GONE_KEY = 'marinabays_gone_v1', GONE_DAYS = 60, gone = {};
  function stored(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }
  // deletes are also kept in storage (id -> time), so a tab that was open before the delete cannot bring the entry back when it saves
  function goneStored() { var g = stored(GONE_KEY); return g && typeof g === 'object' && !Array.isArray(g) ? g : {}; }
  function markGone(id) {
    if (!id) return; gone[id] = 1;
    var g = goneStored(), cut = Date.now() - GONE_DAYS * 86400000;
    Object.keys(g).forEach(function (k) { if (!(g[k] > cut)) delete g[k]; });
    g[id] = Date.now(); try { localStorage.setItem(GONE_KEY, JSON.stringify(g)); } catch (e) {}
  }
  // a whole replace (restore, reset) starts a new list, so ids that come back are not hidden by old deletes
  function clearGone() { gone = {}; try { localStorage.removeItem(GONE_KEY); } catch (e) {} }
  function dropGone(list) {
    var g = goneStored(), i; if (!list) return;
    for (i = list.length - 1; i >= 0; i--) if (list[i] && (g[list[i].id] || gone[list[i].id])) list.splice(i, 1);
  }
  function mergeById(mine, theirs, skip) {
    var have = {}, added = false, g = goneStored(); skip = skip || null; if (!mine) return false;
    mine.forEach(function (x) { have[x.id] = 1; });
    (theirs || []).forEach(function (x) { if (x && x.id && !have[x.id] && !(skip ? skip[x.id] : (gone[x.id] || g[x.id]))) { mine.push(x); have[x.id] = 1; added = true; } });
    return added;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* ---------- menu ---------- */
  function defaultMenu() {
    var d = window.MB_DEFAULT_MENU ? clone(window.MB_DEFAULT_MENU) : { categories: [], items: [], addonGroups: [] };
    d.addonGroups = d.addonGroups || [];
    return d;
  }
  /* Older menus have no option groups. They are filled in memory when the menu is read (nothing is written, so a cashier phone never
     tries to save the menu): every section gets optionGroups = [], every item a desc. A section's other fields (group, lid, sizes, note)
     and every item, size and price stay exactly as they were. */
  /* The categories of items (Drinks, Food, Pastries... the user's own words): an ordered list of names. A section points at one of them with
     its group field. The list is kept in the menu and is filled from the sections, so an older menu (where the group was just typed on each
     section) gets its list in the order the groups first appear. The receipt and the order list items under these, in this order. */
  function mergeGroups(list, cats) {
    var out = [], seen = {};
    function add(n) { n = String(n == null ? '' : n).trim().slice(0, 30); if (n && !seen[n.toLowerCase()]) { seen[n.toLowerCase()] = 1; out.push(n); } }
    (Array.isArray(list) ? list : []).forEach(add);
    (cats || []).forEach(function (c) { add(c.group); });
    return out;
  }
  /* What each category is for. groupInfo is kept by lower case category name: { kind: 'food' | 'drink' | 'other', kitchen: true or false }.
     kind drink = cups, sizes and lids. kind food = a plate. kitchen = the lines go to the kitchen screen (food by default).
     A menu made before this has no info: Drinks is drink, Food is food and goes to the kitchen, anything else is other. Nothing is written until the menu is saved. */
  var KINDS = ['food', 'drink', 'other'];
  function guessKind(name) { return /drink/i.test(name || '') ? 'drink' : /^\s*food\s*$/i.test(name || '') ? 'food' : 'other'; }
  function normInfo(m) {
    var out = {}, src = m.groupInfo && typeof m.groupInfo === 'object' && !Array.isArray(m.groupInfo) ? m.groupInfo : {};
    (m.groups || []).forEach(function (n) {
      var k = n.toLowerCase(), s = src[k], kind = s && KINDS.indexOf(s.kind) !== -1 ? s.kind : guessKind(n);
      out[k] = { kind: kind, kitchen: s && typeof s.kitchen === 'boolean' ? s.kitchen : kind === 'food' };
    });
    return out;
  }
  function normMenu(m) {
    m.addonGroups = m.addonGroups || [];
    m.groups = mergeGroups(m.groups, m.categories);
    m.groupInfo = normInfo(m);
    m.addonGroups.forEach(function (g) { if (g.dest !== 'kitchen' && g.dest !== 'bar') g.dest = 'auto'; });
    m.categories.forEach(function (c) {
      if (!Array.isArray(c.optionGroups)) c.optionGroups = [];
      c.optionGroups.forEach(function (g) { if (!g.id) g.id = uid('og'); if (!Array.isArray(g.choices)) g.choices = []; if (g.req === undefined) g.req = true; });
    });
    m.items.forEach(function (i) { if (i.desc == null) i.desc = ''; });
    return m;
  }
  function loadMenu() {
    try {
      var m = JSON.parse(localStorage.getItem(MENU_KEY));
      if (m && Array.isArray(m.categories) && Array.isArray(m.items)) return normMenu(m);
    } catch (e) {}
    return normMenu(defaultMenu());
  }
  var menu = loadMenu();
  function writeMenu() { try { localStorage.setItem(MENU_KEY, JSON.stringify(menu)); return true; } catch (e) { return false; } }
  function saveMenu() {
    menu.groups = mergeGroups(menu.groups, menu.categories);
    menu.groupInfo = normInfo(menu);
    var st = stored(MENU_KEY);
    if (st) { mergeById(menu.categories, st.categories); mergeById(menu.items, st.items); mergeById(menu.addonGroups, st.addonGroups); }
    dropGone(menu.categories); dropGone(menu.items); dropGone(menu.addonGroups);
    return writeMenu();
  }
  function resetMenu() { clearGone(); menu = normMenu(defaultMenu()); writeMenu(); return menu; }
  function setMenu(m) { clearGone(); menu = normMenu(m); return writeMenu(); }
  function getMenu() { return menu; }

  function cat(id) { return menu.categories.filter(function (c) { return c.id === id; })[0] || null; }
  function item(id) { return menu.items.filter(function (i) { return i.id === id; })[0] || null; }
  function itemsIn(catId) { return menu.items.filter(function (i) { return i.cat === catId; }); }
  function groupNames() { menu.groups = mergeGroups(menu.groups, menu.categories); menu.groupInfo = normInfo(menu); return menu.groups.slice(); }
  function groupInfo(name) {
    var k = String(name || '').trim().toLowerCase(), i = menu.groupInfo && menu.groupInfo[k];
    if (i) return i;
    var kind = guessKind(name); return { kind: kind, kitchen: kind === 'food' };
  }
  function setGroupInfo(name, kind, kitchen) {
    var k = String(name || '').trim().toLowerCase(); if (!k) return;
    if (!menu.groupInfo) menu.groupInfo = {};
    kind = KINDS.indexOf(kind) !== -1 ? kind : 'other';
    menu.groupInfo[k] = { kind: kind, kitchen: typeof kitchen === 'boolean' ? kitchen : kind === 'food' };
  }
  function dropGroupInfo(name) { if (menu.groupInfo) delete menu.groupInfo[String(name || '').trim().toLowerCase()]; }
  function renameGroupInfo(a, b) { var i = groupInfo(a); dropGroupInfo(a); setGroupInfo(b, i.kind, i.kitchen); }
  // the choices a section asks for on every order of its items (for example Type: Hot or Iced). Only groups with a name and a choice.
  function optionGroupsFor(catId) {
    var c = cat(catId);
    return c ? (c.optionGroups || []).filter(function (g) { return g && g.name && (g.choices || []).length; }) : [];
  }
  function addonsFor(catId) {
    var out = [];
    menu.addonGroups.forEach(function (g) { if ((g.cats || []).indexOf(catId) !== -1) out.push(g); });
    return out;
  }
  function priceText(it) {
    var p = (it.options || []).map(function (o) { return Number(o.price); }).filter(function (n) { return !isNaN(n); });
    if (!p.length) return 'No price';
    var lo = Math.min.apply(null, p), hi = Math.max.apply(null, p);
    return lo === hi ? pesoShort(lo) : pesoShort(lo) + ' to ' + pesoShort(hi);
  }
  function plainOption(it) { return it.options && it.options.length === 1 && (it.options[0].label === 'Regular' || !it.options[0].label); }

  /* ---------- out of stock ----------
     Kept apart from the menu on purpose: the menu can only be changed by an owner or a manager, but the cashier on the counter must be able
     to mark an item out of stock. One small record per item: { o: 1 or 0, t: time }. The newest record wins, so a phone that marks an item
     available again overrides an older "out". The old Sold out box on an item (soldOut) still counts until somebody switches the item here. */
  function loadAvail() {
    try { var a = JSON.parse(localStorage.getItem(AVAIL_KEY)); if (a && typeof a === 'object' && !Array.isArray(a)) return a; } catch (e) {}
    return {};
  }
  var avail = loadAvail();
  function reloadAvail() { avail = loadAvail(); return avail; }
  function isOut(it) {
    if (!it) return false;
    var a = avail[it.id];
    return a && typeof a === 'object' ? !!a.o : !!it.soldOut;
  }
  function outCount() { return menu.items.filter(isOut).length; }
  // before saving, look at what another tab saved, so two tabs marking different items never undo each other
  function setOut(id, out) {
    if (!id) return false;
    var mine = avail, st = loadAvail(); avail = st;
    avail[id] = { o: out ? 1 : 0, t: Date.now() };
    try { localStorage.setItem(AVAIL_KEY, JSON.stringify(avail)); return true; }
    catch (e) { avail = mine; return false; }
  }

  /* ---------- recipes ---------- */
  function loadRecipes() {
    try { var r = JSON.parse(localStorage.getItem(RECIPES_KEY)); if (r && Array.isArray(r.recipes)) return r; } catch (e) {}
    return { recipes: [] };
  }
  var recipes = loadRecipes();
  function saveRecipes() { try { localStorage.setItem(RECIPES_KEY, JSON.stringify(recipes)); return true; } catch (e) { return false; } }
  function getRecipes() { return recipes; }
  function setRecipes(r) { recipes = r; return saveRecipes(); }
  function recipeCost(r) {
    var t = 0; (r.ingredients || []).forEach(function (g) { t += Number(g.c) || 0; }); return t;
  }

  /* ---------- inventory ---------- */
  function defaultInventory() {
    var d = window.MB_DEFAULT_INVENTORY ? clone(window.MB_DEFAULT_INVENTORY) : { items: [] };
    d.items = d.items || [];
    return d;
  }
  /* old list -> new sheet layout: same-name items keep their count, unit and note; old items that held stock and are not on the new list are kept under "Bar" */
  function migrateInventory(old) {
    var d = defaultInventory(), left = old.items.slice();
    d.items.forEach(function (n) {
      var k = left.findIndex(function (o) { return String(o.name).toLowerCase() === n.name.toLowerCase(); });
      if (k < 0) return; var o = left.splice(k, 1)[0];
      n.qty = o.qty; n.unit = o.unit || ''; n.note = o.note || ''; n.updated = o.updated || '';
    });
    left.forEach(function (o) { if (o.qty > 0) { o.group = 'Bar'; d.items.push(o); } });
    d.countedOn = old.countedOn || ''; try { localStorage.setItem(INV_KEY, JSON.stringify(d)); } catch (e) {}
    return d;
  }
  function loadInventory() {
    try {
      var v = JSON.parse(localStorage.getItem(INV_KEY));
      if (v && Array.isArray(v.items)) {
        var want = (window.MB_DEFAULT_INVENTORY || {}).layout || 1;
        var cur = v.layout || (v.items.some(function (i) { return i.group === 'Stockroom'; }) ? want : 1);
        return cur < want ? migrateInventory(v) : v;
      }
    } catch (e) {}
    return defaultInventory();
  }
  var inventory = loadInventory();
  function writeInventory() { try { localStorage.setItem(INV_KEY, JSON.stringify(inventory)); return true; } catch (e) { return false; } }
  function saveInventory() { var st = stored(INV_KEY); if (st) mergeById(inventory.items, st.items); dropGone(inventory.items); return writeInventory(); }
  function getInventory() { return inventory; }
  // re-read from storage into the same object (other code may hold a reference to it)
  function reloadInventory() { var f = loadInventory(); Object.keys(inventory).forEach(function (k) { delete inventory[k]; }); Object.keys(f).forEach(function (k) { inventory[k] = f[k]; }); return inventory; }
  function setInventory(v) { clearGone(); inventory = v; return writeInventory(); }
  function resetInventory() { clearGone(); inventory = defaultInventory(); writeInventory(); return inventory; }

  /* ---------- files ---------- */
  function download(name, text, type) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'application/json' }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function todayPH() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  }
  function toast(msg) {
    var t = document.getElementById('toast'); if (!t) return;
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('on'); }, 2000);
  }

  window.MBData = {
    uid: uid, clone: clone, markGone: markGone, mergeById: mergeById, peso: peso, pesoShort: pesoShort, esc: esc, download: download, todayPH: todayPH, toast: toast,
    getMenu: getMenu, setMenu: setMenu, saveMenu: saveMenu, resetMenu: resetMenu, defaultMenu: defaultMenu,
    cat: cat, item: item, itemsIn: itemsIn, addonsFor: addonsFor, optionGroupsFor: optionGroupsFor, priceText: priceText, plainOption: plainOption,
    groupNames: groupNames, groupInfo: groupInfo, setGroupInfo: setGroupInfo, dropGroupInfo: dropGroupInfo, renameGroupInfo: renameGroupInfo, isOut: isOut, setOut: setOut, outCount: outCount, reloadAvail: reloadAvail, normMenu: normMenu,
    reloadInventory: reloadInventory, getInventory: getInventory, setInventory: setInventory, saveInventory: saveInventory, resetInventory: resetInventory,
    getRecipes: getRecipes, setRecipes: setRecipes, saveRecipes: saveRecipes, recipeCost: recipeCost
  };
})();
