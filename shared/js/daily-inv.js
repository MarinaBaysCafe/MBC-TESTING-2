/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved.

   The daily inventory database (the Bar / Kitchen / Stockroom sheets in apps/inventory/) and its link to the POS.

   After a shift is closed, the cups and lids that its drinks used are put into OUT on the Bar sheet of that day
   (12oz dabba, 16oz dabba, 22oz dabba, 12oz double wall, Dome lids, Flat lids, Black lids). The numbers come from the
   sales of every CLOSED shift on that date (Philippine date of the sale), so they are always worked out again from the
   sales and never added up by hand: closing a second shift, a correction or a deleted shift just changes the total.

   Two fields on the Bar row keep this tidy:
     a = how much the closed shifts used (from sales)       u = OUT, the number the sheet uses
   While OUT is empty or still equal to a, the sales own it and it follows them. If someone types another OUT, that number
   stays and the sheet offers "Use <a>" to go back. The row's other fields (OI, IN, opening count) are never touched.

   This file reads and writes the one storage key below directly, so it works on any page and never overwrites a newer copy:
   it reads the stored data fresh every time, and the inventory page merges these writes with its own (apps/inventory/js/core/store.js).
   Keep KEY equal to STORAGE_KEY in apps/inventory/js/config.js. */
(function () {
  var KEY = 'marinabays_dailyinv_v1', LEGACY_KEY = 'cafe_inventory_v1';
  var SALES_KEY = 'marinabays_sales_v1', SHIFTS_KEY = 'marinabays_shifts_v1';
  var SHEET = 'bar', SHEETS = ['bar', 'kitchen', 'stock'];
  // names the POS produces (shift-lib cupName / lidName) that are on the default Bar list
  var CANON = ['12oz dabba', '16oz dabba', '22oz dabba', '12oz double wall', 'Dome lids', 'Flat lids', 'Black lids'];
  var phFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' });

  function phDate(ts) { return phFmt.format(new Date(ts)); }
  function addDays(d, n) { var x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
  function today() { return phDate(Date.now()); }
  function r2(n) { n = Number(n) || 0; var a = Math.abs(n), r = /e/i.test(String(a)) ? Math.round(a * 100) / 100 : Number(Math.round(Number(a + 'e2')) + 'e-2'); return r === 0 ? 0 : (n < 0 ? -r : r); }   // centavo rounding that does not drop 1.005 to 1
  function qty(v) {                                     // same reading as the sheet: "" -> null, "os" -> 0, "3,5" -> 3.5
    if (v == null) return null;
    var s = String(v).trim(); if (s === '') return null;
    if (/^os$/i.test(s)) return 0;
    var n = Number(s.replace(',', '.'));
    return isFinite(n) && n >= 0 ? n : null;
  }
  function readJson(key, dflt) { try { var v = JSON.parse(localStorage.getItem(key)); if (v && typeof v === 'object') return v; } catch (e) {} return dflt; }
  function valid(db) { return !!db && typeof db === 'object' && !Array.isArray(db) && db.sheets && typeof db.sheets === 'object' && db.days && typeof db.days === 'object'; }

  /* ---------- the database ---------- */
  // { db, adopted }. A phone that has none yet starts from the standalone app's data if that is found (same web address), else empty.
  function load() {
    var db = readJson(KEY, null);
    if (valid(db)) return { db: db, adopted: false };
    var old = readJson(LEGACY_KEY, null);
    if (valid(old)) return { db: old, adopted: true };
    return { db: { v: 2, sheets: {}, days: {}, settings: { theme: 'auto' } }, adopted: false };
  }
  function save(db) { try { localStorage.setItem(KEY, JSON.stringify(db)); return true; } catch (e) { return false; } }
  function read() { return load().db; }
  // call before the inventory page starts: copies the standalone app's data in once
  function adoptLegacy() { var l = load(); return l.adopted ? save(l.db) : false; }

  /* ---------- cups and lids from the sales ---------- */
  function listNames(db) {
    var raw = db.sheets && db.sheets[SHEET];
    if (typeof raw !== 'string') return null;           // never edited: the default list is in use
    var map = {};
    raw.split('\n').forEach(function (line) {
      var x = line.trim(); if (!x || x.charAt(0) === '#') return;
      var n = x.split('|')[0].trim(); if (n) map[n.toLowerCase()] = n;
    });
    return map;
  }
  function resolve(map, name) {
    var low = String(name).toLowerCase(), i;
    if (map) return map[low] || null;
    for (i = 0; i < CANON.length; i++) if (CANON[i].toLowerCase() === low) return CANON[i];
    return null;
  }
  /* what the CLOSED shifts used on each date: { date: { "16oz dabba": 12, "Flat lids": 9 } }.
     A sale counts when its shift is closed. A corrected sale still counts (the drink was made) unless it was corrected
     with "Return cups/lids to stock" (sale.ret). */
  function wantsByDate(dates) {
    var out = {}, closed = {}, sales;
    dates.forEach(function (d) { out[d] = {}; });
    (readJson(SHIFTS_KEY, { hist: [] }).hist || []).forEach(function (h) { if (h && h.no != null && !h.del && !h.test) closed[h.no] = 1; });      // a deleted or test shift report does not count
    sales = readJson(SALES_KEY, { sales: [] }).sales;
    (Array.isArray(sales) ? sales : []).forEach(function (s) {
      if (!s || !s.lines || s.del || s.test || !closed[s.shift] || (s.cor && s.ret)) return;      // deleted and test orders do not count
      var d = phDate(s.t), w = out[d]; if (!w) return;
      s.lines.forEach(function (l) {
        var q = Number(l.qty) || 0; if (!(q > 0)) return;
        if (l.cup) w[l.cup] = (w[l.cup] || 0) + q;
        if (l.lid) w[l.lid] = (w[l.lid] || 0) + q;
      });
    });
    return out;
  }
  function ensureRow(db, date, name) {
    var day = db.days[date] || (db.days[date] = {}), b = day[SHEET] || (day[SHEET] = { staff: '', rows: {} });
    if (!b.rows) b.rows = {};
    return b.rows[name] || (b.rows[name] = { o: '', i: '', u: '', b: '' });
  }
  // put one date's numbers into the Bar sheet. Returns true if anything changed.
  function applyDate(db, date, wants) {
    var rows = (((db.days[date] || {})[SHEET]) || {}).rows || {}, map = listNames(db), want = {}, names = {}, changed = false;
    Object.keys(wants || {}).forEach(function (raw) { var n = resolve(map, raw); if (n) want[n] = (want[n] || 0) + wants[raw]; });
    Object.keys(rows).forEach(function (n) { if (rows[n] && qty(rows[n].a) != null) names[n] = 1; });   // numbers that may have to go away
    Object.keys(want).forEach(function (n) { names[n] = 1; });
    Object.keys(names).forEach(function (n) {
      var w = r2(want[n] || 0), r = rows[n], a = r ? qty(r.a) : null, u = r ? qty(r.u) : null;
      var own = a == null ? u == null : u === a;        // the sales own OUT: it is empty, or still what they put there
      if (w > 0) {
        if (a === w) return;
        r = ensureRow(db, date, n);
        if (own) r.u = String(w);
        r.a = String(w); changed = true;
      } else if (a != null) {
        if (own) r.u = '';
        delete r.a; changed = true;
      }
    });
    return changed;
  }
  /* Work out these dates again from the sales and update the sheet. Safe to call as often as you like.
     Called when a shift is closed, a correction returns cups and lids, a shift is deleted, and when the inventory page opens. */
  function syncDates(dates) {
    var seen = {}, list = [], l, n = 0, w;
    (dates || []).forEach(function (d) { if (/^\d{4}-\d{2}-\d{2}$/.test(d) && !seen[d]) { seen[d] = 1; list.push(d); } });
    if (!list.length) return 0;
    l = load(); w = wantsByDate(list);
    list.forEach(function (d) { if (applyDate(l.db, d, w[d])) n++; });
    if (n || l.adopted) save(l.db);
    return n;
  }
  function syncRecent() { var t = today(); return syncDates([t, addDays(t, -1)]); }

  /* ---------- small readers for the Calendar, Home, Data and Recipes pages ---------- */
  function counted(bucket) {
    var n = 0, rows = (bucket && bucket.rows) || {};
    Object.keys(rows).forEach(function (k) { var r = rows[k]; if (r && (qty(r.u) != null || qty(r.b) != null)) n++; });
    return n;
  }
  // { bar:{done, staff}, kitchen:{...}, stock:{...}, done } for one date
  function summary(date) {
    var day = read().days[date] || {}, out = { done: 0 };
    SHEETS.forEach(function (s) { var b = day[s], n = counted(b); out[s] = { done: n, staff: (b && b.staff) || '' }; out.done += n; });
    return out;
  }
  function stats() {
    var db = read(), days = 0;
    Object.keys(db.days).forEach(function (d) { if (SHEETS.some(function (s) { return counted(db.days[d][s]) > 0; })) days++; });
    return { days: days };
  }
  // every item name on the lists that have been edited or saved (for suggestions in other apps)
  function itemNames() {
    var db = read(), out = [], seen = {};
    SHEETS.forEach(function (s) {
      var raw = db.sheets[s]; if (typeof raw !== 'string') return;
      raw.split('\n').forEach(function (line) {
        var x = line.trim(); if (!x || x.charAt(0) === '#') return;
        var n = x.split('|')[0].trim(); if (n && !seen[n.toLowerCase()]) { seen[n.toLowerCase()] = 1; out.push(n); }
      });
    });
    return out;
  }
  // every item on the Bar, Kitchen and Stockroom lists, as { key: 'bar|Milk', sheet: 'bar', name: 'Milk' } (the stock ledger and the recipe link use these)
  function itemsBySheet() {
    var db = read(), out = [], seen = {};
    SHEETS.forEach(function (s) {
      var raw = db.sheets[s]; if (typeof raw !== 'string') return;
      raw.split('\n').forEach(function (line) {
        var x = line.trim(); if (!x || x.charAt(0) === '#') return;
        var n = x.split('|')[0].trim(); if (!n) return; var k = s + '|' + n; if (!seen[k]) { seen[k] = 1; out.push({ key: k, sheet: s, name: n }); }
      });
    });
    return out;
  }
  // Data > Start fresh: every day's counts go, the item lists and the theme stay
  function clearDays() { var l = load(); l.db.days = {}; return save(l.db); }

  window.MBDailyInv = {
    KEY: KEY, SHEETS: SHEETS, read: read, adoptLegacy: adoptLegacy,
    syncDates: syncDates, syncRecent: syncRecent, wantsByDate: wantsByDate, applyDate: applyDate,
    summary: summary, stats: stats, itemNames: itemNames, itemsBySheet: itemsBySheet, clearDays: clearDays, today: today, addDays: addDays, phDate: phDate
  };
})();
