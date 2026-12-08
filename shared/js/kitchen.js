/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved.

   Kitchen tickets: the food of each order, for the kitchen screen (apps/kitchen/).

   The POS calls send() after an order is saved. Only food goes to the kitchen screen (drinks, pastries and anything not in a Food section are left out; see isFood in shift-lib.js). The printed kitchen copy is different: it is the full receipt, same as the bar copy.
   receipt). An order with no food sends nothing. The tickets live in one synced list (marinabays_kitchen_v1, sync_kitchen), one
   record per ticket, so the kitchen screen gets them through cloud.js like any other list.

   A ticket follows the order through its changes:
   - Correct order: the new order (sale.fix = the old one) updates the same ticket. Changed or new lines are marked (hl), lines
     that were taken out are kept in gone (shown as CANCELLED), and the ticket shows UPDATED.
   - Mark corrected or Delete (or a deleted shift): the ticket gets a red VOID banner (voidOrder).
   - Done takes the ticket off the board. Recall brings back one of the last 5 done tickets.

   Limits: a ticket changed on two phones at the same moment keeps the version saved last (like the other lists).
   Done tickets are kept for a while so Recall works; the oldest are dropped. */
(function () {
  var KEY = 'marinabays_kitchen_v1', DONE_KEEP = 30, RECALL_N = 5;
  var LATE_MS = 60 * 60000, WAIT_MS = 30000;

  function load() {
    try { var v = JSON.parse(localStorage.getItem(KEY)); if (v && Array.isArray(v.tickets)) return v.tickets; } catch (e) {}
    return [];
  }
  function prune(list) {
    var open = list.filter(function (t) { return !t.done; });
    var done = list.filter(function (t) { return t.done; }).sort(function (a, b) { return (b.doneT || 0) - (a.doneT || 0); }).slice(0, DONE_KEEP);
    return open.concat(done).sort(function (a, b) { return (a.t || 0) - (b.t || 0); });
  }
  function save(list) {
    try { localStorage.setItem(KEY, JSON.stringify({ tickets: prune(list) })); return true; } catch (e) { return false; }
  }

  // one food line, the way the kitchen reads it: name, options (size, choices, add-ons) and the note
  function opts(l) {
    var o = [];
    if (l.opt) o.push(String(l.opt));
    (l.sel || []).forEach(function (x) { if (x && x.v) o.push(String(x.v)); });
    (l.addons || []).forEach(function (a) { if (a && a.n) o.push('+ ' + a.n); });
    return o;
  }
  function norm(l) { return { name: String(l.name || ''), opts: opts(l), note: String(l.note || ''), qty: Number(l.qty) || 1, hl: 0 }; }
  function sig(l) { return JSON.stringify([l.name, l.opts, l.note, l.qty]); }
  function foodOf(sale) {
    var S = window.MBShift;
    return S ? S.foodLines(sale.lines || []) : (sale.lines || []).filter(function (l) { return !l.drink; });
  }

  /* Compares the new food with the last version on the ticket.
     lines: the new lines, each with hl = 1 when it is new or changed.
     gone:  the lines of the old version that are no longer there (shown struck through as CANCELLED). */
  function diffLines(oldL, newL) {
    var oc = {}, nc = {}, lines = [], gone = [];
    (oldL || []).forEach(function (l) { var k = sig(l); oc[k] = (oc[k] || 0) + 1; });
    (newL || []).forEach(function (l) { var k = sig(l); nc[k] = (nc[k] || 0) + 1; });
    (newL || []).forEach(function (l) {
      var k = sig(l), x = norm(l);
      if (oc[k] > 0) { oc[k]--; x.hl = 0; } else x.hl = 1;
      lines.push(x);
    });
    (oldL || []).forEach(function (l) { var k = sig(l); if (nc[k] > 0) nc[k]--; else gone.push(norm(l)); });
    return { lines: lines, gone: gone };
  }

  /* Called after an order is saved. Returns { ok, ticket } (ticket null when there is no food).
     ok is false only when the phone could not save the ticket (storage full). */
  function send(sale) {
    var list = load(), food = foodOf(sale).map(norm), fix = sale.fix, t = null;
    if (fix) list.forEach(function (x) { if (!t && (x.ids || []).indexOf(fix) > -1) t = x; });
    if (!t && !food.length) return { ok: true, ticket: null };
    if (!t) {
      t = { id: sale.id, ids: [sale.id], oid: sale.id, rno: String(sale.rno || ''), q: sale.q || sale.n || 0, shift: sale.shift, type: sale.type === 'take' ? 'take' : 'dine',
            bp: sale.bp || 0, tb: sale.tb || 0, cust: sale.cust || '', t: sale.t || Date.now(), rev: 0, ut: 0,
            lines: food, gone: [], void: 0, voidWhy: '', done: 0, doneT: 0 };
      list.push(t);
    } else {
      var d = diffLines(t.lines, food);
      t.lines = d.lines; t.gone = d.gone; t.rev = (t.rev || 0) + 1; t.ut = sale.t || Date.now();
      t.ids.push(sale.id); t.oid = sale.id; t.rno = String(sale.rno || ''); t.q = sale.q || sale.n || t.q;
      t.type = sale.type === 'take' ? 'take' : 'dine'; t.bp = sale.bp || 0; t.tb = sale.tb || 0; t.cust = sale.cust || '';
      t.void = 0; t.voidWhy = ''; t.done = 0; t.doneT = 0;          // a corrected order that has food back on the board
    }
    return { ok: save(list), ticket: t };
  }

  // the order was marked corrected or deleted: its ticket shows VOID
  function voidOrder(oid, why) {
    var list = load(), hit = false;
    list.forEach(function (t) { if (t.oid === oid) { t.void = 1; t.voidWhy = why === 'deleted' ? 'deleted' : 'corrected'; t.voidT = Date.now(); hit = true; } });
    if (hit) save(list);
    return hit;
  }

  function markDone(id) {
    var list = load(), hit = false;
    list.forEach(function (t) { if (t.id === id && !t.done) { t.done = 1; t.doneT = Date.now(); hit = true; } });
    return hit && save(list);
  }
  // the last RECALL_N done tickets, newest first
  function recent() {
    return load().filter(function (t) { return t.done; }).sort(function (a, b) { return (b.doneT || 0) - (a.doneT || 0); }).slice(0, RECALL_N);
  }
  function recall(id) {
    var ok = recent().some(function (t) { return t.id === id; });
    if (!ok) return false;
    var list = load();
    list.forEach(function (t) { if (t.id === id) { t.done = 0; t.doneT = 0; } });
    return save(list);
  }
  // the tickets still on the board, oldest first
  function open() { return load().filter(function (t) { return !t.done; }); }

  /* Where the ticket of an order is, for the POS line "Sent to kitchen":
     off      cloud is not set up on this phone
     signedout  signed out, so nothing reaches the kitchen yet
     none     the order has no food, nothing to send
     sending  saved on this phone, not yet confirmed by the cloud
     sent     the cloud has it
     failed   no internet or a sync problem (show Retry) */
  function status(oid) {
    var C = window.MBCloud;
    if (!C || !C.configured) return 'off';
    var s = C.status();
    if (!s || !s.user) return 'signedout';
    var has = load().some(function (t) { return (t.ids || []).indexOf(oid) > -1; });
    if (!has) return 'none';
    if (!C.ready('kitchen')) return 'sending';
    if (s.state === 'offline' || s.state === 'error') return 'failed';
    var p = C.pending(['kitchen']);
    if ((p.kitchen || 0) === 0 && s.state === 'synced') return 'sent';
    return 'sending';
  }
  function retry() { try { if (window.MBCloud) window.MBCloud.syncNow(); } catch (e) {} }

  window.MBKitchen = {
    KEY: KEY, LATE_MS: LATE_MS, WAIT_MS: WAIT_MS, RECALL_N: RECALL_N,
    list: load, open: open, recent: recent, send: send, voidOrder: voidOrder, markDone: markDone, recall: recall,
    status: status, retry: retry, diffLines: diffLines, norm: norm
  };
})();
