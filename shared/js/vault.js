/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* The vault: a second copy of every order (and the shift list) kept in IndexedDB, next to the normal copy in localStorage.
   localStorage is small (about 5 MB) and can be cleared by the browser. IndexedDB is much bigger and is not cleared with it.
   The vault only ever ADDS or marks an order as deleted. It never changes the live data by itself: a person presses
   "Restore" on the Data page. Everything here is best effort, so if IndexedDB is missing the app works as before. */
(function () {
  'use strict';
  var DB_NAME = 'mbc_vault', DB_VER = 1, db = null, opening = null, seen = {}, pinned = {}, timer = null, pending = null;
  var state = { ok: null, error: '', lastSync: 0 };

  function idb() { try { return window.indexedDB || null; } catch (e) { return null; } }
  function open() {
    if (db) return Promise.resolve(db);
    if (opening) return opening;
    var f = idb();
    if (!f) { state.ok = false; state.error = 'no IndexedDB'; return Promise.reject(new Error('no IndexedDB')); }
    opening = new Promise(function (res, rej) {
      var rq;
      try { rq = f.open(DB_NAME, DB_VER); } catch (e) { state.ok = false; state.error = String(e && e.message || e); opening = null; return rej(e); }
      rq.onupgradeneeded = function () {
        var d = rq.result;
        if (!d.objectStoreNames.contains('sales')) d.createObjectStore('sales', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'k' });
      };
      rq.onsuccess = function () { db = rq.result; db.onversionchange = function () { try { db.close(); } catch (e) {} db = null; opening = null; }; state.ok = true; res(db); };
      rq.onerror = function () { state.ok = false; state.error = String(rq.error && rq.error.message || 'open failed'); opening = null; rej(rq.error); };
      rq.onblocked = function () { state.error = 'blocked'; };
    });
    return opening;
  }
  function done(tx) { return new Promise(function (res, rej) { tx.oncomplete = function () { res(); }; tx.onerror = tx.onabort = function () { rej(tx.error || new Error('transaction failed')); }; }); }
  function getAll(store) { return open().then(function (d) { return new Promise(function (res, rej) { var rq = d.transaction(store, 'readonly').objectStore(store).getAll(); rq.onsuccess = function () { res(rq.result || []); }; rq.onerror = function () { rej(rq.error); }; }); }); }

  // a short text that changes whenever an order changes (correction, return, stock). Cheap: no JSON of the whole order.
  function fp(s) { return [s.id, s.net, s.disc, s.cor ? 1 : 0, s.corT || 0, s.ret ? 1 : 0, s.inv ? 1 : 0, s.del ? 1 : 0, s.v || 0, s.lines ? s.lines.length : 0, s.t].join('|'); }

  function flush() {
    timer = null; var job = pending; pending = null; if (!job) return Promise.resolve();
    var list = job.sales || [], now = Date.now(), live = {}, puts = [], dels = [];
    list.forEach(function (s) { if (!s || typeof s.id !== 'string') return; live[s.id] = 1; var f = fp(s); if (seen[s.id] !== f) { seen[s.id] = f; if (job.liveFailed) pinned[s.id] = 1; puts.push({ id: s.id, t: s.t || 0, shift: s.shift == null ? null : s.shift, fp: f, del: 0, at: now, json: JSON.stringify(s) }); } });
    Object.keys(seen).forEach(function (id) { if (!live[id] && !pinned[id]) { dels.push(id); delete seen[id]; } });
    return open().then(function (d) {
      var tx = d.transaction(['sales', 'meta'], 'readwrite'), st = tx.objectStore('sales'), mt = tx.objectStore('meta');
      puts.forEach(function (r) { st.put(r); });
      dels.forEach(function (id) { var g = st.get(id); g.onsuccess = function () { var r = g.result; if (r && !r.del) { r.del = 1; r.at = now; st.put(r); } }; });
      mt.put({ k: 'lastSync', v: now });
      if (job.liveFailed) mt.put({ k: 'liveFail', v: now });
      return done(tx);
    }).then(function () { state.lastSync = now; state.error = ''; }, function (e) { state.error = String(e && e.message || e); puts.forEach(function (r) { delete seen[r.id]; }); });   // forget, so the next save tries again
  }

  /* Called after every save of the orders. liveFailed = true when the normal copy could not be written. */
  function sync(sales, liveFailed) {
    if (!idb()) return;
    pending = { sales: sales, liveFailed: !!(liveFailed || (pending && pending.liveFailed)) };
    if (!timer) timer = setTimeout(flush, 0);
  }
  function markGone(id) {
    if (!idb() || !id) return;
    open().then(function (d) { var tx = d.transaction('sales', 'readwrite'), st = tx.objectStore('sales'), g = st.get(id); g.onsuccess = function () { var r = g.result; if (r && !r.del) { r.del = 1; r.at = Date.now(); st.put(r); } }; delete seen[id]; return done(tx); }).catch(function () {});
  }
  function saveShifts(obj) {
    if (!idb()) return;
    open().then(function (d) { var tx = d.transaction('meta', 'readwrite'); tx.objectStore('meta').put({ k: 'shifts', v: JSON.stringify(obj), at: Date.now() }); return done(tx); }).catch(function () {});
  }

  /* What the vault holds against what is live. liveIds = ids of the orders now in localStorage. */
  function info(liveIds) {
    var live = {}; (liveIds || []).forEach(function (id) { live[id] = 1; });
    return getAll('sales').then(function (rows) {
      var kept = rows.filter(function (r) { return !r.del; }), missing = kept.filter(function (r) { return !live[r.id]; });
      return { ok: true, total: rows.length, kept: kept.length, deleted: rows.length - kept.length, missing: missing.length, state: state };
    }).catch(function (e) { return { ok: false, total: 0, kept: 0, deleted: 0, missing: 0, error: String(e && e.message || e), state: state }; });
  }
  /* The orders the vault has that are not live and were not deleted. Returns parsed orders, oldest first. */
  function missing(liveIds) {
    var live = {}; (liveIds || []).forEach(function (id) { live[id] = 1; });
    return getAll('sales').then(function (rows) {
      var out = []; rows.forEach(function (r) { if (r.del || live[r.id]) return; try { out.push(JSON.parse(r.json)); } catch (e) {} });
      out.sort(function (a, b) { return ((a.t || 0) - (b.t || 0)) || ((a.n || 0) - (b.n || 0)); }); return out;      // same millisecond: the order number decides
    });
  }
  function exportAll() { return getAll('sales').then(function (rows) { return { app: 'marinabays-vault', v: 1, at: Date.now(), sales: rows.filter(function (r) { return !r.del; }).map(function (r) { try { return JSON.parse(r.json); } catch (e) { return null; } }).filter(Boolean) }; }); }
  function liveFailedAt() { return open().then(function (d) { return new Promise(function (res) { var rq = d.transaction('meta', 'readonly').objectStore('meta').get('liveFail'); rq.onsuccess = function () { res(rq.result ? rq.result.v : 0); }; rq.onerror = function () { res(0); }; }); }).catch(function () { return 0; }); }
  function clearFailFlag() { return open().then(function (d) { var tx = d.transaction('meta', 'readwrite'); tx.objectStore('meta').delete('liveFail'); return done(tx); }).catch(function () {}); }
  /* Test and reset helper: forget everything the vault holds. Only the Data page "reset" may call this. */
  function wipe() { seen = {}; pinned = {}; return open().then(function (d) { var tx = d.transaction(['sales', 'meta'], 'readwrite'); tx.objectStore('sales').clear(); tx.objectStore('meta').clear(); return done(tx); }).catch(function () {}); }
  function ready() { return open().then(function () { return true; }, function () { return false; }); }
  function idle() { return new Promise(function (res) { var t = setInterval(function () { if (!timer && !pending) { clearInterval(t); setTimeout(res, 0); } }, 5); }); }

  window.MBVault = { sync: sync, markGone: markGone, saveShifts: saveShifts, info: info, missing: missing, exportAll: exportAll, liveFailedAt: liveFailedAt, clearFailFlag: clearFailFlag, wipe: wipe, ready: ready, idle: idle, state: state };
})();
