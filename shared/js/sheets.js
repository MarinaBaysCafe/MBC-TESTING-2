/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved.
   Sends every order to a Google Sheet, one row per item, through a small Google Apps Script (docs/google-sheets/Code.gs).
   - The sheet is a report copy. The app and Firestore stay the real record. Nothing is read back from the sheet.
   - Safe to repeat: the sheet replaces the rows of an order that it already has, so sending twice never doubles anything.
   - Nothing is lost when offline or when Google is down: an order stays "waiting" until the sheet confirms it.
   - A corrected order is sent again with Status Corrected. An order deleted on this phone is marked Deleted (rows stay, for the record).
   - Set up per phone (Data page, managers only). The web address and the secret code are kept on the phone under mbsheets_*,
     so they are NOT in backups and NOT in cloud sync. Every phone that should send orders needs them.
   - Only the last 3 days are checked each time. "Send past orders" sends the rest.
   API: MBSheets.status(), configure({url, token, on}), test(), kick(), sendAll(), rows(sale), HEADER */
(function () {
  var CFG = 'mbsheets_cfg_v1', SENT = 'mbsheets_sent_v1', DEL = 'mbsheets_del_v1', STATE = 'mbsheets_state_v1';
  var BATCH = 15, WINDOW_MS = 3 * 86400000, EVERY_MS = 30000, TIMEOUT_MS = 25000;
  var HEADER = ['Order ID', 'Order no.', 'Date', 'Time', 'Shift', 'POS', 'Cashier', 'Type', 'Customer', 'Beeper', 'Table',
    'Line', 'Item', 'Size', 'Add-ons', 'Note', 'Qty', 'Unit price', 'Line discount', 'Line total',
    'Order gross', 'Order discount', 'Order net', 'Payment', 'Discounts used', 'Status', 'Corrected at', 'Owner order'];
  var busy = false, timer = null, lastKick = 0;

  function get(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function put(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function cfg() { var c = get(CFG, {}); return { url: String(c.url || ''), token: String(c.token || ''), on: !!c.on }; }
  function ready() { var c = cfg(); return c.on && /^https:\/\/script\.google\.com\/macros\/s\/[^\s]+\/exec$/.test(c.url) && !!c.token; }
  function sales() { try { var S = window.MBShift; return S && S.sales ? S.sales() : []; } catch (e) { return []; } }

  /* ---------- one order to rows ---------- */
  function m2(x) { return Math.round((Number(x) || 0) * 100) / 100; }
  function manila(t) { return new Date(t + 8 * 3600000).toISOString(); }   // the cafe is on Philippine time (no daylight saving)
  function orderNo(s) { return s.rno || (s.n != null ? '#' + s.n : ''); }
  function payText(s) {
    var parts = [];
    if (m2(s.ca) > 0) parts.push('Cash ' + m2(s.ca).toFixed(2));
    (s.pays || []).forEach(function (p) { parts.push(String(p.name || 'E-wallet') + ' ' + m2(p.amt).toFixed(2) + (p.ref ? ' (ref ' + p.ref + ')' : '')); });
    return parts.join(' + ') || (s.pay === 'ewallet' ? 'E-wallet' : 'Cash');
  }
  function rows(s) {
    var iso = manila(s.t), lines = s.lines && s.lines.length ? s.lines : [null], out = [];
    var disc = (s.discs || []).map(function (x) { return x && x.name ? x.name + (x.item ? ' (' + x.item + ')' : '') : ''; }).filter(Boolean).join(', ');
    var refAt = s.cor && s.corT ? manila(s.corT).slice(0, 10) + ' ' + manila(s.corT).slice(11, 16) : '';
    lines.forEach(function (l, i) {
      var unit = 0, add = '', row;
      if (l) {
        unit = Number(l.price) || 0;
        (l.addons || []).forEach(function (a) { unit += Number(a.p) || 0; });
        // the section's option choices (for example Iced) come first, then the extras
        add = (l.sel || []).map(function (x) { return String(x.v); }).concat((l.addons || []).map(function (a) { return String(a.n) + (a.q > 1 ? ' x' + a.q : ''); })).join(', ');
      }
      var first = i === 0;
      row = [s.id, orderNo(s), iso.slice(0, 10), iso.slice(11, 16), s.shift == null ? '' : s.shift, s.pos || '', s.emp || '', s.type === 'take' ? 'Take out' : 'Dine in',
        s.cust || '', s.bp || '', s.tb || '',
        l ? i + 1 : '', l ? l.name : '', l ? l.opt || '' : '', add, l ? l.note || '' : '', l ? l.qty : '', l ? m2(unit) : '', l ? m2(l.disc) : '', l ? m2(unit * l.qty - (Number(l.disc) || 0)) : '',
        // the order totals sit on the first row only, so a sum of the column is never counted twice
        first ? m2(s.gross) : '', first ? m2(s.disc) : '', first ? m2(s.net) : '', first ? payText(s) : '', first ? disc : '',
        s.cor ? 'Corrected' : 'Paid', first ? refAt : '', first && s.own ? 'Yes' : ''];
      out.push(row);
    });
    return out;
  }
  function hash(s) { var t = JSON.stringify(s), h = 5381, i; for (i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + ':' + t.length; }

  /* ---------- what is waiting ---------- */
  function waiting(all) {
    var sent = get(SENT, {}), cut = Date.now() - WINDOW_MS;
    return sales().filter(function (s) { return s && s.id && (all || s.t >= cut) && sent[s.id] !== hash(s); });
  }
  function deletions() { var sent = get(SENT, {}); return get(DEL, []).filter(function (id) { return id in sent; }); }
  function state() { return get(STATE, { last: 0, err: '', total: 0 }); }

  /* ---------- talking to the script ---------- */
  async function post(body) {
    var c = cfg(), ctl = typeof AbortController === 'function' ? new AbortController() : null, to = ctl ? setTimeout(function () { ctl.abort(); }, TIMEOUT_MS) : null;
    try {
      body.token = c.token;
      var r = await fetch(c.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow', signal: ctl ? ctl.signal : undefined });
      var j; try { j = await r.json(); } catch (e) { throw new Error('The sheet did not answer properly. Check the web address.'); }
      if (!j || j.ok !== true) throw new Error(j && j.error ? String(j.error) : 'The sheet refused it.');
      return j;
    } finally { if (to) clearTimeout(to); }
  }
  function nice(e) {
    var t = String((e && e.message) || e);
    return /abort/i.test(t) ? 'The sheet took too long to answer.' : /Failed to fetch|NetworkError|Load failed/i.test(t) ? 'No internet, or Google could not be reached.' : t;
  }
  function setState(p) { var s = Object.assign(state(), p); put(STATE, s); }

  async function run(all) {
    if (busy || !ready()) return { sent: 0 };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return { sent: 0, offline: true };
    busy = true; var n = 0;
    try {
      for (var guard = 0; guard < 400; guard++) {
        var list = waiting(all).slice(0, BATCH), del = deletions().slice(0, 40);
        if (!list.length && !del.length) break;
        var j = await post({ action: 'orders', header: HEADER, orders: list.map(function (s) { return { id: s.id, rows: rows(s) }; }), deleted: del });
        var sent = get(SENT, {});
        list.forEach(function (s) { sent[s.id] = hash(s); });
        del.forEach(function (id) { delete sent[id]; });
        put(SENT, sent);
        put(DEL, get(DEL, []).filter(function (id) { return del.indexOf(id) < 0; }));
        n += list.length; setState({ last: Date.now(), err: '', total: state().total + list.length });
      }
    } catch (e) { setState({ err: nice(e) }); }
    finally { busy = false; }
    return { sent: n };
  }

  /* ---------- deletes on this phone are marked in the sheet ---------- */
  function noteDeleted(ids) {
    var sent = get(SENT, {}), d = get(DEL, []);
    ids.forEach(function (id) { if (id in sent && d.indexOf(id) < 0) d.push(id); });
    put(DEL, d.slice(-500));
  }
  function hook() {
    var S = window.MBShift; if (!S || S.__sheetsHooked) return; S.__sheetsHooked = true;
    var del = S.deleteSale, delShift = S.deleteShift;
    if (typeof del === 'function') S.deleteSale = function (id) { var r = del.apply(S, arguments); if (r) { noteDeleted([id]); kick(); } return r; };
    var rest = S.restoreSale, restShift = S.restoreShift;
    // a restored order is sent again as a normal order (and no longer marked Deleted in the sheet)
    function noteRestored(ids) { var sent = get(SENT, {}), d = get(DEL, []); ids.forEach(function (id) { var i = d.indexOf(id); if (i > -1) d.splice(i, 1); delete sent[id]; }); put(DEL, d); put(SENT, sent); }
    if (typeof rest === 'function') S.restoreSale = function (id) { var r = rest.apply(S, arguments); if (r) { noteRestored([id]); kick(); } return r; };
    if (typeof restShift === 'function') S.restoreShift = function (no) {
      var ids = []; try { ids = S.deleted().sales.filter(function (x) { return x.shift === no; }).map(function (x) { return x.id; }); } catch (e) {}
      var r = restShift.apply(S, arguments); if (r) { noteRestored(ids); kick(); } return r;
    };
    if (typeof delShift === 'function') S.deleteShift = function (no) {
      var ids = []; try { ids = S.salesOf(no).map(function (s) { return s.id; }); } catch (e) {}
      var r = delShift.apply(S, arguments); if (r) { noteDeleted(ids); kick(); } return r;
    };
  }

  function kick() { if (!ready()) return; var n = Date.now(); if (n - lastKick < 1500) return; lastKick = n; run(false); }
  function loop() {
    if (timer) clearInterval(timer);
    timer = null;
    if (!ready()) return;
    timer = setInterval(kick, EVERY_MS);
    setTimeout(kick, 4000);
  }

  window.MBSheets = {
    HEADER: HEADER, rows: rows, hash: hash,
    config: cfg, ready: ready,
    configure: function (o) {
      var c = Object.assign(cfg(), o || {});
      c.url = String(c.url || '').trim(); c.token = String(c.token || '').trim();
      var ok = put(CFG, { url: c.url, token: c.token, on: !!c.on }); loop(); return ok;
    },
    status: function () {
      var c = cfg(), st = state();
      return { on: c.on, ready: ready(), busy: busy, waiting: ready() ? waiting(false).length : 0, deleting: deletions().length, last: st.last, err: st.err, total: st.total };
    },
    countPast: function () { return waiting(true).length; },
    test: async function () { try { var j = await post({ action: 'ping' }); setState({ err: '' }); return { ok: true, name: j.name || '', orders: j.orders || 0 }; } catch (e) { return { ok: false, error: nice(e) }; } },
    kick: kick,
    send: function () { return run(false); },
    sendAll: function () { return run(true); }
  };
  hook(); loop();
  window.addEventListener('online', kick);
})();
