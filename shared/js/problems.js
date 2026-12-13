/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved.
   "Problems found": one broken order or shift report must never crash the POS.
   - okSale / okReport say if a saved record is usable. They are deliberately loose: only a record that would break a screen is a problem.
   - A broken record is SKIPPED on screen but KEPT in storage (shift-lib writes it back unchanged), so nothing is ever lost or deleted here.
   - The list is kept in memory and found again from the saved data on every load. Nothing is written to storage by reading.
   - scan() reads the saved orders and shifts straight from storage (for the Data page and the tests). */
(function () {
  var found = {};        // key -> problem, for this page load
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function num(v) { return typeof v === 'number' && isFinite(v); }
  // why an order cannot be used, or '' when it is fine
  function saleWhy(s) {
    if (!isObj(s)) return 'not an order';
    if (typeof s.id !== 'string' || !s.id) return 'no order id';
    if (!num(s.net)) return 'no total';
    if (!Array.isArray(s.lines)) return 'no items';
    for (var i = 0; i < s.lines.length; i++) if (!isObj(s.lines[i])) return 'an item line is broken';
    return '';
  }
  function reportWhy(h) {
    if (!isObj(h)) return 'not a shift report';
    if (!num(h.no)) return 'no shift number';
    return '';
  }
  function okSale(s) { return saleWhy(s) === ''; }
  function okReport(h) { return reportWhy(h) === ''; }
  function sig(x) { try { return JSON.stringify(x); } catch (e) { return String(x); } }
  function nameOf(kind, x) {
    if (kind === 'order') return isObj(x) && x.rno ? String(x.rno) : (isObj(x) && typeof x.id === 'string' ? x.id : '(no id)');
    return isObj(x) && x.no != null ? 'Shift ' + x.no : '(no number)';
  }
  // remember a broken record (once). Returns true when it is new.
  function report(kind, x, why) {
    var k = kind + '|' + sig(x).slice(0, 400);
    if (found[k]) return false;
    var text = sig(x); found[k] = { kind: kind, name: nameOf(kind, x), why: why, text: text.length > 300 ? text.slice(0, 300) + '...' : text, raw: x };
    try { if (window.console && console.warn) console.warn('Problems found: skipped a broken ' + kind + ' (' + why + ')'); } catch (e) {}
    return true;
  }
  function list() { return Object.keys(found).map(function (k) { return found[k]; }); }
  function count() { return Object.keys(found).length; }
  function forget() { found = {}; }
  // read the saved data directly (does not need shift-lib)
  function readKey(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function scan() {
    var out = [], s = readKey('marinabays_sales_v1'), h = readKey('marinabays_shifts_v1');
    if (s && Array.isArray(s.sales)) s.sales.forEach(function (x) { var w = saleWhy(x); if (w) out.push({ kind: 'order', name: nameOf('order', x), why: w, raw: x }); });
    if (h && Array.isArray(h.hist)) h.hist.forEach(function (x) { var w = reportWhy(x); if (w) out.push({ kind: 'shift', name: nameOf('shift', x), why: w, raw: x }); });
    return out;
  }
  window.MBProblems = { okSale: okSale, okReport: okReport, saleWhy: saleWhy, reportWhy: reportWhy, report: report, list: list, count: count, forget: forget, scan: scan };
})();
