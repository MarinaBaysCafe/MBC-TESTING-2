/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved.
   Print queue for customer receipts (Phase 3). The order is ALWAYS saved before anything is printed, so a failed print can never lose an order.
   - A receipt that did not print goes in this queue (kept on this phone, one job per order, so it can never be queued twice).
   - It is tried again a few times by itself (after 15 seconds, 1 minute, 5 minutes). Bluetooth and USB printers sometimes need a tap to reconnect,
     so after 3 tries it waits for the "Print again" button. A job is removed only when a print really succeeds, so it can never print twice by itself.
   - A job that was "sending" when the page closed or crashed may or may not have printed: it is shown as "may have printed" and a retry
     is marked REPRINT, never as an original.
   - Counter drawer pulses are not repeated by a retry. Nothing here touches the cloud. */
(function () {
  var KEY = 'marinabays_printq_v1', MAXTRIES = 3, DELAYS = [15000, 60000, 300000], busy = {};
  function read() { try { var o = JSON.parse(localStorage.getItem(KEY)); if (o && Array.isArray(o.jobs)) return o; } catch (e) {} return { jobs: [] }; }
  function write(q) { try { localStorage.setItem(KEY, JSON.stringify(q)); return true; } catch (e) { return false; } }
  function jid(o, k) { return String(o) + '|' + k; }
  function fix(q) { var now = Date.now(); q.jobs.forEach(function (j) { if (j.state === 'sending' && !busy[j.id] && now - (j.last || 0) > 60000) j.state = 'unknown'; }); return q; }
  function list() { return fix(read()).jobs.slice(); }
  function count() { return list().length; }
  function ping() { try { window.dispatchEvent(new Event('mb-printq')); } catch (e) {} }
  function fail(orderId, kind, err) {
    var q = read(), id = jid(orderId, kind), j = q.jobs.filter(function (x) { return x.id === id; })[0];
    if (!j) { j = { id: id, order: orderId, kind: kind, tries: 0, t: Date.now() }; q.jobs.push(j); }
    j.tries++; j.state = 'failed'; j.err = String(err || 'Could not print').slice(0, 120); j.last = Date.now();
    j.next = j.tries >= MAXTRIES ? 0 : Date.now() + DELAYS[Math.min(j.tries - 1, DELAYS.length - 1)];
    write(q); ping(); return j;
  }
  function ok(orderId, kind) { var q = read(), id = jid(orderId, kind), n = q.jobs.length; q.jobs = q.jobs.filter(function (x) { return x.id !== id; }); if (q.jobs.length !== n) { write(q); ping(); } }
  function findSale(id) { try { return window.MBShift.allSales().filter(function (s) { return s.id === id; })[0] || null; } catch (e) { return null; } }
  function has(orderId, kind) { return read().jobs.some(function (x) { return x.id === jid(orderId, kind || 'sale'); }); }
  // print one queued receipt again. Returns { ok, error }.
  async function retry(id) {
    if (busy[id]) return { ok: false, error: 'Already printing this receipt.' };
    var q = fix(read()), j = q.jobs.filter(function (x) { return x.id === id; })[0]; if (!j) return { ok: false, error: 'That receipt is not in the queue.' };
    var sale = findSale(j.order); if (!sale) { ok(j.order, j.kind); return { ok: false, error: 'The order is not on this phone any more.' }; }
    var unknown = j.state === 'unknown'; busy[id] = true; j.state = 'sending'; j.last = Date.now(); write(q); ping();
    var m = '';
    try { m = await window.MBPrinter.print('pos', function (p) { if (unknown) p.center('*** REPRINT ***'); window.MBShift.saleReceipt(p, sale); }, { sale: true, cash: false }); }
    catch (e) { m = (e && e.message) || 'Could not print.'; }
    finally { delete busy[id]; }
    if (!m) { ok(j.order, j.kind); return { ok: true }; }
    fail(j.order, j.kind, m); return { ok: false, error: m };
  }
  async function retryAll() { var n = 0, l = list(); for (var i = 0; i < l.length; i++) { var r = await retry(l[i].id); if (r.ok) n++; } return n; }
  // one automatic try for every job that is due. Called every few seconds while a page is open.
  function tick() { var now = Date.now(); list().forEach(function (j) { if (j.state === 'failed' && j.next && j.next <= now && j.tries < MAXTRIES && !busy[j.id]) retry(j.id); }); }
  function when(t) { try { return window.MBShift.fmtDT(t); } catch (e) { return ''; } }
  // a small bar that shows how many receipts did not print, with a Print again button
  function mount(el) {
    if (!el) return; var timer = null;
    function paint() {
      var l = list(); if (!l.length) { el.hidden = true; el.innerHTML = ''; return; }
      var unk = l.filter(function (j) { return j.state === 'unknown'; }).length, snd = l.some(function (j) { return j.state === 'sending'; });
      el.hidden = false;
      el.innerHTML = '<span>' + l.length + (l.length === 1 ? ' receipt' : ' receipts') + ' did not print' + (snd ? ' (printing now)' : '') + (unk ? '. ' + unk + ' may have printed, check the paper' : '') + '. The ' + (l.length === 1 ? 'order is' : 'orders are') + ' saved.</span><button type="button" data-pq="all"' + (snd ? ' disabled' : '') + '>Print again</button>';
    }
    el.addEventListener('click', function (e) { var b = e.target.closest('[data-pq]'); if (!b) return; retryAll().then(function (n) { try { window.MBData.toast(n ? 'Printed ' + n : 'Still could not print. Check the printer.'); } catch (x) {} paint(); }); });
    window.addEventListener('mb-printq', paint); window.addEventListener('storage', function (e) { if (e.key === KEY) paint(); });
    timer = setInterval(function () { tick(); paint(); }, 5000); paint(); return function () { clearInterval(timer); };
  }
  window.MBPrintQ = { fail: fail, ok: ok, list: list, count: count, has: has, retry: retry, retryAll: retryAll, tick: tick, mount: mount, KEY: KEY, MAXTRIES: MAXTRIES, DELAYS: DELAYS };
})();
