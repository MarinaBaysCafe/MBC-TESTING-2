/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved.

   Cloud sync for the Marina Bay's Cafe apps.

   The apps keep working from the phone's own storage (fast, and fine offline). This file copies
   changes to Firebase in the background and brings in changes made on other phones.

   How it merges: every list (menu, inventory, recipes, counter days, expense days) is split into
   small records. Each record is saved on its own, so two phones changing different items never
   overwrite each other. If two phones change the SAME record, stock quantities are added up (each phone's change counts)
   and expense lists keep both phones' entries. Other records: the one saved last wins. A phone never writes over
   a record that changed in the cloud since it last looked; it merges first.
   A phone that has never synced a list takes the cloud version of records that already exist there,
   and uploads the records the cloud does not have yet.

   Load order on each page:  firebase-config.js, then this file (data-uses="menu,inventory" etc. says
   which lists the page holds in memory, so the page is reloaded when those change). */
(function () {
  var cfg = window.MB_FIREBASE_CONFIG || null;
  var META_KEY = 'marinabays_sync_v2', OLD_META_KEY = 'marinabays_sync_v1', ON_KEY = 'marinabays_cloud_on';
  var FB_BASE = 'https://www.gstatic.com/firebasejs/10.14.1/';
  var LS = window.localStorage;
  var origSet = Storage.prototype.setItem, origGet = Storage.prototype.getItem;
  var me = document.currentScript;
  var uses = {};
  String((me && me.getAttribute('data-uses')) || '').split(',').forEach(function (s) { s = s.trim(); if (s) uses[s] = true; });
  /* Which lists this page keeps a live listener on. Every listener costs Firestore reads each time a page opens (at least 1 per list,
     plus the rules check), and again for every change another phone makes. So a page listens only to what it shows:
     data-listen="a,b" if given, else the lists in data-uses. data-listen="none" listens to nothing (Data, Sync and Printers use it).
     A page with neither attribute still listens to every list, so every page that loads this file should say which.
     A list this phone has already read once is still uploaded from every page; it just is not watched on pages that do not show it.
     A list this phone has never read is read ONE time on a page that does not show it, and then not watched (see begin()). */
  var listenOnly = null;
  (function () {
    var raw = me && me.getAttribute('data-listen');
    if (raw != null && String(raw).trim().toLowerCase() === 'none') { listenOnly = {}; return; }
    if (raw == null || raw === '') raw = Object.keys(uses).join(',');
    if (!raw) return;
    listenOnly = {};
    String(raw).split(',').forEach(function (s) { s = s.trim(); if (s) listenOnly[s] = true; });
  })();

  /* ---------- turning lists into records ---------- */
  function S(o) { return JSON.stringify(o); }
  function ids(arr) { return (arr || []).map(function (x) { return x.id; }); }
  function collect(m, prefix) {
    var out = {};
    Object.keys(m).forEach(function (k) { if (k.indexOf(prefix) === 0) out[k.slice(prefix.length)] = JSON.parse(m[k]); });
    return out;
  }
  function ordered(byId, order) {
    var out = [], seen = {};
    (order || []).forEach(function (id) { if (byId[id] && !seen[id]) { out.push(byId[id]); seen[id] = 1; } });
    Object.keys(byId).sort().forEach(function (id) { if (!seen[id]) out.push(byId[id]); });
    return out;
  }
  function ord(m) { try { return m.ord ? JSON.parse(m.ord) : {}; } catch (e) { return {}; } }

  /* ---------- merging two versions of one record ---------- */
  function jparse(x) { try { return JSON.parse(x); } catch (e) { return undefined; } }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  // a stock item changed on two phones: the quantity change of each phone is added up, and a phone's own other edits stay
  function mergeItem(bs, ls, cs) {
    var b = jparse(bs), l = jparse(ls), c = jparse(cs);
    if (!b || !l || !c || typeof b !== 'object') return null;
    if (typeof b.qty !== 'number' || typeof l.qty !== 'number' || typeof c.qty !== 'number') return null;
    var out = {}, k;
    for (k in c) out[k] = c[k];
    for (k in l) if (!same(l[k], b[k])) out[k] = l[k];
    out.qty = Math.max(0, Math.round((c.qty + (l.qty - b.qty)) * 10000) / 10000);
    return S(out);
  }
  // a list of entries (expenses of one day): keep what both phones added, keep what either phone removed, own edits win
  function mergeList(bs, ls, cs, key) {
    var b = bs == null ? [] : jparse(bs), l = jparse(ls), c = jparse(cs);
    if (!Array.isArray(b) || !Array.isArray(l) || !Array.isArray(c)) return null;
    var kf = key ? function (x) { return x && x[key]; } : function (x) { return typeof x === 'string' ? x : null; };
    var B = Object.create(null), L = Object.create(null), C = Object.create(null), ok = true;
    function idx(arr, M) { arr.forEach(function (x) { var k = kf(x); if (k == null) ok = false; else M[k] = x; }); }
    idx(b, B); idx(l, L); idx(c, C);
    if (!ok) return null;
    var out = [], seen = Object.create(null);
    function take(x) {
      var k = kf(x); if (seen[k]) return; seen[k] = 1;
      var inB = k in B, inL = k in L, inC = k in C;
      if (inB && (!inL || !inC)) return;
      if (inL && inC) out.push(same(L[k], B[k]) ? C[k] : L[k]);
      else out.push(inL ? L[k] : C[k]);
    }
    l.forEach(take); c.forEach(take);
    return S(out);
  }

  // The daily inventory sheets: one record per day and sheet. Two phones (or the POS closing a shift) changing different
  // items of the same sheet both keep their changes: compared field by field with what this phone last synced.
  var ROW_F = ['o', 'i', 'u', 'b', 'nl', 't', 'a'];
  function blank(v) { return v === undefined || v === null || v === '' || v === false || v === 0; }
  function eqv(a, b) { return (blank(a) && blank(b)) || a === b; }
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function mergeBucket(bs, ls, cs) {
    var b = bs == null ? {} : jparse(bs), l = jparse(ls), c = jparse(cs);
    if (!isObj(b) || !isObj(l) || !isObj(c)) return null;
    var out = JSON.parse(S(c)), lr = l.rows || {}, br = b.rows || {};
    out.rows = out.rows || {};
    if (!eqv(l.staff, b.staff)) out.staff = l.staff || '';
    Object.keys(lr).forEach(function (n) {
      var row = out.rows[n] || {}, mine = lr[n] || {}, base = br[n] || {};
      ROW_F.forEach(function (f) {
        if (eqv(mine[f], base[f])) return;
        if (mine[f] === '' || !blank(mine[f])) row[f] = mine[f]; else delete row[f];
      });
      ['o', 'i', 'u', 'b'].forEach(function (f) { if (row[f] === undefined) row[f] = ''; });
      out.rows[n] = row;
    });
    return S(out);
  }

  /* Two copies of the same order or shift report (this phone's and the cloud's): the higher version v wins; with the same version a deleted mark wins,
     then a correction, then the later change time u; if still equal this phone's copy stays. So an old copy never replaces a newer one, and a delete is never undone by an old copy.
     Returns the text of the winner, or null when a copy cannot be read (then the old rule applies). Same rule as pickRec in shift-lib.js. */
  function pickRecText(l, c) {
    var a, b; try { a = JSON.parse(l); b = JSON.parse(c); } catch (e) { return null; }
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return null;
    var va = +a.v || 0, vb = +b.v || 0; if (va !== vb) return va > vb ? l : c;
    if (!!a.del !== !!b.del) return a.del ? l : c;
    if (!!a.cor !== !!b.cor) return a.cor ? l : c;
    return (+b.u || 0) > (+a.u || 0) ? c : l;
  }
  var DS = {
    menu: {
      key: 'marinabays_menu_v1', coll: 'sync_menu',
      to: function (o) {
        var m = {};
        (o.categories || []).forEach(function (c) { m['cat:' + c.id] = S(c); });
        (o.items || []).forEach(function (i) { m['item:' + i.id] = S(i); });
        (o.addonGroups || []).forEach(function (g) { m['grp:' + g.id] = S(g); });
        m.ord = S({ cats: ids(o.categories), items: ids(o.items), grps: ids(o.addonGroups) });
        // the categories of items (Drinks, Food...) in their order. Only a list that was set is sent: a phone that never set one has nothing
        // to say, so the list of the phone that did reaches it (an empty default must not win over a real list)
        if (Array.isArray(o.groups) && o.groups.length) m.groups = S(o.groups);
        if (o.groupInfo && typeof o.groupInfo === 'object' && Object.keys(o.groupInfo).length) m.ginfo = S(o.groupInfo);   // what each category is for
        return m;
      },
      from: function (m) {
        var od = ord(m);
        return { categories: ordered(collect(m, 'cat:'), od.cats), items: ordered(collect(m, 'item:'), od.items), addonGroups: ordered(collect(m, 'grp:'), od.grps), groups: jparse(m.groups) || [], groupInfo: jparse(m.ginfo) || {} };
      }
    },
    inventory: {
      key: 'marinabays_inventory_v1', coll: 'sync_inventory',
      to: function (o) {
        var m = {};
        (o.items || []).forEach(function (i) { m['item:' + i.id] = S(i); });
        m.ord = S({ items: ids(o.items), countedOn: o.countedOn || '', layout: o.layout || 0 });
        return m;
      },
      from: function (m, ex) {
        var od = ord(m);
        return { countedOn: od.countedOn || (ex && ex.countedOn) || '', layout: od.layout || 0, items: ordered(collect(m, 'item:'), od.items) };
      }
    },
    recipes: {
      key: 'marinabays_recipes_v1', coll: 'sync_recipes',
      to: function (o) { var m = {}; (o.recipes || []).forEach(function (r) { m['rec:' + r.id] = S(r); }); return m; },
      from: function (m) {
        var list = []; var c = collect(m, 'rec:');
        Object.keys(c).forEach(function (id) { list.push(c[id]); });
        list.sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
        return { recipes: list };
      }
    },
    counter: {
      key: 'marinabays_money_v1', coll: 'sync_counter',
      to: function (o) {
        var m = {};
        Object.keys(o).forEach(function (d) {
          var r = o[d]; if (!r) return;
          var any = (Number(r.online) || 0) > 0;
          Object.keys(r.counts || {}).forEach(function (k) { if (r.counts[k] > 0) any = true; });
          if (any) m['day:' + d] = S(r);
        });
        return m;
      },
      from: function (m) { return collect(m, 'day:'); }
    },
    sales: {
      key: 'marinabays_sales_v1', coll: 'sync_sales',
      fp: true,          // merged by version (pickRecText), but no second full copy is kept: the rule needs only the two copies
      merge: function (id, b, l, c) { return pickRecText(l, c); },
      to: function (o) { var m = {}; (o.sales || []).forEach(function (s) { if (s && typeof s === 'object' && typeof s.id === 'string' && s.id) m['sale:' + s.id] = S(s); }); return m; },
      from: function (m) {
        var c = collect(m, 'sale:'), list = [];
        Object.keys(c).forEach(function (id) { list.push(c[id]); });
        list.sort(function (a, b) { return a.t - b.t; });
        return { sales: list };
      }
    },
    shifts: {
      key: 'marinabays_shifts_v1', coll: 'sync_shifts',
      fp: true,
      merge: function (id, b, l, c) { return String(id).indexOf('hist:') === 0 ? pickRecText(l, c) : null; },
      to: function (o) {
        var m = {};
        (o.hist || []).forEach(function (h) { if (h && typeof h === 'object' && h.no != null) m['hist:' + h.no] = S(h); });
        m.cur = S(o.cur || null); m.meta = S({ nextNo: o.nextNo || 1 });
        return m;
      },
      from: function (m) {
        var c = collect(m, 'hist:'), list = [], top = 0;
        Object.keys(c).forEach(function (no) { list.push(c[no]); if (c[no].no > top) top = c[no].no; });
        list.sort(function (a, b) { return a.no - b.no; });
        var cur = m.cur ? JSON.parse(m.cur) : null, next = m.meta ? JSON.parse(m.meta).nextNo || 1 : 1;
        return { nextNo: Math.max(next, top + 1, cur ? cur.no + 1 : 1), cur: cur, hist: list };
      }
    },
    config: {
      key: 'marinabays_config_v1', coll: 'sync_config',
      to: function (o) { return { cfg: S(o) }; },
      from: function (m) { try { return m.cfg ? JSON.parse(m.cfg) : {}; } catch (e) { return {}; } }
    },
    invlog: {
      key: 'marinabays_invlog_v2', coll: 'sync_invlog',
      to: function (o) {
        var m = {};
        Object.keys(o.days || {}).forEach(function (d) {
          Object.keys(o.days[d] || {}).forEach(function (id) { if ((o.days[d][id] || []).length) m['e:' + d + '|' + id] = S(o.days[d][id]); });
        });
        return m;
      },
      from: function (m) {
        var days = {};
        Object.keys(m).forEach(function (k) {
          if (k.indexOf('e:') !== 0) return;
          var p = k.slice(2).split('|'), d = p[0], id = p.slice(1).join('|');
          (days[d] = days[d] || {})[id] = JSON.parse(m[k]);
        });
        return { days: days };
      }
    },
    dailyinv: {
      key: 'marinabays_dailyinv_v1', coll: 'sync_dailyinv',
      to: function (o) {
        var m = {};
        Object.keys(o.days || {}).forEach(function (d) {
          Object.keys(o.days[d] || {}).forEach(function (sh) {
            var b = o.days[d][sh]; if (!b) return;
            if (b.staff || Object.keys(b.rows || {}).length) m['d:' + d + '|' + sh] = S(b);
          });
        });
        Object.keys(o.sheets || {}).forEach(function (sh) { m['l:' + sh] = S(o.sheets[sh]); });
        return m;
      },
      from: function (m, ex) {
        var days = {}, sheets = {};
        Object.keys(m).forEach(function (k) {
          if (k.indexOf('d:') === 0) { var p = k.slice(2).split('|'); (days[p[0]] = days[p[0]] || {})[p[1]] = JSON.parse(m[k]); }
          else if (k.indexOf('l:') === 0) sheets[k.slice(2)] = JSON.parse(m[k]);
        });
        return { v: 2, sheets: sheets, days: days, settings: (ex && ex.settings) || { theme: 'auto' } };   // the theme stays on each phone
      }
    },
    // Items marked out of stock. Its own list because cashiers may write it and may not write the menu (see firestore.rules).
    // One record per item, { o: 1|0, t: time }. The newest record wins.
    avail: {
      key: 'marinabays_avail_v1', coll: 'sync_avail',
      to: function (o) { var m = {}; Object.keys(o || {}).forEach(function (id) { if (o[id] && typeof o[id] === 'object') m['i:' + id] = S(o[id]); }); return m; },
      from: function (m) { return collect(m, 'i:'); }
    },
    // Kitchen tickets (the food of each order, for the kitchen screen). One record per ticket, so a ticket changed on one phone
    // does not overwrite the others. The newest save wins for a ticket that two phones change at the same time.
    kitchen: {
      key: 'marinabays_kitchen_v1', coll: 'sync_kitchen',
      to: function (o) { var m = {}; (o.tickets || []).forEach(function (t) { if (t && t.id) m['tk:' + t.id] = S(t); }); return m; },
      from: function (m) { var list = Object.values(collect(m, 'tk:')); list.sort(function (a, b) { return (a.t || 0) - (b.t || 0); }); return { tickets: list }; }
    },
    /* Stock movements (stock in, waste, adjustment, transfer, count). Append only: events are added, never changed or removed.
       One record per day and per phone, mv:<date>|<phone id>, written only when that phone adds an event. Sale use is NOT here:
       it rides on each order (order.inv), so selling costs no extra cloud writes. */
    stockmv: {
      key: 'marinabays_stockmv_v1', coll: 'sync_stockmv',
      to: function (o) {
        var m = {};
        Object.keys((o && o.days) || {}).forEach(function (d) {
          var by = {};
          (o.days[d] || []).forEach(function (e) { if (e && typeof e === 'object' && e.id) { var k = String(e.dev || 'x').replace(/[^A-Za-z0-9_-]/g, ''); (by[k] = by[k] || []).push(e); } });
          Object.keys(by).forEach(function (k) { by[k].sort(function (a, b) { return (a.t - b.t) || (a.id < b.id ? -1 : 1); }); m['mv:' + d + '|' + k] = S(by[k]); });
        });
        return m;
      },
      from: function (m) {
        var days = {}, seen = {};
        Object.keys(m || {}).forEach(function (k) {
          var x = /^mv:(\d{4}-\d{2}-\d{2})\|/.exec(k); if (!x) return;
          var list; try { list = JSON.parse(m[k]); } catch (e) { return; }
          (Array.isArray(list) ? list : []).forEach(function (e) { if (e && e.id && !seen[e.id]) { seen[e.id] = 1; (days[x[1]] = days[x[1]] || []).push(e); } });
        });
        Object.keys(days).forEach(function (d) { days[d].sort(function (a, b) { return (a.t - b.t) || (a.id < b.id ? -1 : 1); }); });
        return { days: days };
      }
    },
    expenses: {
      key: 'marinabays_expenses_v1', coll: 'sync_expenses',
      to: function (o) {
        var m = {};
        Object.keys(o.days || {}).forEach(function (d) { if ((o.days[d] || []).length) m['day:' + d] = S(o.days[d]); });
        m.cats = S(o.cats || []);
        return m;
      },
      from: function (m, ex) {
        ex = ex || {};
        return { days: collect(m, 'day:'), cats: m.cats ? JSON.parse(m.cats) : (ex.cats || []), lastCat: ex.lastCat || '', lastSrc: ex.lastSrc || 'cash' };
      }
    }
  };
  DS.inventory.merge = function (id, b, l, c) { return id.indexOf('item:') === 0 ? mergeItem(b, l, c) : null; };
  DS.dailyinv.merge = function (id, b, l, c) { return id.indexOf('d:') === 0 ? mergeBucket(b, l, c) : null; };
  // stock movements: every event from both sides is kept (nothing is ever removed), so a phone can never lose or undo a movement
  DS.stockmv.merge = function (id, b, l, c) { if (id.indexOf('mv:') !== 0) return null; var x = jparse(l), y = jparse(c); if (!Array.isArray(x) || !Array.isArray(y)) return null; var seen = {}, out = []; x.concat(y).forEach(function (e) { if (e && e.id && !seen[e.id]) { seen[e.id] = 1; out.push(e); } }); out.sort(function (a, b) { return (a.t - b.t) || (a.id < b.id ? -1 : 1); }); return JSON.stringify(out); };
  DS.expenses.merge = function (id, b, l, c) { return id.indexOf('day:') === 0 ? mergeList(b, l, c, 'id') : (id === 'cats' ? mergeList(b, l, c, null) : null); };
  function mergeRec(n, id, b, l, c) { var f = DS[n].merge; if (!f) return null; try { return f(id, b, l, c); } catch (e) { return null; } }
  function toApply(r) { return r.merge ? { id: r.id, v: r.mv, cv: r.v, d: 0 } : r; }
  var NAMES = Object.keys(DS);
  var KEYMAP = {}; NAMES.forEach(function (n) { KEYMAP[DS[n].key] = n; });

  /* ---------- what was last synced (per record) ---------- */
  /* What each record looked like at the last sync is kept as a short fingerprint (h), not as a second full copy.
     Only the lists that are merged (stock items, expense days) keep the full text (v), because a merge needs it. */
  function H(str) {
    str = String(str); var h1 = 0xdeadbeef, h2 = 0x41c6ce57, ch, i;
    for (i = 0; i < str.length; i++) { ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + '.' + str.length.toString(36);
  }
  function mk(n, v, d) { var r = { h: H(v || ''), d: d ? 1 : 0 }; if (!d && DS[n] && DS[n].merge && !DS[n].fp) r.v = v; return r; }
  var meta = (function () {
    try {
      var m = JSON.parse(origGet.call(LS, META_KEY));
      if (m && m.ds) {
        if (m.v1At && Date.now() - m.v1At > 7 * 86400000) { try { LS.removeItem(OLD_META_KEY); } catch (e) {} }   // the older copy is dropped after a week
        return m;
      }
    } catch (e) {}
    try {       // first start of this version: build the compact copy from the older one. The older one stays for a week, so going back to the older app still works.
      var o = JSON.parse(origGet.call(LS, OLD_META_KEY));
      if (o && o.ds) {
        Object.keys(o.ds).forEach(function (n) { var rec = o.ds[n].rec || {}; Object.keys(rec).forEach(function (id) { rec[id] = mk(n, rec[id].v || '', rec[id].d); }); });
        o.v = 2; o.v1At = Date.now();
        try { origSet.call(LS, META_KEY, JSON.stringify(o)); } catch (e) {}
        return o;
      }
    } catch (e) {}
    return { v: 2, ds: {}, last: 0 };
  })();
  function saveMeta() { try { origSet.call(LS, META_KEY, JSON.stringify(meta)); } catch (e) {} }
  function dm(n) { return meta.ds[n] || (meta.ds[n] = { init: false, since: 0, rec: {} }); }
  function readObj(n) { try { var r = origGet.call(LS, DS[n].key); return r ? JSON.parse(r) : null; } catch (e) { return null; } }
  function localMap(n) { var o = readObj(n); if (!o) return null; try { return DS[n].to(o); } catch (e) { return null; } }

  // records that differ from what was last synced
  function diff(n) {
    var lm = localMap(n); if (!lm) return [];
    var sh = dm(n).rec, out = [], pm = pend[n] || {};
    Object.keys(lm).forEach(function (id) { var s = sh[id]; if (pm[id] && pm[id].merge) return; if (!s || s.d || s.h !== H(lm[id])) out.push({ id: id, v: lm[id], d: 0 }); });
    Object.keys(sh).forEach(function (id) { if (!sh[id].d && !(id in lm)) out.push({ id: id, v: '', d: 1 }); });
    return out;
  }
  // how many records wait to upload, per list. Pass a list of names to look at only those (the full check reads every list)
  function pendingCounts(only) { var o = {}; (Array.isArray(only) ? only.filter(function (n) { return NAMES.indexOf(n) > -1; }) : NAMES).forEach(function (n) { o[n] = dm(n).init ? diff(n).length : 0; }); return o; }

  /* ---------- status ---------- */
  var st = { state: cfg ? 'idle' : 'off', msg: '', last: meta.last || 0, user: null };
  var listeners = [];
  function setStatus(state, msg) {
    st.state = state; st.msg = msg || ''; st.last = meta.last || 0;
    listeners.slice().forEach(function (f) { try { f(getStatus()); } catch (e) {} });
  }
  function getStatus() { return { state: st.state, msg: st.msg, last: st.last, user: st.user, configured: !!cfg }; }
  function friendly(e) {
    var c = (e && (e.code || e.message)) || String(e);
    if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(c)) return 'Wrong email or password.';
    if (/too-many-requests/.test(c)) return 'Too many tries. Wait a few minutes and try again.';
    if (/network|unavailable|offline|dynamically imported|Failed to fetch|import/i.test(c)) return 'Could not reach Firebase. Check the internet connection. The apps keep working and will sync later.';
    if (/permission-denied/.test(c)) return 'Firebase refused this account. Check the Firestore rules and that the account exists.';
    if (/operation-not-allowed/.test(c)) return 'Email/Password sign-in is not turned on in Firebase.';
    return String(c);
  }

  /* ---------- real Firebase (can be replaced for tests) ---------- */
  function firebaseBackend() {
    var FB = null;
    function load() {
      if (FB) return Promise.resolve(FB);
      return Promise.all([import(FB_BASE + 'firebase-app.js'), import(FB_BASE + 'firebase-auth.js'), import(FB_BASE + 'firebase-firestore.js')]).then(function (m) {
        var app = m[0].initializeApp(cfg);
        FB = { au: m[1], fs: m[2], auth: m[1].getAuth(app), db: m[2].getFirestore(app) };
        try { m[1].getRedirectResult(FB.auth).catch(function () {}); } catch (e) {}
        return FB;
      });
    }
    return {
      init: function () { return load(); },
      onAuth: function (cb) { FB.au.onAuthStateChanged(FB.auth, function (u) { cb(u ? { email: u.email, uid: u.uid } : null); }); },
      signIn: function (email, pw) { return FB.au.signInWithEmailAndPassword(FB.auth, email, pw); },
      // Google sign-in: a popup first, and a full-page redirect when the popup cannot open (some phones and installed apps)
      signInGoogle: async function () {
        var provider = new FB.au.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        try { return await FB.au.signInWithPopup(FB.auth, provider); }
        catch (e) {
          if (e && /popup-blocked|operation-not-supported-in-this-environment|web-storage-unsupported/.test(e.code || '')) {
            try { origSet.call(LS, ON_KEY, '1'); } catch (x) {}
            return FB.au.signInWithRedirect(FB.auth, provider);
          }
          throw e;
        }
      },
      signOut: function () { return FB.au.signOut(FB.auth); },
      // Who is this account? The staff list says manager or cashier. An account with no line there is either an owner (owners can
      // list the staff) or somebody who is not staff. Returns null when it cannot tell (offline), so the saved role is kept.
      getRole: async function (email) {
        var F = FB.fs, id = String(email || '').toLowerCase();
        try {
          var s = await F.getDoc(F.doc(FB.db, 'staff', id));
          if (s.exists()) { var r = s.data() && s.data().role; return (r === 'manager' || r === 'cashier') ? r : 'none'; }
          try { await F.getDocs(F.query(F.collection(FB.db, 'staff'), F.limit(1))); return 'owner'; }
          catch (e2) { return /permission-denied/.test((e2 && e2.code) || '') ? 'none' : null; }
        } catch (e) { return /permission-denied/.test((e && e.code) || '') ? 'none' : null; }
      },
      setMany: function (coll, docs) {
        var F = FB.fs, chunks = [], i;
        for (i = 0; i < docs.length; i += 400) chunks.push(docs.slice(i, i + 400));
        return chunks.reduce(function (p, ch) {
          return p.then(function () {
            var b = F.writeBatch(FB.db);
            ch.forEach(function (d) { b.set(F.doc(FB.db, coll, d.id), { v: d.data.v, d: d.data.d, by: d.data.by, s: F.serverTimestamp() }); });
            return b.commit();
          });
        }, Promise.resolve());
      },
      // the public menu: one small document anyone can read (see firestore.rules). Staff only can write it.
      publishMenu: async function (json, email) {
        var F = FB.fs;
        await F.setDoc(F.doc(FB.db, 'public_menu', 'current'), { json: String(json), by: String(email || ''), t: F.serverTimestamp() });
      },
      // write only if the cloud still holds the version this phone last saw; otherwise hand the cloud version back
      setManyChecked: async function (coll, docs, H) {
        var F = FB.fs, res = { written: [], conflicts: [] }, i;
        for (i = 0; i < docs.length; i += 100) {
          var ch = docs.slice(i, i + 100);
          var r = await F.runTransaction(FB.db, async function (tx) {
            var refs = ch.map(function (d) { return F.doc(FB.db, coll, d.id); });
            var snaps = await Promise.all(refs.map(function (rf) { return tx.get(rf); }));
            var out = { written: [], conflicts: [] };
            snaps.forEach(function (sn, k) {
              var d = ch[k], x = sn.exists() ? sn.data() : null;
              if (x && !(H(String(x.v || '')) === d.expect.h && (x.d ? 1 : 0) === d.expect.d)) out.conflicts.push({ id: d.id, v: x.v || '', d: x.d ? 1 : 0, s: x.s && x.s.toMillis ? x.s.toMillis() : 0 });
              else { tx.set(refs[k], { v: d.data.v, d: d.data.d, by: d.data.by, s: F.serverTimestamp() }); out.written.push(d.id); }
            });
            return out;
          });
          res.written = res.written.concat(r.written); res.conflicts = res.conflicts.concat(r.conflicts);
        }
        return res;
      },
      // read a list ONE time and stop (no listener stays open). Same query as listen(), same shape of answer.
      read: async function (coll, sinceMs) {
        var F = FB.fs;
        var q = sinceMs ? F.query(F.collection(FB.db, coll), F.where('s', '>=', F.Timestamp.fromMillis(sinceMs))) : F.collection(FB.db, coll);
        var snap = await F.getDocs(q), docs = [];
        snap.forEach(function (dd) {
          var x = dd.data({ serverTimestamps: 'estimate' });
          docs.push({ id: dd.id, v: x.v || '', d: x.d ? 1 : 0, s: x.s && x.s.toMillis ? x.s.toMillis() : 0 });
        });
        return { docs: docs, fromCache: !!snap.metadata.fromCache };
      },
      listen: function (coll, sinceMs, cb, onErr) {
        var F = FB.fs;
        var q = sinceMs ? F.query(F.collection(FB.db, coll), F.where('s', '>=', F.Timestamp.fromMillis(sinceMs))) : F.collection(FB.db, coll);
        return F.onSnapshot(q, function (snap) {
          var docs = [];
          snap.docChanges().forEach(function (ch) {
            if (ch.type === 'removed') return;
            var x = ch.doc.data({ serverTimestamps: 'estimate' });
            docs.push({ id: ch.doc.id, v: x.v || '', d: x.d ? 1 : 0, s: x.s && x.s.toMillis ? x.s.toMillis() : 0 });
          });
          cb(docs, !!snap.metadata.fromCache);
        }, onErr);
      }
    };
  }
  var backend = window.MBCloudBackend || firebaseBackend();

  /* ---------- the free Firestore limit ---------- */
  // The free plan allows 50,000 reads and 20,000 writes a day and resets at midnight Pacific time. When Firestore says the quota is
  // used up, stop asking until then (retrying only floods the phone). Orders keep saving on the phone and upload after the reset.
  // Each phone also counts the reads it causes. Past READ_SOFT in a day it goes into low data mode: it stops watching the lists it does not
  // need right now (the kitchen tickets and the out of stock list stay live on the pages that show them). Press Sync now to read the rest.
  // 1500 a phone, because the free plan is 50,000 reads a day for ALL phones together.
  var READ_SOFT = 1500;
  function pacificDay(t) { try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date(t || Date.now())); } catch (e) { return new Date(t || Date.now()).toISOString().slice(0, 10); } }
  function nextReset() { var t = Date.now() + 60000, d = pacificDay(); while (pacificDay(t) === d && t < Date.now() + 26 * 3600000) t += 60000; return t; }
  var pausedUntil = 0;
  try { pausedUntil = +origGet.call(LS, 'marinabays_cloud_pause') || 0; } catch (e) {}
  function isQuotaErr(e) { return /resource-exhausted|quota/i.test(String((e && (e.code || e.message)) || e || '')); }
  function paused() { return pausedUntil > Date.now(); }
  function pauseForQuota() {
    pausedUntil = nextReset();
    try { origSet.call(LS, 'marinabays_cloud_pause', String(pausedUntil)); } catch (e) {}
    end();
    setStatus('error', 'The free cloud limit for today is used up. Orders keep saving on this phone and will upload after the daily reset (about 4 PM). To avoid this, switch the Firebase project to the Blaze plan with a small budget alert.');
    setTimeout(function () { if (user && !paused()) begin(); }, Math.max(1000, pausedUntil - Date.now() + 5000));
  }
  var readsDay = pacificDay(), readsToday = 0;
  try { var rr = JSON.parse(origGet.call(LS, 'marinabays_cloud_reads') || 'null'); if (rr && rr.d === readsDay) readsToday = rr.n || 0; } catch (e) {}
  function countReads(k) {
    var day = pacificDay(); if (day !== readsDay) { readsDay = day; readsToday = 0; }
    readsToday += k;
    try { origSet.call(LS, 'marinabays_cloud_reads', JSON.stringify({ d: readsDay, n: readsToday })); } catch (e) {}
  }
  function lowData() { return readsToday > READ_SOFT; }
  // writes counted the same way (only counts, never reads or writes the cloud). The free plan allows 20,000 writes a day for all phones together.
  var writesToday = 0;
  try { var ww = JSON.parse(origGet.call(LS, 'marinabays_cloud_writes') || 'null'); if (ww && ww.d === readsDay) writesToday = ww.n || 0; } catch (e) {}
  function countWrites(k) {
    var day = pacificDay(); if (day !== readsDay) { readsDay = day; readsToday = 0; }
    if (!writesDay || writesDay !== day) { writesDay = day; writesToday = 0; }
    writesToday += k;
    try { origSet.call(LS, 'marinabays_cloud_writes', JSON.stringify({ d: writesDay, n: writesToday })); } catch (e) {}
  }
  var writesDay = readsDay;

  /* ---------- reading from the cloud ---------- */
  var user = null, started = false, unsubs = [], applying = false, pend = {}, liveNames = [];   // liveNames: the lists this page has a live listener on
  var interacted = false, loadedAt = Date.now();
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (t) { window.addEventListener(t, function () { interacted = true; }, { capture: true, passive: true }); });

  /* Is this phone's clock right? Costs nothing: it only looks at the server time the cloud puts on each record it already sends.
     1. A record with a server time LATER than this phone's clock proves the phone is behind.
     2. A record this phone wrote a moment ago comes back with the server time of that write: the difference is how far ahead (or behind) the phone is.
     A warning only, a sale is never blocked. Measures older than a day are not used. */
  var recentW = {}, CLK_KEY = 'marinabays_clock_v1', clk = { drift: 0, at: 0, how: '' };
  try { var cs = JSON.parse(origGet.call(LS, CLK_KEY) || 'null'); if (cs && isFinite(cs.drift) && isFinite(cs.at)) clk = cs; } catch (e) {}
  function markWritten(ids) { var now = Date.now(); (ids || []).forEach(function (id) { recentW[id && id.id ? id.id : id] = now; }); var k = Object.keys(recentW); if (k.length > 800) k.slice(0, 400).forEach(function (x) { delete recentW[x]; }); }
  function setClock(drift, how) {
    var now = Date.now(), moved = Math.abs(drift - clk.drift) > 20000 || now - clk.at > 3600000;
    clk = { drift: Math.round(drift), at: now, how: how };
    if (moved) { try { origSet.call(LS, CLK_KEY, JSON.stringify(clk)); } catch (e) {} }
  }
  function noteClock(docs) {
    var now = Date.now(), lead = 0;
    docs.forEach(function (r) {
      if (!r || !r.s) return;
      if (r.s - now > lead) lead = r.s - now;
      var w = recentW[r.id]; if (w && now - w < 120000) { delete recentW[r.id]; var dr = now - r.s; if (Math.abs(dr) < 6 * 3600000) setClock(dr, 'echo'); }
    });
    if (lead > 300000 && lead < 48 * 3600000) setClock(-lead, 'future');
  }
  function clock() {
    var now = Date.now(), fresh = clk.at && now - clk.at < 86400000, d = fresh ? clk.drift : 0;
    return { drift: d, ms: Math.abs(d), minutes: Math.round(Math.abs(d) / 60000), ahead: d > 0, known: !!fresh, warn: !!fresh && Math.abs(d) > 300000, at: clk.at, how: clk.how };
  }
  function updateSince(n, docs) { var d = dm(n); noteClock(docs); docs.forEach(function (r) { if (r.s && r.s > d.since) d.since = r.s; }); }

  function classify(n, r, lm) {
    var d = dm(n), sh = d.rec[r.id];
    if (sh && sh.h === H(r.v || '') && !!sh.d === !!r.d) return 'same';
    var lv = lm[r.id];
    if (r.d ? lv === undefined : lv === r.v) return 'adopt';
    // Did this phone change the record since it last synced? A merged list keeps the text it synced (sh.v). The other lists keep only a
    // fingerprint (sh.h), so compare that. Without this, a phone that never touched a record counted as having changed it, ignored what
    // the other phone saved, and uploaded its old copy over it (a menu, settings or out of stock change never reached the other phones).
    var unchanged = (!sh || sh.d) ? lv === undefined : (sh.v !== undefined ? lv === sh.v : (lv !== undefined && H(lv) === sh.h));
    return unchanged ? 'fresh' : 'localwins';
  }
  function applyRecs(n, recs) {
    var d = dm(n), m = localMap(n) || {}, nr = [];
    recs.forEach(function (r) {
      if (r.d) { delete m[r.id]; nr.push([r.id, { v: '', d: 1 }]); }
      else { m[r.id] = r.v; nr.push([r.id, mk(n, r.cv != null ? r.cv : r.v, 0)]); }
    });
    var obj = DS[n].from(m, readObj(n));
    applying = true;
    try { origSet.call(LS, DS[n].key, JSON.stringify(obj)); }
    catch (e) {
      // the phone could not store the new data (probably full). Do NOT mark these records as synced:
      // otherwise the next upload would read them as deleted on this phone and delete them for everyone.
      d.init = false; d.retryAt = Date.now() + 30 * 60000; saveMeta();   // do not download the whole list again on every page
      setStatus('error', 'This phone could not save the latest data. Storage may be full. Download a backup, then free some space.');
      return false;
    } finally { applying = false; }
    nr.forEach(function (x) { d.rec[x[0]] = x[1]; });
    saveMeta();
    return true;
  }
  function reloadSoon() {
    try {
      var last = +sessionStorage.getItem('mb_cloud_reload') || 0;
      if (Date.now() - last < 10000) return false;
      sessionStorage.setItem('mb_cloud_reload', String(Date.now()));
    } catch (e) {}
    setTimeout(function () { window.location.reload(); }, 300);
    return true;
  }

  // first time this phone reads a list: the cloud wins for records that exist there, local-only records get uploaded
  function initial(n, docs) {
    var d = dm(n), lm = localMap(n) || {}, take = [];
    docs.forEach(function (r) {
      var has = r.id in lm;
      if (r.d) { if (has) take.push(r); else d.rec[r.id] = mk(n, '', 1); return; }
      if (has && lm[r.id] === r.v) { d.rec[r.id] = mk(n, r.v, 0); return; }
      if (has) { var mv0 = mergeRec(n, r.id, undefined, lm[r.id], r.v); if (mv0 != null && mv0 !== r.v) { take.push({ id: r.id, v: mv0, cv: r.v, d: 0 }); return; } }
      take.push(r);
    });
    if (take.length && !applyRecs(n, take)) return;   // keep the cursor and stay un-initialised, so this retries
    updateSince(n, docs);
    d.init = true; d.fullAt = Date.now(); delete d.retryAt; saveMeta();   // fullAt: when this list was last downloaded in full (shown on the Sync page)
    if (take.length && uses[n]) reloadSoon();
    push(n);
  }

  function incremental(n, docs) {
    var d = dm(n), lm = localMap(n) || {}, fresh = [];
    docs.forEach(function (r) {
      var c = classify(n, r, lm);
      if (c === 'adopt') d.rec[r.id] = mk(n, r.d ? '' : r.v, r.d);
      else if (c === 'fresh') fresh.push(r);
      else if (c === 'localwins') {
        // this phone changed the record too: the cloud version becomes the starting point and the local change goes up on top of it
        var sh = d.rec[r.id], pm = pend[n] && pend[n][r.id];
        var base = pm && pm.merge ? pm.base : (sh && !sh.d ? sh.v : undefined);
        var mv = r.d ? null : mergeRec(n, r.id, base, lm[r.id], r.v);
        d.rec[r.id] = mk(n, r.d ? '' : r.v, r.d);
        if (mv != null && mv !== lm[r.id]) fresh.push({ id: r.id, v: r.v, d: 0, merge: true, base: base, mv: mv });
      }
    });
    updateSince(n, docs); saveMeta();
    if (!fresh.length) return;
    if (!uses[n]) { applyRecs(n, fresh.map(toApply)); return; }       // this page does not hold that list in memory
    if (!interacted && Date.now() - loadedAt < 8000 && reloadSoon()) { applyRecs(n, fresh.map(toApply)); return; }
    var p = pend[n] || (pend[n] = {});
    fresh.forEach(function (r) { p[r.id] = r; });
    banner();
  }

  /* ---------- writing to the cloud ---------- */
  var timers = {}, pushing = {};
  function schedule(n) { clearTimeout(timers[n]); timers[n] = setTimeout(function () { push(n); }, 1200); }
  async function push(n) {
    if (!user || !backend || pushing[n] || paused()) return;
    var d = dm(n); if (!d.init) return;
    var ch = diff(n); if (!ch.length) return;
    pushing[n] = true;
    try {
      var known = [], plain = [], conflicts = [];
      function doc(c) { return { id: c.id, data: { v: c.v, d: c.d, by: user.email || '' } }; }
      ch.forEach(function (c) { (d.rec[c.id] && backend.setManyChecked ? known : plain).push(c); });
      if (plain.length) {                                   // records the cloud has never seen from this phone
        await backend.setMany(DS[n].coll, plain.map(doc)); countWrites(plain.length); markWritten(plain.map(function (x) { return x.id; }));
        plain.forEach(function (c) { d.rec[c.id] = mk(n, c.v, c.d); if (pend[n]) delete pend[n][c.id]; });
      }
      if (known.length) {                                   // records that exist: only write over the version this phone last saw
        var res = await backend.setManyChecked(DS[n].coll, known.map(function (c) {
          var x = doc(c), sh = d.rec[c.id]; x.expect = { h: sh.h, d: sh.d ? 1 : 0 }; return x;
        }), H);
        var bad = {}; res.conflicts.forEach(function (x) { bad[x.id] = 1; });
        known.forEach(function (c) { if (!bad[c.id]) { d.rec[c.id] = mk(n, c.v, c.d); if (pend[n]) delete pend[n][c.id]; } });
        conflicts = res.conflicts; countWrites(res.written.length); markWritten(res.written); countReads(known.length);      // the check reads each record once before it writes
      }
      meta.last = Date.now(); saveMeta(); setStatus('synced');
      if (conflicts.length) incremental(n, conflicts);      // someone else changed it first: merge, then upload again
    } catch (e) { if (isQuotaErr(e)) { pushing[n] = false; pauseForQuota(); return; }
      setStatus(/offline|unavailable|network|Failed to fetch/i.test(String((e && (e.code || e.message)) || e)) ? 'offline' : 'error', friendly(e)); }
    pushing[n] = false;
    if (diff(n).length && !paused()) schedule(n);   // changes made while sending
  }
  function flush() { NAMES.forEach(function (n) { push(n); }); }

  // notice every save the apps make to a synced list
  if (cfg) {
    Storage.prototype.setItem = function (k, v) {
      origSet.apply(this, arguments);
      if (!applying && this === LS && KEYMAP[k]) schedule(KEYMAP[k]);
    };
  }

  /* ---------- start and stop ---------- */
  function begin() {
    end();
    if (paused()) { setStatus('error', 'The free cloud limit for today is used up. Orders keep saving on this phone and will upload after the daily reset.'); return; }
    setStatus('syncing');
    var watched = 0, once = [];
    NAMES.forEach(function (n) {
      var d = dm(n), shown = !listenOnly || !!listenOnly[n];
      if (d.init && !shown) return;                                   // already read once, and this page does not show it
      if (d.init && lowData() && !(listenOnly && listenOnly[n] && (n === 'kitchen' || n === 'avail'))) return;   // over this phone's daily read budget
      if (!d.init && d.retryAt && d.retryAt > Date.now()) return;     // a failed download waits before trying again
      if (!d.init && !shown) { once.push(n); return; }                // never read, and this page does not show it: read it one time, no listener
      countReads(2);                                                  // starting a listener costs about 2 reads even with no news
      watched++; liveNames.push(n);
      unsubs.push(backend.listen(DS[n].coll, d.init ? d.since : 0, function (docs, fromCache) {
        if (!fromCache) countReads(docs.length);
        if (!dm(n).init) { if (fromCache) return; initial(n, docs); }
        else { if (fromCache && !docs.length) return; incremental(n, docs); }
        if (st.state !== 'error') setStatus('synced');
      }, function (err) { if (isQuotaErr(err)) { pauseForQuota(); return; } setStatus('error', friendly(err)); }));
    });
    once.forEach(function (n) { readOnce(n); });
    if (!watched && !once.length) setStatus('synced');                // nothing to watch here: uploads still work, so do not stay on "Syncing"
  }
  function end() { unsubs.forEach(function (u) { try { u(); } catch (e) {} }); unsubs = []; liveNames = []; }

  // Read one list ONE time and stop. A list that was never read here gets the full first read (initial); a list already read gets only
  // what changed since the last cursor (incremental). Nothing stays open. If the phone is offline the answer is empty and from the cache,
  // so nothing is marked as read and the next page load tries again (offline costs no reads).
  var reading = {};
  function fetchOnce(coll, since) {
    if (backend.read) return backend.read(coll, since);
    return new Promise(function (resolve, reject) {                   // a backend with only listen(): take the first server answer, then stop
      var un = null, fin = false, tm = null;
      function stop() { fin = true; clearTimeout(tm); if (un) { try { un(); } catch (e) {} un = null; } }
      un = backend.listen(coll, since, function (docs, fromCache) { if (fin) return; stop(); resolve({ docs: docs, fromCache: !!fromCache }); }, function (e) { if (fin) return; stop(); reject(e); });
      if (fin) { try { un(); } catch (e) {} un = null; }
      else tm = setTimeout(function () { if (fin) return; stop(); resolve({ docs: [], fromCache: true }); }, 20000);
    });
  }
  function readOnce(n) {
    if (reading[n]) return reading[n];
    var d = dm(n);
    countReads(2);                                                    // a query costs at least 1 read even with no news
    reading[n] = fetchOnce(DS[n].coll, d.init ? d.since : 0).then(function (res) {
      if (res.fromCache) return false;
      countReads(res.docs.length);
      if (!dm(n).init) initial(n, res.docs);
      else if (res.docs.length) incremental(n, res.docs);
      if (st.state !== 'error') setStatus('synced');
      return true;
    }, function (err) {
      if (isQuotaErr(err)) { pauseForQuota(); return false; }
      if (!dm(n).init) { dm(n).retryAt = Date.now() + 10 * 60000; saveMeta(); }   // a refused or failed first read waits 10 minutes, not on every page
      setStatus('error', friendly(err));
      return false;
    }).then(function (ok) { delete reading[n]; return ok; });
    return reading[n];
  }
  // Sync page: read every list once, then upload what waits. No listener is left open.
  async function pullNow() {
    if (!user) return { ok: 0, failed: 0 };
    if (paused()) return { ok: 0, failed: NAMES.length };
    setStatus('syncing');
    NAMES.forEach(function (n) { if (!dm(n).init) delete dm(n).retryAt; });   // a person pressing the button may retry a failed first read
    var res = await Promise.all(NAMES.map(function (n) { return readOnce(n); }));
    var ok = res.filter(Boolean).length, failed = res.length - ok;
    flush();
    if (failed && st.state !== 'error') setStatus('offline', friendly({ code: 'unavailable' }));
    else if (!failed && st.state !== 'error') setStatus('synced');
    return { ok: ok, failed: failed };
  }

  // Look up this account's role and hand it to roles.js. A failed or offline lookup keeps the role saved on the phone.
  // The lookup costs 1 to 2 reads, so it is NOT done on every page load. The role is saved on the phone (roles.js, with the time it was
  // confirmed) and looked up again only when: this is a real sign in (the flag below), a different account is signed in, there is no saved
  // role, or the saved role is older than 12 hours. A phone left open all day checks again from the 60 second timer below, at most every
  // 10 minutes while it keeps failing. A lookup that cannot finish (offline) changes nothing: the saved role stays.
  // This only decides what the screens show. The server still checks the staff list on every request (firestore.rules).
  var ROLE_CHECK = 'marinabays_role_check', ROLE_MAX_AGE = 12 * 3600000, ROLE_RETRY = 10 * 60000, roleTriedAt = 0;
  function markRoleCheck() { try { origSet.call(LS, ROLE_CHECK, '1'); } catch (e) {} }      // set at sign in, so the next lookup is not skipped (also across a redirect)
  function roleFresh(email) {
    var M = window.MBRole; if (!M || !M.role || !M.role()) return false;
    if (String(M.email ? M.email() : '') !== String(email || '').toLowerCase()) return false;
    var t = M.savedAt ? M.savedAt() : 0, age = Date.now() - t;
    if (!t || age < 0 || age > ROLE_MAX_AGE) return false;                                    // never saved, older than 12 hours, or the clock went back
    try { if (origGet.call(LS, ROLE_CHECK) === '1') return false; } catch (e) {}
    return true;
  }
  function findRole(email) {
    if (!backend.getRole || !window.MBRole) return;
    if (roleFresh(email)) return;
    roleTriedAt = Date.now();
    backend.getRole(email).then(function (r) {
      if (!r) return;                                                                         // could not tell (offline): keep the saved role, ask again later
      window.MBRole.set(email, r);
      try { origSet.call(LS, ROLE_CHECK, '0'); } catch (e) {}
    }, function () {});
  }

  async function start() {
    if (!cfg) { setStatus('off', 'Firebase is not set up.'); return; }
    if (started) return;
    started = true; setStatus('connecting');
    try {
      await backend.init(cfg);
      backend.onAuth(function (u) {
        user = u; st.user = u ? u.email : null;
        if (u) { begin(); findRole(u.email); } else { end(); setStatus('signedout'); }
      });
    } catch (e) { started = false; setStatus('offline', friendly(e)); }
  }

  /* ---------- small bar when another phone changed something ---------- */
  function banner() {
    if (document.getElementById('mb-cloud-bar') || !document.body) return;
    var b = document.createElement('div');
    b.id = 'mb-cloud-bar';
    b.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:9998;background:#0d3a4e;color:#fff;font:14px system-ui,sans-serif;padding:10px 16px;display:flex;gap:12px;align-items:center;justify-content:center';
    b.innerHTML = '<span>Updated on another phone.</span><button style="border:1.5px solid #fff;background:none;color:#fff;border-radius:6px;font:inherit;padding:4px 12px;cursor:pointer">Refresh</button>';
    b.querySelector('button').onclick = function () {
      NAMES.forEach(function (n) {
        var p = pend[n]; if (!p) return;
        var lm = localMap(n) || {}, take = [];
        Object.keys(p).forEach(function (id) {
          var r = p[id];
          if (r.merge) { var mv = mergeRec(n, id, r.base, lm[id], r.v); if (mv != null && mv !== lm[id]) take.push({ id: id, v: mv, cv: r.v, d: 0 }); }
          else if (classify(n, r, lm) === 'fresh') take.push(r);
        });
        if (take.length) applyRecs(n, take);
      });
      pend = {}; window.location.reload();
    };
    document.body.appendChild(b);
  }

  /* ---------- what this phone is costing (for the Sync page) ---------- */
  // reads counted today, the lists this page watches, when each list was last downloaded in full, and whether the phone's sync memory
  // (marinabays_sync_v2) is really saved. A phone that has data but no saved memory forgets which lists it has read, so it downloads
  // every list again on every page load. That is the most expensive thing a phone can do to the free reads.
  function usage() {
    var stored = null;
    try { var raw = origGet.call(LS, META_KEY); stored = raw ? JSON.parse(raw) : null; } catch (e) { stored = null; }
    var sd = stored && stored.ds ? stored.ds : {}, lists = {}, hasData = false, savedInit = 0, unsaved = [];
    NAMES.forEach(function (n) {
      var d = meta.ds[n] || {}, lm = localMap(n), saved = !!(sd[n] && sd[n].init);
      if (lm && Object.keys(lm).length) hasData = true;
      if (saved) savedInit++;
      if (d.init && !saved) unsaved.push(n);
      lists[n] = { init: !!d.init, fullAt: d.fullAt || 0, saved: saved };
    });
    var noMemory = hasData && savedInit === 0;
    return {
      reads: pacificDay() === readsDay ? readsToday : 0, writes: pacificDay() === writesDay ? writesToday : 0, readLimit: 50000, writeLimit: 20000, soft: READ_SOFT, low: lowData(), paused: paused(),
      listening: liveNames.slice(), lists: lists, hasData: hasData,
      memoryLost: !!user && st.state === 'synced' && hasData && (noMemory || unsaved.length > 0), noMemory: noMemory, unsaved: unsaved
    };
  }

  /* ---------- for the Sync page ---------- */
  window.MBCloud = {
    configured: !!cfg,
    status: getStatus,
    onStatus: function (f) { listeners.push(f); },
    names: NAMES.slice(),
    pending: pendingCounts,
    usage: usage, clock: clock,
    // true once this phone has read the list from the cloud at least once (before that, pending() is not meaningful)
    ready: function (n) { return !!(meta.ds[n] && meta.ds[n].init); },
    publishMenu: async function (json) {
      if (!user) throw new Error('Sign in on the Sync page first.');
      if (!backend || !backend.publishMenu) throw new Error('Publishing is not available here.');
      await backend.publishMenu(json, user.email || ''); countWrites(1);
    },
    start: start,
    signIn: async function (email, pw) {
      await start();
      if (!started) throw new Error(st.msg || 'Could not reach Firebase');
      markRoleCheck();
      await backend.signIn(String(email).trim(), pw);
      try { origSet.call(LS, ON_KEY, '1'); } catch (e) {}
    },
    signInGoogle: async function () {
      await start();
      if (!started) throw new Error(st.msg || 'Could not reach Firebase');
      markRoleCheck();
      await backend.signInGoogle();
      try { origSet.call(LS, ON_KEY, '1'); } catch (e) {}
    },
    signOut: async function () {
      try { origSet.call(LS, ON_KEY, '0'); } catch (e) {}
      end(); if (started) await backend.signOut();
    },
    syncNow: function () { if (!user) return Promise.resolve(); flush(); return Promise.resolve(); },
    // read every list ONE time (what changed since last time), then upload what waits. Resolves to { ok, failed } (lists read, lists not read)
    pullNow: pullNow,
    // forget what was synced; the next sync treats the cloud as the source for records it has
    resync: function () { end(); meta.ds = {}; saveMeta(); if (user) begin(); }
  };

  /* ---------- automatic ---------- */
  window.addEventListener('online', function () { if (cfg && origGet.call(LS, ON_KEY) === '1') { if (!started) start(); else flush(); } });
  document.addEventListener('visibilitychange', function () { if (document.hidden) flush(); });
  setInterval(function () { if (user) { flush(); if (Date.now() - roleTriedAt > ROLE_RETRY) findRole(user.email); } }, 60000);   // findRole does nothing while the saved role is recent
  if (cfg && origGet.call(LS, ON_KEY) === '1') start();
})();
