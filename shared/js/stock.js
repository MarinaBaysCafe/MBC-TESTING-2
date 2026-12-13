/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved.
   Stock that follows every sale (Phase 2).

   Two sources, both append only, and the stock level is always WORKED OUT from them (nothing is a counter that can drift):
   1. Sales. When an order is saved, the stock it uses (from the recipes) is written INTO the same order record as order.inv, and the
      lines that had no usable recipe as order.nr. One write, so a retry or a double tap cannot count it twice. A deleted order leaves the
      active orders, so its stock comes back by itself; a restore puts it back; a corrected order still counts (the drink was made) unless
      "Return to stock" was ticked (order.ret). Later recipe changes never change an old order.
   2. Movements: stock in, waste, adjustment, transfer, count. Added with add() and never changed or removed. There is no edit, delete or
      clear. A mistake is fixed by adding an adjustment. Kept in marinabays_stockmv_v1 as { days: { 'YYYY-MM-DD': [event, ...] } }.
   Level of an item = the last count + movements after it - sales use after it. A count sets the level to what was counted and records
   the variance (counted minus expected). Stock items are the items on the Bar, Kitchen and Stockroom lists, key = sheet + '|' + name.
   Selling is never blocked: a negative level or a missing recipe only shows a warning. */
(function () {
  var MV_KEY = 'marinabays_stockmv_v1', CFG_KEY = 'marinabays_config_v1', DEV_KEY = 'marinabays_stockdev_v1';
  var SHEET_NAMES = { bar: 'Bar', kitchen: 'Kitchen', stock: 'Stockroom' };
  var WASTE_WHY = ['Spoiled', 'Expired', 'Spilled', 'Dropped', 'Staff meal', 'Remake', 'Other'];
  var ADJ_WHY = ['Count correction', 'Damaged', 'Lost', 'Found', 'Other'];
  var KINDS = { 'in': 'Stock in', waste: 'Waste', adj: 'Adjustment', transfer: 'Transfer', count: 'Count' };
  var phFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' });
  function phDate(ts) { return phFmt.format(new Date(ts)); }
  function r4(n) { return Math.round(Number(n) * 10000) / 10000; }
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function readJson(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function newId(p) {
    try { if (window.MBShift && window.MBShift.newId) return window.MBShift.newId(p); } catch (e) {}
    try { var c = window.crypto; if (c && c.randomUUID) return p + '-' + c.randomUUID(); } catch (e) {}
    return p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
  function deviceId() {
    var d = null; try { d = JSON.parse(localStorage.getItem(DEV_KEY)); } catch (e) {}
    if (typeof d === 'string' && /^[A-Za-z0-9_-]{4,40}$/.test(d)) return d;
    d = newId('d').replace(/^d-/, '').slice(0, 12).replace(/[^A-Za-z0-9_-]/g, 'x');
    try { localStorage.setItem(DEV_KEY, JSON.stringify(d)); } catch (e) {}      // kept as JSON like every other saved item; it is this phone's own id and is not put in backups
    return d;
  }
  function parseKey(k) { var s = String(k || ''), i = s.indexOf('|'); return i < 0 ? { sheet: '', name: s } : { sheet: s.slice(0, i), name: s.slice(i + 1) }; }
  function label(k) { var p = parseKey(k); return (SHEET_NAMES[p.sheet] ? SHEET_NAMES[p.sheet] + ' · ' : '') + p.name; }

  /* ---------- settings: reason codes and low stock limits (in the settings record, config.stock) ---------- */
  function cfg() { try { if (window.MBConfig && window.MBConfig.get) { var m = window.MBConfig.get(); if (isObj(m.stock)) return m.stock; } } catch (e) {} var c = readJson(CFG_KEY); return isObj(c) && isObj(c.stock) ? c.stock : {}; }
  function reasons(kind) {
    var c = cfg(), list = kind === 'waste' ? c.waste : c.adj;
    list = Array.isArray(list) ? list.map(function (x) { return String(x || '').trim(); }).filter(Boolean) : [];
    return list.length ? list : (kind === 'waste' ? WASTE_WHY : ADJ_WHY).slice();
  }
  function minOf(key) { var m = cfg().min; var v = isObj(m) ? Number(m[key]) : 0; return isFinite(v) && v > 0 ? v : 0; }
  function saveCfg(fn) {
    try {
      if (window.MBConfig && window.MBConfig.get) { var m = window.MBConfig.get(); if (!isObj(m.stock)) m.stock = { waste: [], adj: [], min: {} }; fn(m.stock); return window.MBConfig.save(); }      // the settings page keeps its own copy, so go through it
    } catch (e) {}
    var c = readJson(CFG_KEY); if (!isObj(c)) c = {}; if (!isObj(c.stock)) c.stock = {};
    fn(c.stock); try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); return true; } catch (e) { return false; }
  }
  function setMin(key, n) { n = Number(n); return saveCfg(function (s) { if (!isObj(s.min)) s.min = {}; if (isFinite(n) && n > 0) s.min[key] = n; else delete s.min[key]; }); }
  function setReasons(kind, list) { return saveCfg(function (s) { s[kind === 'waste' ? 'waste' : 'adj'] = (list || []).map(function (x) { return String(x || '').trim(); }).filter(Boolean); }); }

  /* ---------- the movement log (append only) ---------- */
  function read() { var o = readJson(MV_KEY); return isObj(o) && isObj(o.days) ? o : { days: {} }; }
  function countEvents(o) { var n = 0; Object.keys(o.days).forEach(function (d) { n += Array.isArray(o.days[d]) ? o.days[d].length : 0; }); return n; }
  function all() {
    var out = []; var o = read();
    Object.keys(o.days).sort().forEach(function (d) { (Array.isArray(o.days[d]) ? o.days[d] : []).forEach(function (e) { if (isObj(e) && e.id) out.push(e); }); });
    out.sort(function (a, b) { return ((a.t || 0) - (b.t || 0)) || (a.id < b.id ? -1 : 1); });
    return out;
  }
  function day(d) { var o = read(); return (Array.isArray(o.days[d]) ? o.days[d] : []).filter(function (e) { return isObj(e) && e.id; }); }
  /* Add one movement. Returns { ok, event } or { ok: false, error }. The log is read fresh, the event is added at the end, and the result is
     written back only if nothing was lost (the count can only go up). If the phone cannot save, nothing changes and the form can be tried again. */
  function add(ev) {
    ev = ev || {};
    var k = ev.k; if (!KINDS[k]) return { ok: false, error: 'Choose what happened.' };
    var item = String(ev.item || '').trim(); if (!item || item.indexOf('|') < 1) return { ok: false, error: 'Choose an item.' };
    var q = Number(ev.q); if (!isFinite(q)) return { ok: false, error: 'Enter a number.' };
    var why = String(ev.why || '').trim().slice(0, 60);
    if (k === 'count') { if (q < 0) return { ok: false, error: 'A count cannot be below 0.' }; }
    else if (k === 'adj') { if (q === 0) return { ok: false, error: 'Enter how much it changed by (plus or minus).' }; }
    else if (q <= 0) return { ok: false, error: 'Enter a number above 0.' };
    if ((k === 'waste' || k === 'adj') && !why) return { ok: false, error: 'Choose a reason.' };
    var to = String(ev.to || '').trim();
    if (k === 'transfer') { if (!to || to.indexOf('|') < 1) return { ok: false, error: 'Choose where it goes.' }; if (to === item) return { ok: false, error: 'Choose a different item to move it to.' }; }
    var t = Date.now(), e = { id: newId('mv'), t: t, k: k, item: item, q: r4(q), dev: deviceId() };
    if (why) e.why = why; if (k === 'transfer') e.to = to;
    if (ev.note) e.note = String(ev.note).trim().slice(0, 120);
    if (ev.by) e.by = String(ev.by).trim().slice(0, 40);
    if (k === 'in') { if (ev.sup) e.sup = String(ev.sup).trim().slice(0, 60); if (Number(ev.cost) > 0) e.cost = Number(ev.cost); }
    if (k === 'count') { if (ev.exp != null && isFinite(Number(ev.exp))) { e.exp = r4(ev.exp); e.v = r4(q - Number(ev.exp)); } if (ev.sid) e.sid = String(ev.sid).slice(0, 60); }
    var o = read(), d = phDate(t), before = countEvents(o);
    if (!Array.isArray(o.days[d])) o.days[d] = [];
    o.days[d].push(e);
    if (countEvents(o) < before + 1) return { ok: false, error: 'Could not add the record.' };
    try { localStorage.setItem(MV_KEY, JSON.stringify(o)); } catch (x) { return { ok: false, error: 'This phone is out of space, so the record was not saved. Nothing was lost: your entry is still here. Save a backup, then free some space and try again.' }; }
    return { ok: true, event: e };
  }
  // (there is deliberately no edit, remove or clear function here)

  /* ---------- from the recipes: what an order uses ---------- */
  function norm(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
  function recipesList() { try { var D = window.MBData; var r = D && D.getRecipes ? D.getRecipes() : null; return r && Array.isArray(r.recipes) ? r.recipes : []; } catch (e) { return []; } }
  function findRecipe(recs, l) {
    var cand = recs.filter(function (r) { return r && (l.itemId ? r.itemId === l.itemId : (!r.itemId && norm(r.name) === norm(l.name))); });
    if (!cand.length) return null;
    var exact = cand.filter(function (r) { return r.size && norm(r.size) === norm(l.opt); })[0];
    return exact || cand.filter(function (r) { return !r.size; })[0] || null;
  }
  // { inv: { 'bar|Milk': 0.6 }, nr: ['Latte|16 oz'] } for an order's lines. nr = lines with no recipe, or a recipe with no stock item linked.
  function recipeCostOf(r) { var t = 0; (Array.isArray(r && r.ingredients) ? r.ingredients : []).forEach(function (g) { var c = Number(g && g.c); if (isFinite(c) && c > 0) t += c; }); return t; }
  function usageFor(lines) {
    var recs = recipesList(), inv = {}, nr = [], cost = 0, nc = [];
    (lines || []).forEach(function (l) {
      if (!isObj(l)) return; var q = Number(l.qty); if (!(q > 0)) return;
      var r = findRecipe(recs, l), used = false, rc = r ? recipeCostOf(r) : 0;
      if (rc > 0) cost += q * rc; else { var cn = (l.name || '') + '|' + (l.opt || ''); if (nc.indexOf(cn) < 0) nc.push(cn); }
      if (r) (Array.isArray(r.ingredients) ? r.ingredients : []).forEach(function (g) { var u = Number(g && g.uses); if (g && g.inv && u > 0) { inv[g.inv] = r4((inv[g.inv] || 0) + q * u); used = true; } });
      if (!used) { var n = (l.name || '') + '|' + (l.opt || ''); if (nr.indexOf(n) < 0) nr.push(n); }
    });
    return { inv: inv, nr: nr, cost: Math.round(cost * 100) / 100, nc: nc };
  }
  // the cost of one serving of a line (today's recipe), 0 when there is no recipe cost. Used by the margin report for old orders.
  function unitCost(line) { var r = findRecipe(recipesList(), line || {}); return r ? recipeCostOf(r) : 0; }

  /* ---------- levels ---------- */
  // every order that counts for stock, whatever mode the screen is in: not deleted, and not a test order (so Test mode never touches real stock)
  function liveSales() { try { return window.MBShift ? window.MBShift.allSales().filter(function (o) { return o && !o.del && !o.test; }) : []; } catch (e) { return []; } }
  /* { 'bar|Milk': { key, q (level), counted (has a count), countT, lastMove } } for every item on the lists plus every item that has any movement or sale use */
  function levels() {
    var st = {}, i;
    function get(k) { return st[k] || (st[k] = { key: k, q: 0, counted: false, countT: 0, moved: false }); }
    try { if (window.MBDailyInv && window.MBDailyInv.itemsBySheet) window.MBDailyInv.itemsBySheet().forEach(function (it) { get(it.key); }); } catch (e) {}
    all().forEach(function (e) {
      var s = get(e.item); s.moved = true;
      if (e.k === 'count') { s.q = Number(e.q) || 0; s.counted = true; s.countT = e.t || 0; }
      else if (e.k === 'in') s.q += Number(e.q) || 0;
      else if (e.k === 'waste') s.q -= Number(e.q) || 0;
      else if (e.k === 'adj') s.q += Number(e.q) || 0;
      else if (e.k === 'transfer') { s.q -= Number(e.q) || 0; var d = get(e.to); d.moved = true; d.q += Number(e.q) || 0; }
    });
    var sales = liveSales();
    for (i = 0; i < sales.length; i++) {
      var o = sales[i]; if (!o || !isObj(o.inv) || (o.cor && o.ret)) continue;      // a corrected order with Return to stock ticked gives its stock back
      Object.keys(o.inv).forEach(function (k) { var s = get(k); if (!s.counted || (o.t || 0) > s.countT) { s.q -= Number(o.inv[k]) || 0; } s.used = true; });
    }
    Object.keys(st).forEach(function (k) { st[k].q = r4(st[k].q); });
    return st;
  }
  function lowItems(lv) {
    lv = lv || levels(); var out = [];
    Object.keys(lv).forEach(function (k) { var m = minOf(k); if (m > 0 && (lv[k].counted || lv[k].moved || lv[k].used) && lv[k].q <= m) out.push({ key: k, q: lv[k].q, min: m, out: lv[k].q <= 0 }); });
    return out.sort(function (a, b) { return a.q - b.q; });
  }
  function negativeItems(lv) { lv = lv || levels(); return Object.keys(lv).filter(function (k) { return lv[k].q < 0; }).map(function (k) { return { key: k, q: lv[k].q }; }); }
  // items an order has just pushed down to or below their low limit (for the one message in the POS after a sale)
  function crossings(sale) {
    if (!sale || !isObj(sale.inv)) return [];
    var keys = Object.keys(sale.inv).filter(function (k) { return minOf(k) > 0; }); if (!keys.length) return [];
    var lv = levels(), out = [];
    keys.forEach(function (k) { var after = lv[k] ? lv[k].q : 0, before = r4(after + (Number(sale.inv[k]) || 0)); if (before > minOf(k) && after <= minOf(k)) out.push({ key: k, q: after, min: minOf(k) }); });
    return out;
  }
  // lines sold with no usable recipe: [{ name, opt, n (times), last }]
  function noRecipe() {
    var m = {}, sales = liveSales();
    sales.forEach(function (o) {
      if (!o || !Array.isArray(o.nr)) return;
      o.nr.forEach(function (x) { var q = 0; (o.lines || []).forEach(function (l) { if (l && ((l.name || '') + '|' + (l.opt || '')) === x) q += Number(l.qty) || 0; }); var e = m[x] || (m[x] = { name: x.split('|')[0], opt: x.slice(x.indexOf('|') + 1), n: 0, last: 0 }); e.n += q || 1; if ((o.t || 0) > e.last) e.last = o.t || 0; });
    });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.n - a.n; });
  }
  // recipe ingredients that are not linked to a stock item (they cost money but take nothing off the stock)
  function unlinked() {
    var out = [];
    recipesList().forEach(function (r) { (Array.isArray(r.ingredients) ? r.ingredients : []).forEach(function (g) { if (g && g.n && !(g.inv && Number(g.uses) > 0)) out.push({ recipe: r.name || '', size: r.size || '', ingredient: g.n }); }); });
    return out;
  }

  /* ---------- counts and variance ---------- */
  // counts: [{ item, q }]. Adds one count event per item with the expected level and the variance. Returns { ok, rows, error }.
  function recordCount(counts, by) {
    var lv = levels(), sid = newId('cnt'), rows = [];
    for (var i = 0; i < (counts || []).length; i++) {
      var c = counts[i]; if (c == null || c.q === '' || c.q == null) continue;
      var exp = lv[c.item] ? lv[c.item].q : 0;
      var r = add({ k: 'count', item: c.item, q: c.q, exp: exp, sid: sid, by: by });
      if (!r.ok) return { ok: false, error: r.error, rows: rows };
      rows.push({ item: c.item, counted: r.event.q, expected: exp, variance: r.event.v });
    }
    return { ok: true, sid: sid, rows: rows };
  }
  function variances() { return all().filter(function (e) { return e.k === 'count' && e.v != null; }).map(function (e) { return { t: e.t, item: e.item, counted: e.q, expected: e.exp, variance: e.v, sid: e.sid, by: e.by }; }); }

  window.MBStock = {
    KINDS: KINDS, SHEET_NAMES: SHEET_NAMES, key: function (s, n) { return s + '|' + n; }, parseKey: parseKey, label: label,
    reasons: reasons, setReasons: setReasons, minOf: minOf, setMin: setMin, defaultReasons: { waste: WASTE_WHY.slice(), adj: ADJ_WHY.slice() },
    add: add, all: all, day: day, usageFor: usageFor, levels: levels, lowItems: lowItems, negativeItems: negativeItems, crossings: crossings,
    noRecipe: noRecipe, unlinked: unlinked, unitCost: unitCost, recordCount: recordCount, variances: variances, deviceId: deviceId, phDate: phDate
  };
})();
