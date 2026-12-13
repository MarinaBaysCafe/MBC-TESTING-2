/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved.
   Backup and restore of everything saved on this device (every marinabays_* key) in ONE json file.
   - save(): downloads the file and remembers when.   - check(text): looks at a file and says if it can be restored, before anything is changed.
   - restore(parsed): writes it; if a write fails halfway, the old data is put back.   - undoRestore(): puts back the data from before the last restore.
   Not part of a backup: the PIN (hashes in a file could be guessed offline), cloud sync memory (a stale copy confuses sync), and this file's own notes. */
(function () {
  var PREFIX = 'marinabays_', META = 'marinabays_backup_v1', UNDO = 'marinabays_restore_undo_v1';
  var SKIP = { 'marinabays_security_v1': 1, 'marinabays_sync_v1': 1, 'marinabays_sync_v2': 1, 'marinabays_cloud_on': 1, 'marinabays_gone_v1': 1,
               'marinabays_config_v1_backup': 1 };
  SKIP[META] = 1; SKIP[UNDO] = 1; SKIP['marinabays_cloud_writes'] = 1; SKIP['marinabays_cloud_reads'] = 1; SKIP['marinabays_cloud_pause'] = 1; SKIP['marinabays_testmode_v1'] = 1; SKIP['marinabays_stockdev_v1'] = 1; SKIP['marinabays_clock_v1'] = 1; SKIP['marinabays_printq_v1'] = 1;
  var PLAIN = { 'marinabays_lastpay_v1': 1, 'marinabays_posname_v1': 1, 'marinabays_lastuser_v1': 1, 'marinabays_cust_v1': 1, 'marinabays_ordertype_v1': 1 };   // saved as plain text, not json
  // backups made before this file existed (version 1) used short names
  var LEGACY = { menu: 'marinabays_menu_v1', inventory: 'marinabays_inventory_v1', recipes: 'marinabays_recipes_v1', counter: 'marinabays_money_v1', expenses: 'marinabays_expenses_v1',
                 sales: 'marinabays_sales_v1', shifts: 'marinabays_shifts_v1', config: 'marinabays_config_v1', invlog: 'marinabays_invlog_v2' };
  // what the important keys must look like. A file that breaks one of these is refused as a whole.
  var SHAPE = {
    'marinabays_sales_v1': function (v) { return isObj(v) && isArr(v.sales) && v.sales.every(function (s) { return isObj(s) && typeof s.id === 'string' && typeof s.net === 'number' && isArr(s.lines); }); },
    'marinabays_shifts_v1': function (v) { return isObj(v) && isArr(v.hist) && v.hist.every(function (h) { return isObj(h) && typeof h.no === 'number'; }) && (v.cur === null || v.cur === undefined || isObj(v.cur)); },
    'marinabays_menu_v1': function (v) { return isObj(v) && isArr(v.categories) && isArr(v.items); },
    'marinabays_inventory_v1': function (v) { return isObj(v) && isArr(v.items); },
    'marinabays_dailyinv_v1': function (v) { return isObj(v) && isObj(v.sheets) && isObj(v.days); },
    'marinabays_recipes_v1': function (v) { return isObj(v) && isArr(v.recipes); },
    'marinabays_expenses_v1': function (v) { return isObj(v) && isObj(v.days); },
    'marinabays_money_v1': isObj, 'marinabays_config_v1': isObj
  };
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function isArr(v) { return Array.isArray(v); }

  function keepKey(k) { return typeof k === 'string' && k.indexOf(PREFIX) === 0 && !SKIP[k]; }
  function ownKeys() { var out = [], i, k; for (i = 0; i < localStorage.length; i++) { k = localStorage.key(i); if (keepKey(k)) out.push(k); } return out.sort(); }
  function snapshot() { var m = {}; ownKeys().forEach(function (k) { m[k] = localStorage.getItem(k); }); return m; }
  function meta() { try { return JSON.parse(localStorage.getItem(META)) || {}; } catch (e) { return {}; } }

  /* ---------- save ---------- */
  function build() { return { app: 'marinabays', version: 2, savedAt: new Date().toISOString(), keys: snapshot() }; }
  function stamp() { var d = new Date(); return d.toISOString().slice(0, 10); }
  function save(name) {
    var text = JSON.stringify(build());
    window.MBData.download(name || ('marina-bays-backup-' + (window.MBData.todayPH ? window.MBData.todayPH() : stamp()) + '.json'), text);
    try { localStorage.setItem(META, JSON.stringify({ t: Date.now(), size: text.length })); } catch (e) {}
    return text.length;
  }
  /* ---------- locked backup (password) ----------
     The password makes a key with PBKDF2 (SHA-256, 250000 rounds, a new random salt each time). The file is then locked with AES-GCM 256,
     which also notices a wrong password or a damaged file. The password is never saved. If it is lost, the file cannot be opened by anyone. */
  var ENC = 'marinabays-enc', ENC_ITER = 250000;
  function canLock() { return !!(window.crypto && window.crypto.subtle && window.TextEncoder && window.TextDecoder); }
  function toB64(buf) { var a = new Uint8Array(buf), s = '', i; for (i = 0; i < a.length; i += 8192) s += String.fromCharCode.apply(null, a.subarray(i, i + 8192)); return btoa(s); }
  function fromB64(t) { var s = atob(t), a = new Uint8Array(s.length), i; for (i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
  async function lockKey(pw, salt, iter) {
    var base = await window.crypto.subtle.importKey('raw', new TextEncoder().encode(String(pw)), 'PBKDF2', false, ['deriveKey']);
    return window.crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  function isEncrypted(text) { try { var o = JSON.parse(text); return !!o && o.app === ENC; } catch (e) { return false; } }
  async function encrypt(text, pw) {
    if (!canLock()) throw new Error('A locked backup needs the https link of the app.');
    if (String(pw || '').length < 6) throw new Error('The password must be at least 6 characters.');
    var salt = window.crypto.getRandomValues(new Uint8Array(16)), iv = window.crypto.getRandomValues(new Uint8Array(12)), key = await lockKey(pw, salt, ENC_ITER);
    var ct = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode(text));
    return JSON.stringify({ app: ENC, v: 1, kdf: 'PBKDF2-SHA256', iter: ENC_ITER, salt: toB64(salt), iv: toB64(iv), data: toB64(ct) });
  }
  async function decrypt(text, pw) {
    var o; try { o = JSON.parse(text); } catch (e) { throw new Error('The file is not readable.'); }
    if (!o || o.app !== ENC || !o.salt || !o.iv || !o.data) throw new Error('That is not a locked Marina Bay\'s backup.');
    if (!canLock()) throw new Error('A locked backup needs the https link of the app.');
    var iter = +o.iter; if (!(iter >= 100000 && iter <= 2000000)) throw new Error('The file is damaged.');
    try {
      var key = await lockKey(pw, fromB64(o.salt), iter);
      var pt = await window.crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(o.iv) }, key, fromB64(o.data));
      return new TextDecoder().decode(pt);
    } catch (e) { throw new Error('Wrong password, or the file is damaged.'); }
  }
  async function saveLocked(pw, name) {
    var text = await encrypt(JSON.stringify(build()), pw);
    window.MBData.download(name || ('marina-bays-backup-' + (window.MBData.todayPH ? window.MBData.todayPH() : stamp()) + '-locked.json'), text);
    try { localStorage.setItem(META, JSON.stringify({ t: Date.now(), size: text.length, locked: true })); } catch (e) {}
    return text.length;
  }
  function lastAt() { var m = meta(); return m.t || 0; }
  // whole days since the last saved backup, or null if there never was one
  function daysSince() { var t = lastAt(); return t ? Math.floor((Date.now() - t) / 86400000) : null; }
  // is there anything worth backing up (so a new, empty phone is not nagged)
  function hasData() { try { var s = JSON.parse(localStorage.getItem('marinabays_sales_v1')); return !!(s && s.sales && s.sales.length); } catch (e) { return false; } }
  // null when fine, else a short sentence for the Home page
  function reminder(maxDays) {
    var d = daysSince(), lim = maxDays || 7;
    if (!hasData()) return null;
    if (d === null) return 'No backup has been saved yet.';
    return d >= lim ? 'The last backup was ' + d + ' days ago.' : null;
  }

  /* ---------- check a file (nothing is changed) ---------- */
  // returns { ok, error, map: {key: text}, legacy, savedAt, keys, sales }
  function check(text) {
    var b, map = {}, legacy = false, bad = null;
    try { b = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { return { ok: false, error: 'The file is not readable (it is not JSON).' }; }
    if (!isObj(b) || b.app !== 'marinabays') return { ok: false, error: 'That file is not a Marina Bay\'s backup.' };
    if (isObj(b.keys)) {
      Object.keys(b.keys).forEach(function (k) {
        if (bad || SKIP[k]) return;
        if (!keepKey(k)) { bad = 'The file has a key that does not belong to this app (' + String(k).slice(0, 40) + ').'; return; }
        if (typeof b.keys[k] !== 'string') { bad = 'The file is damaged (' + k + ' is not text).'; return; }
        map[k] = b.keys[k];
      });
    } else if (isObj(b.data)) {
      legacy = true;
      Object.keys(b.data).forEach(function (n) { if (LEGACY[n] && b.data[n] != null) map[LEGACY[n]] = JSON.stringify(b.data[n]); });
    } else return { ok: false, error: 'The file has no data in it.' };
    if (bad) return { ok: false, error: bad };
    var keys = Object.keys(map); if (!keys.length) return { ok: false, error: 'The file has no data in it.' };
    keys.forEach(function (k) {
      if (bad || PLAIN[k]) return;
      var v; try { v = JSON.parse(map[k]); } catch (e) { bad = 'The file is damaged (' + k.replace(PREFIX, '') + ' cannot be read).'; return; }
      if (SHAPE[k] && !SHAPE[k](v)) bad = 'The file is damaged (' + k.replace(PREFIX, '').replace(/_v\d+$/, '') + ' does not look right). Nothing was changed.';
    });
    if (bad) return { ok: false, error: bad };
    var sales = 0; try { sales = JSON.parse(map['marinabays_sales_v1']).sales.length; } catch (e) {}
    return { ok: true, map: map, legacy: legacy, savedAt: b.savedAt || '', keys: keys.length, sales: sales };
  }

  /* ---------- restore (all or nothing) ---------- */
  // write 'next' over what is stored. replaceAll: keys that are stored but not in 'next' are removed. On any failure the old values go back.
  function apply(next, replaceAll) {
    var before = snapshot(), touched = [];
    try {
      Object.keys(next).forEach(function (k) { localStorage.setItem(k, next[k]); touched.push(k); });
      if (replaceAll) Object.keys(before).forEach(function (k) { if (!(k in next)) { localStorage.removeItem(k); touched.push(k); } });
      return { ok: true };
    } catch (e) {
      try { touched.forEach(function (k) { if (k in before) localStorage.setItem(k, before[k]); else localStorage.removeItem(k); }); } catch (e2) {}
      return { ok: false, error: 'Not enough room on this device. Nothing was changed.' };
    }
  }
  function hasUndo() { try { return !!localStorage.getItem(UNDO); } catch (e) { return false; } }
  function undoInfo() { try { var u = JSON.parse(localStorage.getItem(UNDO)); return u ? { t: u.t, legacy: !!u.replaceAll } : null; } catch (e) { return null; } }
  /* c = result of check(). Keeps a copy of the current data first. If that copy does not fit in storage,
     the copy is downloaded as a file instead (and the restore goes on only when that worked). Returns { ok, error, undo: 'stored'|'file' } */
  /* ---------- restore merges orders and shifts (it never removes a newer one) ----------
     Orders and shift reports in the file are ADDED to what is on this device. When both have the same order, the newer copy wins by the
     same rule as the cloud and the POS: higher version v, then a Deleted mark, then a correction, then the later change time.
     Orders that are only on this device stay. Everything else in the backup (menu, settings, stock...) still replaces what is here, and the undo copy keeps the old data. */
  function pickRec(a, b) {
    var va = +a.v || 0, vb = +b.v || 0; if (va !== vb) return va > vb ? a : b;
    if (!!a.del !== !!b.del) return a.del ? a : b;
    if (!!a.cor !== !!b.cor) return a.cor ? a : b;
    return (+b.u || 0) > (+a.u || 0) ? b : a;
  }
  function parseObj(t) { try { var o = JSON.parse(t); return o && typeof o === 'object' ? o : null; } catch (e) { return null; } }
  function recMerge(cur, file, idOf, sortBy) {
    var by = {}, order = [], junk = [], seenJ = {}, res = { add: 0, keepHere: 0, takeFile: 0, same: 0 };
    function junkAdd(r) { var k; try { k = JSON.stringify(r); } catch (e) { k = String(r); } if (!seenJ[k]) { seenJ[k] = 1; junk.push(r); } }
    (cur || []).forEach(function (r) { var id = idOf(r); if (id == null) { junkAdd(r); return; } if (!(id in by)) order.push(id); by[id] = r; });
    (file || []).forEach(function (r) {
      var id = idOf(r); if (id == null) { junkAdd(r); return; }
      if (!(id in by)) { by[id] = r; order.push(id); res.add++; return; }
      var m = by[id]; if (JSON.stringify(m) === JSON.stringify(r)) { res.same++; return; }
      if (pickRec(m, r) === m) res.keepHere++; else { by[id] = r; res.takeFile++; }
    });
    var list = order.map(function (id) { return by[id]; }); list.sort(sortBy);
    return { list: list.concat(junk), res: res };
  }
  var SALES_K = 'marinabays_sales_v1', SHIFTS_K = 'marinabays_shifts_v1', STOCKMV_K = 'marinabays_stockmv_v1';
  function saleId(r) { return r && typeof r === 'object' && typeof r.id === 'string' && r.id ? r.id : null; }
  function shiftNo(r) { return r && typeof r === 'object' && r.no != null && isFinite(Number(r.no)) ? Number(r.no) : null; }
  function mergePlan(map) {
    var out = {}, k, plan = { orders: null, shifts: null, stock: null };
    for (k in map) out[k] = map[k];
    if (typeof map[SALES_K] === 'string') {
      var fs = parseObj(map[SALES_K]) || {}, cs = parseObj(localStorage.getItem(SALES_K)) || {};
      var m1 = recMerge(Array.isArray(cs.sales) ? cs.sales : [], Array.isArray(fs.sales) ? fs.sales : [], saleId, function (a, b) { return ((a && a.t) || 0) - ((b && b.t) || 0); });
      var o = {}; for (k in fs) o[k] = fs[k]; for (k in cs) o[k] = cs[k]; o.sales = m1.list; out[SALES_K] = JSON.stringify(o); plan.orders = m1.res;
    }
    if (typeof map[SHIFTS_K] === 'string') {
      var fh = parseObj(map[SHIFTS_K]) || {}, ch = parseObj(localStorage.getItem(SHIFTS_K)) || {};
      var m2 = recMerge(Array.isArray(ch.hist) ? ch.hist : [], Array.isArray(fh.hist) ? fh.hist : [], shiftNo, function (a, b) { return ((a && a.no) || 0) - ((b && b.no) || 0); });
      var top = 0; m2.list.forEach(function (h) { var n = shiftNo(h); if (n != null && n > top) top = n; });
      var cur = ch.cur || null; if (!cur && fh.cur && !m2.list.some(function (h) { return shiftNo(h) === Number(fh.cur.no); })) cur = fh.cur;
      out[SHIFTS_K] = JSON.stringify({ nextNo: Math.max(Number(ch.nextNo) || 1, Number(fh.nextNo) || 1, top + 1, cur ? Number(cur.no) + 1 : 1), cur: cur, hist: m2.list }); plan.shifts = m2.res;
    }
    if (typeof map[STOCKMV_K] === 'string') {      // the stock movement log is append only: a restore adds the events it has and never removes one
      var fm = parseObj(map[STOCKMV_K]) || {}, cm = parseObj(localStorage.getItem(STOCKMV_K)) || {}, days = {}, seen = {}, added = 0, same = 0;
      function take(src, fromFile) { var dd = src && typeof src.days === 'object' && src.days ? src.days : {}; Object.keys(dd).forEach(function (d) { (Array.isArray(dd[d]) ? dd[d] : []).forEach(function (e) { if (!e || typeof e !== 'object' || !e.id) return; if (seen[e.id]) { if (fromFile) same++; return; } seen[e.id] = 1; if (fromFile) added++; (days[d] = days[d] || []).push(e); }); }); }
      take(cm, false); take(fm, true);
      Object.keys(days).forEach(function (d) { days[d].sort(function (a, b) { return ((a.t || 0) - (b.t || 0)) || (a.id < b.id ? -1 : 1); }); });
      out[STOCKMV_K] = JSON.stringify({ days: days }); plan.stock = { add: added, same: same };
    }
    return { map: out, plan: plan };
  }
  // what a restore would do to the orders and shifts, without changing anything (the preview)
  function preview(c) { if (!c || !c.ok) return null; var m = mergePlan(c.map); return m.plan; }

  function restore(c) {
    if (!c || !c.ok) return { ok: false, error: (c && c.error) || 'Nothing to restore.' };
    var before = snapshot(), undo = 'stored', rec = { t: Date.now(), keys: before, replaceAll: !c.legacy };
    try { localStorage.setItem(UNDO, JSON.stringify(rec)); }
    catch (e) {
      try { window.MBData.download('marina-bays-before-restore-' + stamp() + '.json', JSON.stringify({ app: 'marinabays', version: 2, savedAt: new Date().toISOString(), keys: before })); undo = 'file'; }
      catch (e2) { return { ok: false, error: 'Could not keep a copy of the current data, so nothing was changed.' }; }
    }
    var merged = mergePlan(c.map);
    var r = apply(merged.map, !c.legacy);
    if (!r.ok) { try { localStorage.removeItem(UNDO); } catch (e) {} return r; }
    try { localStorage.removeItem('marinabays_gone_v1'); } catch (e) {}
    return { ok: true, undo: undo, plan: merged.plan };
  }
  // the safety copy is as big as the data, so it is not kept for ever
  function dropOldUndo(days) { var u = undoInfo(); if (u && Date.now() - u.t > (days || 7) * 86400000) { try { localStorage.removeItem(UNDO); } catch (e) {} return true; } return false; }
  function undoRestore() {
    var u; try { u = JSON.parse(localStorage.getItem(UNDO)); } catch (e) { u = null; }
    if (!u || !isObj(u.keys)) return { ok: false, error: 'There is nothing to undo.' };
    var r = apply(u.keys, true);
    if (r.ok) { try { localStorage.removeItem(UNDO); localStorage.removeItem('marinabays_gone_v1'); } catch (e) {} }
    return r;
  }
  /* ---------- save and check ----------
     Saves the file, then reads the SAME text back (and unlocks it if it is locked) and compares it with what is stored on this device:
     number of orders, money total (whole centavos) and number of closed shifts. Nothing on the device is changed. */
  function totals(salesText, shiftsText) {
    var s = null, h = null, n = 0, c = 0, bad = 0;
    try { s = JSON.parse(salesText); } catch (e) {} try { h = JSON.parse(shiftsText); } catch (e) {}
    ((s && Array.isArray(s.sales)) ? s.sales : []).forEach(function (x) { n++; c += Math.round((Number(x && x.net) || 0) * 100); });
    return { orders: n, centavos: c, shifts: (h && Array.isArray(h.hist)) ? h.hist.length : 0 };
  }
  function liveTotals() { return totals(localStorage.getItem('marinabays_sales_v1'), localStorage.getItem('marinabays_shifts_v1')); }
  async function verifyText(text, pw, live) {
    var plain = text;
    if (isEncrypted(text)) { try { plain = await decrypt(text, pw); } catch (e) { return { ok: false, error: 'The saved file could not be opened again: ' + e.message }; } }
    // Not the strict restore check: one broken order must never stop a backup from being saved. Broken records are counted and kept in the file.
    var o, map = {}, bad = '';
    try { o = JSON.parse(plain); } catch (e) { return { ok: false, error: 'The saved file could not be read back.' }; }
    if (!isObj(o) || o.app !== 'marinabays' || !isObj(o.keys)) return { ok: false, error: 'The saved file does not look like a backup.' };
    Object.keys(o.keys).forEach(function (k) { if (bad) return; if (typeof o.keys[k] !== 'string') { bad = k + ' is not text'; return; } map[k] = o.keys[k]; if (!PLAIN[k]) { try { JSON.parse(map[k]); } catch (e) { bad = k + ' cannot be read'; } } });
    if (bad) return { ok: false, error: 'The saved file is damaged (' + bad + ').' };
    var c = { map: map };
    var f = totals(c.map['marinabays_sales_v1'], c.map['marinabays_shifts_v1']), same = f.orders === live.orders && f.centavos === live.centavos && f.shifts === live.shifts;
    return { ok: same, file: f, live: live, size: text.length, error: same ? '' : 'The file does not match this device (orders ' + f.orders + ' vs ' + live.orders + ', shifts ' + f.shifts + ' vs ' + live.shifts + ', money ' + f.centavos + ' vs ' + live.centavos + ' centavos).' };
  }
  async function saveChecked(pw) {
    var live = liveTotals(), text;
    if (pw) { text = await encrypt(JSON.stringify(build()), pw); } else text = JSON.stringify(build());
    var v = await verifyText(text, pw, live);
    if (!v.ok) return v;                           // never hand out a file that failed its own check
    window.MBData.download('marina-bays-backup-' + (window.MBData.todayPH ? window.MBData.todayPH() : stamp()) + (pw ? '-locked' : '') + '.json', text);
    try { localStorage.setItem(META, JSON.stringify({ t: Date.now(), size: text.length, locked: !!pw })); } catch (e) {}
    return v;
  }
  window.MBBackup = { save: save, saveLocked: saveLocked, encrypt: encrypt, decrypt: decrypt, isEncrypted: isEncrypted, canLock: canLock, build: build, check: check, restore: restore, undoRestore: undoRestore, hasUndo: hasUndo, undoInfo: undoInfo, dropOldUndo: dropOldUndo,
    preview: preview, saveChecked: saveChecked, verifyText: verifyText, liveTotals: liveTotals, lastAt: lastAt, daysSince: daysSince, reminder: reminder, hasData: hasData, keys: ownKeys };
})();
