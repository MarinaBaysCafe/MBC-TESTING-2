/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Two-phone sync simulation. Runs the real cloud.js against a fake in-memory Firestore. Run all tests with:  node tests/run.js */
var vm = require('vm'), fs = require('fs'), path = require('path');
var CLOUD = fs.readFileSync(path.join(__dirname, '..', 'shared', 'js', 'cloud.js'), 'utf8');
var INV = 'marinabays_inventory_v1', EXP = 'marinabays_expenses_v1';
var tick = function (ms) { return new Promise(function (r) { setTimeout(r, ms || 15); }); };

function makeDb() { return { colls: {}, clock: 1000, listeners: [], writes: 0 }; }
function coll(db, c) { return db.colls[c] || (db.colls[c] = {}); }
function put(db, c, d) {
  db.clock += 1; db.writes += 1;
  coll(db, c)[d.id] = { v: d.data.v, d: d.data.d, by: d.data.by, s: db.clock };
  db.listeners.filter(function (l) { return l.coll === c; }).forEach(function (l) { deliver(l, [{ id: d.id, v: d.data.v, d: d.data.d ? 1 : 0, s: db.clock }]); });
}
function deliver(l, docs) {
  if (!l.phone.online || l.phone.hold) { l.queue = l.queue.concat(docs); return; }
  setTimeout(function () { l.cb(docs, false); }, 0);
}
function makeBackend(db, phone) {
  return {
    init: function () { return Promise.resolve(); },
    onAuth: function (cb) { setTimeout(function () { cb({ email: phone.name + '@x.com', uid: phone.name }); }, 0); },
    signIn: function () { return Promise.resolve(); }, signInGoogle: function () { return Promise.resolve(); }, signOut: function () { return Promise.resolve(); },
    setMany: async function (c, docs) { if (phone.quota) { phone.calls = (phone.calls || 0) + 1; var qe = new Error('Quota exceeded.'); qe.code = 'resource-exhausted'; throw qe; } if (!phone.online) throw new Error('Failed to get document because the client is offline.'); docs.forEach(function (d) { put(db, c, d); }); },
    // who is this account (phone.roleAnswer: 'owner' | 'manager' | 'cashier' | 'none'). Offline it cannot tell, like the real one.
    getRole: async function () { phone.roleCalls = (phone.roleCalls || 0) + 1; if (!phone.online) return null; return phone.roleAnswer === undefined ? 'manager' : phone.roleAnswer; },
    publishMenu: async function (json, email) { if (!phone.online) throw new Error('Failed to get document because the client is offline.'); db.public = { json: json, by: email }; },
    setManyChecked: async function (c, docs, H) {
      if (phone.quota) { phone.calls = (phone.calls || 0) + 1; var qe = new Error('Quota exceeded.'); qe.code = 'resource-exhausted'; throw qe; }
      if (!phone.online) throw new Error('Failed to get document because the client is offline.');
      var res = { written: [], conflicts: [] };
      docs.forEach(function (d) {
        var x = coll(db, c)[d.id];
        if (x && !(H(String(x.v || '')) === d.expect.h && (x.d ? 1 : 0) === d.expect.d)) res.conflicts.push({ id: d.id, v: x.v, d: x.d ? 1 : 0, s: x.s });
        else { put(db, c, d); res.written.push(d.id); }
      });
      return res;
    },
    // a list read ONE time (no listener stays open). phone.readFail = an error code to throw, as a refused or failed read.
    read: async function (c, since) {
      (phone.readLog = phone.readLog || []).push(c);
      if (phone.readFail) { var re = new Error('read failed'); re.code = phone.readFail; throw re; }
      if (!phone.online) return { docs: [], fromCache: true };
      var ids = Object.keys(coll(db, c)).filter(function (id) { return coll(db, c)[id].s >= (since || 0); });
      return { docs: ids.map(function (id) { var x = coll(db, c)[id]; return { id: id, v: x.v, d: x.d ? 1 : 0, s: x.s }; }), fromCache: false };
    },
    listen: function (c, since, cb) {
      (phone.listenLog = phone.listenLog || []).push(c);
      var l = { coll: c, cb: cb, phone: phone, queue: [] }; db.listeners.push(l);
      var docs = Object.keys(coll(db, c)).filter(function (id) { return coll(db, c)[id].s >= (since || 0); }).map(function (id) { var x = coll(db, c)[id]; return { id: id, v: x.v, d: x.d ? 1 : 0, s: x.s }; });
      deliver(l, docs.length || !since ? docs : []);
      if (!docs.length) setTimeout(function () { if (phone.online && !phone.hold) cb([], false); }, 0);
      return function () { db.listeners = db.listeners.filter(function (x) { return x !== l; }); };
    }
  };
}
function makePhone(name, db, opts) {
  opts = opts || {};
  var phone = { name: name, online: true, hold: false, failKey: null, reloads: 0, handlers: {}, btn: { onclick: null }, els: [] };
  function Store() { this.m = {}; }
  Store.prototype.getItem = function (k) { return k in this.m ? this.m[k] : null; };
  Store.prototype.setItem = function (k, v) { if (phone.failKey === k) throw new Error('QuotaExceededError'); this.m[k] = String(v); };
  Store.prototype.removeItem = function (k) { delete this.m[k]; };
  var ls = new Store(); phone.ls = ls;
  Object.keys(opts.preload || {}).forEach(function (k) { ls.m[k] = JSON.stringify(opts.preload[k]); });
  Object.keys(opts.raw || {}).forEach(function (k) { ls.m[k] = opts.raw[k]; });   // the storage a phone had at the end of an earlier page load
  ls.m.marinabays_cloud_on = '1';
  var sb = { Storage: Store, localStorage: ls, sessionStorage: new Store(), console: console, JSON: JSON, Date: Date, Math: Math, Promise: Promise, Object: Object, Array: Array, String: String, Number: Number, Error: Error, RegExp: RegExp,
             setTimeout: setTimeout, clearTimeout: clearTimeout, setInterval: function (f) { (phone.timers = phone.timers || []).push(f); }, parseInt: parseInt, parseFloat: parseFloat, isNaN: isNaN };
  sb.window = sb;
  sb.addEventListener = function (t, f) { phone.handlers[t] = f; };
  sb.location = { reload: function () { phone.reloads++; } };
  sb.MB_FIREBASE_CONFIG = { projectId: 'test' };
  sb.MBCloudBackend = makeBackend(db, phone);
  if (opts.role) {                       // a small copy of roles.js: the saved role, when it was confirmed, and set()
    var age = opts.role.ageMs || 0; phone.roleRec = { email: opts.role.email, role: opts.role.role, t: Date.now() - age }; phone.roleSets = [];
    sb.MBRole = { role: function () { return phone.roleRec.role || ''; }, email: function () { return phone.roleRec.email || ''; }, savedAt: function () { return +phone.roleRec.t || 0; },
                  set: function (e, r) { phone.roleSets.push(r); phone.roleRec = { email: String(e).toLowerCase(), role: r, t: Date.now() }; } };
  }
  sb.document = {
    currentScript: { getAttribute: function (k) { return k === 'data-uses' ? (opts.uses || '') : k === 'data-listen' ? (opts.listen == null ? null : opts.listen) : null; } }, hidden: false, addEventListener: function () {},
    getElementById: function (id) { return phone.els.filter(function (e) { return e.id === id; })[0] || null; },
    createElement: function () { return { style: {}, id: '', querySelector: function () { return phone.btn; } }; },
    body: { appendChild: function (el) { phone.els.push(el); } }
  };
  vm.createContext(sb); vm.runInContext(CLOUD, sb);
  phone.cloud = sb.MBCloud;
  phone.get = function (k) { var v = ls.getItem(k); return v ? JSON.parse(v) : null; };
  phone.set = function (k, o) { ls.setItem(k, JSON.stringify(o)); };
  phone.goOffline = function () { phone.online = false; };
  phone.goOnline = function () { phone.online = true; phone.release(); };
  phone.release = function () { phone.hold = false; if (!phone.online) return; db.listeners.filter(function (l) { return l.phone === phone; }).forEach(function (l) { var last = {}; l.queue.forEach(function (d) { last[d.id] = d; }); var q = Object.keys(last).map(function (k) { return last[k]; }); l.queue = []; if (q.length) setTimeout(function () { l.cb(q, false); }, 0); }); };
  return phone;
}
async function settle(phones, rounds) {
  for (var i = 0; i < (rounds || 6); i++) { phones.forEach(function (p) { p.cloud.syncNow(); }); await tick(20); }
}
function pendingTotal(p) { var t = 0, o = p.cloud.pending(); Object.keys(o).forEach(function (k) { t += o[k]; }); return t; }
function days(p, day) { var o = p.get(EXP); return ((o && o.days && o.days[day]) || []).map(function (e) { return e.id; }).sort(); }
function qty(p, id) { var o = p.get(INV); var it = o && o.items.filter(function (i) { return i.id === id; })[0]; return it ? it.qty : undefined; }
function cloudDoc(db, c, id) { var x = coll(db, c)[id]; return x ? JSON.parse(x.v) : undefined; }
function eq(a, b) { var x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error('expected ' + y + ' but got ' + x); }

var D1 = '2026-11-17';
var inv0 = function (q) { return { items: [{ id: 'cup', name: 'Cups', qty: q, unit: 'pcs' }, { id: 'lid', name: 'Lids', qty: 50, unit: 'pcs' }], countedOn: '', layout: 1 }; };
var exp0 = function (list) { var d = {}; d[D1] = list; return { days: d, cats: ['Food'], lastCat: '', lastSrc: 'cash' }; };
var E = function (id, amt) { return { id: id, amt: amt, cat: 'Food', note: '', src: 'cash', t: 1 }; };

async function pair(q, list, optsB) {
  var db = makeDb();
  var A = makePhone('A', db, { preload: (function () { var o = {}; o[INV] = inv0(q); o[EXP] = exp0(list); return o; })() });
  await settle([A]);
  var B = makePhone('B', db, optsB || {});
  await settle([A, B]);
  return { db: db, A: A, B: B };
}
var tests = [];
function test(name, fn) { tests.push({ name: name, fn: fn }); }

test('new phone downloads what another phone uploaded', async function () {
  var x = await pair(100, [E('e1', 10)]);
  eq(qty(x.B, 'cup'), 100); eq(days(x.B, D1), ['e1']);
});
test('two phones add expenses on the same day while offline: both are kept', async function () {
  var x = await pair(100, [E('e1', 10)]);
  x.A.goOffline(); x.B.goOffline();
  var a = x.A.get(EXP); a.days[D1].push(E('eA', 20)); x.A.set(EXP, a);
  var b = x.B.get(EXP); b.days[D1].push(E('eB', 30)); x.B.set(EXP, b);
  x.A.goOnline(); await settle([x.A, x.B]); x.B.goOnline(); await settle([x.A, x.B]);
  eq(days(x.A, D1), ['e1', 'eA', 'eB']); eq(days(x.B, D1), ['e1', 'eA', 'eB']);
  eq(cloudDoc(x.db, 'sync_expenses', 'day:' + D1).map(function (e) { return e.id; }).sort(), ['e1', 'eA', 'eB']);
});
test('one phone deletes an expense, the other adds one: the delete stays and the new one is kept', async function () {
  var x = await pair(100, [E('e1', 10), E('e2', 20)]);
  x.A.goOffline(); x.B.goOffline();
  var a = x.A.get(EXP); a.days[D1] = a.days[D1].filter(function (e) { return e.id !== 'e1'; }); x.A.set(EXP, a);
  var b = x.B.get(EXP); b.days[D1].push(E('e3', 5)); x.B.set(EXP, b);
  x.A.goOnline(); await settle([x.A, x.B]); x.B.goOnline(); await settle([x.A, x.B]);
  eq(days(x.A, D1), ['e2', 'e3']); eq(days(x.B, D1), ['e2', 'e3']);
});
test('the order of the categories (Drinks, Food...) travels with the menu and a reorder on one phone reaches the other', async function () {
  var K = 'marinabays_menu_v1', cats = [{ id: 'a', name: 'Hot', group: 'Drinks' }, { id: 'b', name: 'Mains', group: 'Food' }];
  var x = await pair(100, []);
  x.A.set(K, { categories: cats, items: [], addonGroups: [], groups: ['Drinks', 'Food'] }); await settle([x.A, x.B]);
  eq(x.B.get(K).groups, ['Drinks', 'Food']);
  x.B.set(K, { categories: cats, items: [], addonGroups: [], groups: ['Food', 'Pastries', 'Drinks'] }); await settle([x.A, x.B]);
  eq(x.A.get(K).groups, ['Food', 'Pastries', 'Drinks']);
});
var CFGK = 'marinabays_config_v1';
test('a changed setting on one phone reaches the other, and the other phone does not upload its old copy over it', async function () {
  var x = await pair(100, []);
  x.A.set(CFGK, { a: 1 }); await settle([x.A, x.B]); eq(x.B.get(CFGK), { a: 1 });
  x.A.set(CFGK, { a: 2 }); await settle([x.A, x.B]);
  eq(x.B.get(CFGK), { a: 2 }); eq(x.A.get(CFGK), { a: 2 }); eq(cloudDoc(x.db, 'sync_config', 'cfg'), { a: 2 });
});
test('the second phone can change it back and the first one follows (no ping-pong)', async function () {
  var x = await pair(100, []);
  x.A.set(CFGK, { a: 1 }); await settle([x.A, x.B]);
  x.B.set(CFGK, { a: 3 }); await settle([x.A, x.B]);
  eq(x.A.get(CFGK), { a: 3 }); eq(x.B.get(CFGK), { a: 3 }); eq(cloudDoc(x.db, 'sync_config', 'cfg'), { a: 3 });
});
test('two phones change the same setting while offline: nothing is lost silently, both end up the same', async function () {
  var x = await pair(100, []);
  x.A.set(CFGK, { a: 1 }); await settle([x.A, x.B]);
  x.A.goOffline(); x.B.goOffline(); x.A.set(CFGK, { a: 'A' }); x.B.set(CFGK, { a: 'B' });
  x.A.goOnline(); await settle([x.A, x.B]); x.B.goOnline(); await settle([x.A, x.B]);
  eq(JSON.stringify(x.A.get(CFGK)), JSON.stringify(x.B.get(CFGK)));
});
var AVAIL = 'marinabays_avail_v1';
test('out of stock: marking an item on one phone reaches the other, and putting it back reaches the first', async function () {
  var x = await pair(100, [E('e1', 10)]);
  x.A.set(AVAIL, { i1: { o: 1, t: 100 } }); await settle([x.A, x.B]);
  eq(x.B.get(AVAIL), { i1: { o: 1, t: 100 } }); eq(cloudDoc(x.db, 'sync_avail', 'i:i1'), { o: 1, t: 100 });
  x.B.set(AVAIL, { i1: { o: 0, t: 200 }, i2: { o: 1, t: 150 } }); await settle([x.A, x.B]);
  eq(x.A.get(AVAIL), { i1: { o: 0, t: 200 }, i2: { o: 1, t: 150 } });
});
test('two phones sell stock at the same time: both sales count', async function () {
  var x = await pair(100, []);
  x.A.goOffline(); x.B.goOffline();
  var a = x.A.get(INV); a.items[0].qty = 95; x.A.set(INV, a);
  var b = x.B.get(INV); b.items[0].qty = 97; x.B.set(INV, b);
  x.A.goOnline(); await settle([x.A, x.B]); x.B.goOnline(); await settle([x.A, x.B]);
  eq(qty(x.A, 'cup'), 92); eq(qty(x.B, 'cup'), 92); eq(cloudDoc(x.db, 'sync_inventory', 'item:cup').qty, 92);
});
test('a restock on one phone and a sale on an offline phone: both count', async function () {
  var x = await pair(100, []);
  x.B.goOffline();
  var a = x.A.get(INV); a.items[0].qty = 200; x.A.set(INV, a); await settle([x.A]);
  var b = x.B.get(INV); b.items[0].qty = 99; x.B.set(INV, b);
  x.B.goOnline(); await settle([x.A, x.B]);
  eq(qty(x.A, 'cup'), 199); eq(qty(x.B, 'cup'), 199);
});
test('phone comes online and uploads BEFORE it hears about the other change: it merges instead of overwriting', async function () {
  var x = await pair(100, []);
  x.B.goOffline();
  var b = x.B.get(INV); b.items[0].qty = 97; x.B.set(INV, b);
  var a = x.A.get(INV); a.items[0].qty = 95; x.A.set(INV, a); await settle([x.A]);
  x.B.hold = true; x.B.online = true;
  await settle([x.A, x.B]);
  x.B.release(); await settle([x.A, x.B]);
  eq(qty(x.A, 'cup'), 92); eq(qty(x.B, 'cup'), 92); eq(cloudDoc(x.db, 'sync_inventory', 'item:cup').qty, 92);
});
test('quantity never goes below zero when both phones sold the last items', async function () {
  var x = await pair(3, []);
  x.A.goOffline(); x.B.goOffline();
  var a = x.A.get(INV); a.items[0].qty = 0; x.A.set(INV, a);
  var b = x.B.get(INV); b.items[0].qty = 0; x.B.set(INV, b);
  x.A.goOnline(); await settle([x.A, x.B]); x.B.goOnline(); await settle([x.A, x.B]);
  eq(qty(x.A, 'cup'), 0); eq(qty(x.B, 'cup'), 0);
});
test('a page that holds stock in memory waits for Refresh, and does not upload over the other phone meanwhile', async function () {
  var x = await pair(100, [], { uses: 'inventory' });
  x.B.handlers.pointerdown && x.B.handlers.pointerdown();       // the person already touched the page
  x.B.goOffline();
  var b = x.B.get(INV); b.items[0].qty = 97; x.B.set(INV, b);
  var a = x.A.get(INV); a.items[0].qty = 95; x.A.set(INV, a); await settle([x.A]);
  x.B.goOnline(); await settle([x.A, x.B]);
  eq(cloudDoc(x.db, 'sync_inventory', 'item:cup').qty, 95);      // not overwritten by 97
  eq(qty(x.B, 'cup'), 97);                                       // the page's own data is untouched until Refresh
  if (!x.B.btn.onclick) throw new Error('no Refresh bar shown');
  x.B.btn.onclick(); await settle([x.A, x.B]);
  eq(qty(x.B, 'cup'), 92); eq(cloudDoc(x.db, 'sync_inventory', 'item:cup').qty, 92); eq(x.B.reloads > 0, true);
});
test('a page watches only the lists it shows (fewer Firestore reads), but still uploads the others', async function () {
  var x = await pair(100, [E('e1', 10)]);
  var keep = {}; Object.keys(x.B.ls.m).forEach(function (k) { try { keep[k] = JSON.parse(x.B.ls.m[k]); } catch (e) {} });
  var C = makePhone('C', x.db, { preload: keep, uses: 'inventory' });
  await settle([x.A, C]);
  var n = x.db.listeners.filter(function (l) { return l.phone === C; }).length;
  eq(n, 1);                                                      // only the stock list, not all 12
  var e = C.get(EXP); e.days[D1].push(E('eC', 7)); C.set(EXP, e); await settle([x.A, C]);
  eq(days(x.A, D1), ['e1', 'eC']);                               // a list it does not watch still uploads
});
test('when Firestore says the daily quota is used up, the phone stops retrying and keeps the data', async function () {
  var x = await pair(100, [E('e1', 10)]);
  x.A.quota = true;
  var a = x.A.get(EXP); a.days[D1].push(E('eA', 20)); x.A.set(EXP, a);
  await settle([x.A], 4); await tick(3000);
  if (!(x.A.calls >= 1)) throw new Error('never tried');
  if (x.A.calls > 3) throw new Error('kept retrying: ' + x.A.calls + ' calls');
  eq(days(x.A, D1), ['e1', 'eA']);                               // nothing lost on the phone
});
test('storage full on a phone does not delete anything in the cloud, and it recovers later', async function () {
  var x = await pair(100, [E('e1', 10)]);
  var before = Object.keys(coll(x.db, 'sync_inventory')).length;
  var C = makePhone('C', x.db, {}); C.failKey = INV;
  await settle([x.A, x.B, C], 8);
  var docs = coll(x.db, 'sync_inventory'), deleted = Object.keys(docs).filter(function (k) { return docs[k].d; });
  eq(Object.keys(docs).length, before); eq(deleted, []);
  eq(C.cloud.status().state, 'error');
  C.failKey = null; C.cloud.resync(); await settle([x.A, x.B, C], 8);
  eq(qty(C, 'cup'), 100); eq(deleted.length, 0);
});
test('everything settles: no pending changes and a second round writes nothing', async function () {
  var x = await pair(100, [E('e1', 10)]);
  x.A.goOffline(); x.B.goOffline();
  var a = x.A.get(INV); a.items[0].qty = 90; x.A.set(INV, a);
  var b = x.B.get(INV); b.items[0].qty = 80; x.B.set(INV, b);
  var b2 = x.B.get(EXP); b2.days[D1].push(E('eB', 1)); x.B.set(EXP, b2);
  x.A.goOnline(); x.B.goOnline(); await settle([x.A, x.B], 8);
  eq(pendingTotal(x.A), 0); eq(pendingTotal(x.B), 0);
  var w = x.db.writes; await settle([x.A, x.B], 4); eq(x.db.writes, w);
  eq(qty(x.A, 'cup'), 70); eq(qty(x.B, 'cup'), 70);
});

test('publishing the public menu works when signed in and says why when not', async function () {
  var db = makeDb(), A = makePhone('A', db, {}); await settle([A]);
  await A.cloud.publishMenu('{"v":1,"cats":[]}'); eq(db.public, { json: '{"v":1,"cats":[]}', by: 'A@x.com' });
  A.goOffline(); var err = ''; try { await A.cloud.publishMenu('{}'); } catch (e) { err = e.message; } if (!/offline/.test(err)) throw new Error('no offline error: ' + err);
});
var SALES = 'marinabays_sales_v1';
function bigSales(n) { var a = []; for (var i = 0; i < n; i++) a.push({ id: 'sale-' + i, rno: '#1-' + (i + 1), t: 1000 + i, shift: 1, n: i + 1, lines: [{ name: 'Spanish Latte', opt: '16 oz Iced', price: 120, addons: [{ n: 'Extra shot', p: 30 }], note: 'less sugar', qty: 1, cup: '16oz dabba', lid: 'Flat lids' }], gross: 150, disc: 0, net: 150, pay: 'cash', ca: 150, pays: [], discs: [], tend: 200, change: 50, ref: 0 }); return { sales: a }; }
test('the sync memory is small: sales are kept as short fingerprints, not a second full copy', async function () {
  var db = makeDb(), pre = {}; pre[SALES] = bigSales(300);
  var A = makePhone('A', db, { preload: pre }); await settle([A]);
  var meta = JSON.parse(A.ls.getItem('marinabays_sync_v2')), recs = meta.ds.sales.rec, ids = Object.keys(recs);
  eq(ids.length, 300); eq(Object.keys(recs[ids[0]]).sort(), ['d', 'h']);
  var dataSize = A.ls.getItem(SALES).length, metaSize = A.ls.getItem('marinabays_sync_v2').length;
  if (metaSize > dataSize * 0.25) throw new Error('sync memory ' + metaSize + ' is more than a quarter of the data ' + dataSize);
  eq(pendingTotal(A), 0);
});
test('changing one sale uploads only that sale', async function () {
  var db = makeDb(), pre = {}; pre[SALES] = bigSales(50);
  var A = makePhone('A', db, { preload: pre }); await settle([A]);
  var w = db.writes, o = A.get(SALES); o.sales[7].cor = 1; A.set(SALES, o); await settle([A]);
  eq(db.writes - w, 1);
});
test('upgrade from the older sync memory: nothing is uploaded again and nothing is lost', async function () {
  var db = makeDb(), pre = {}; pre[SALES] = bigSales(40); pre[INV] = inv0(100); pre[EXP] = exp0([E('e1', 10)]);
  var A = makePhone('A', db, { preload: pre }); await settle([A]);
  var v1 = { v: 1, last: 0, ds: {} };
  Object.keys(db.colls).forEach(function (c) { var n = c.replace('sync_', ''), rec = {}; Object.keys(db.colls[c]).forEach(function (id) { rec[id] = { v: db.colls[c][id].v, d: db.colls[c][id].d ? 1 : 0 }; }); v1.ds[n] = { init: true, since: 0, rec: rec }; });
  var pre2 = {}; pre2[SALES] = A.get(SALES); pre2[INV] = A.get(INV); pre2[EXP] = A.get(EXP); pre2.marinabays_sync_v1 = v1;
  var w = db.writes, C = makePhone('C', db, { preload: pre2 }); await settle([C], 5);
  eq(db.writes, w); eq(pendingTotal(C), 0);
  if (!C.ls.getItem('marinabays_sync_v2')) throw new Error('no new sync memory written');
  if (!C.ls.getItem('marinabays_sync_v1')) throw new Error('older sync memory removed too early');
  var o = C.get(SALES); o.sales[3].cor = 1; C.set(SALES, o); await settle([C]);
  eq(db.writes - w, 1);
});

/* ---------- daily inventory sheets (one record per day and sheet, merged field by field) ---------- */
var DI = 'marinabays_dailyinv_v1', DAY = '2026-11-27';
function sheet0() { var r = {}; r['Dome lids'] = { o: '10', i: '', u: '', b: '' }; r['Fresh milk'] = { o: '4', i: '', u: '', b: '' }; var o = { v: 2, sheets: { bar: '# A\nDome lids\nFresh milk' }, days: {}, settings: { theme: 'auto' } }; o.days[DAY] = { bar: { staff: '', rows: r } }; return o; }
function rowOf(p, name) { return p.get(DI).days[DAY].bar.rows[name]; }
test('daily inventory: a closed shift on one phone and a count on another phone both stay', async function () {
  var db = makeDb(), pre = {}; pre[DI] = sheet0();
  var A = makePhone('A', db, { preload: pre }), B = makePhone('B', db, { preload: JSON.parse(JSON.stringify(pre)) }); await settle([A, B]);
  B.goOffline();
  var a = A.get(DI); a.days[DAY].bar.rows['Dome lids'].u = '7'; a.days[DAY].bar.rows['Dome lids'].a = '7'; A.set(DI, a);                  // the POS phone: shift closed
  var b = B.get(DI); b.days[DAY].bar.rows['Fresh milk'].u = '2'; b.days[DAY].bar.rows['Dome lids'].i = '20'; B.set(DI, b);              // the barista phone: counting
  await settle([A]); B.goOnline(); await settle([A, B], 8);
  [A, B].forEach(function (p) { eq([rowOf(p, 'Dome lids').u, rowOf(p, 'Dome lids').a, rowOf(p, 'Dome lids').i, rowOf(p, 'Fresh milk').u], ['7', '7', '20', '2']); });
  eq(pendingTotal(A) + pendingTotal(B), 0);
});
test('daily inventory: one small record per day and sheet, not one per item', async function () {
  var db = makeDb(), pre = {}; pre[DI] = sheet0();
  var A = makePhone('A', db, { preload: pre }); await settle([A]);
  var ids = Object.keys(coll(db, 'sync_dailyinv')).sort();
  eq(ids, ['d:' + DAY + '|bar', 'l:bar']);
});
test('daily inventory: item names with slashes or symbols are safe (they are not in the record id)', async function () {
  var db = makeDb(), pre = {}, o = sheet0(); o.days[DAY].bar.rows['A/B & C (1/2)'] = { o: '', i: '1', u: '', b: '' }; pre[DI] = o;
  var A = makePhone('A', db, { preload: pre }), B = makePhone('B', db, {}); await settle([A, B]);
  eq(rowOf(B, 'A/B & C (1/2)').i, '1');
  Object.keys(coll(db, 'sync_dailyinv')).forEach(function (id) { if (id.indexOf('/') > -1) throw new Error('slash in id ' + id); });
});
test('daily inventory: clearing every day (Start fresh) clears it on the other phone, lists stay', async function () {
  var db = makeDb(), pre = {}; pre[DI] = sheet0();
  var A = makePhone('A', db, { preload: pre }), B = makePhone('B', db, {}); await settle([A, B]);
  var a = A.get(DI); a.days = {}; A.set(DI, a); await settle([A, B], 8);
  eq(Object.keys(B.get(DI).days), []); eq(typeof B.get(DI).sheets.bar, 'string');
});

/* ---------- which lists a page listens to (Phase 1 of the free-reads work) ---------- */
function liveOf(db, p) { return db.listeners.filter(function (l) { return l.phone === p; }).map(function (l) { return l.coll; }).sort(); }
function listenedOf(p) { return (p.listenLog || []).slice().sort(); }
function readOf(p) { return (p.readLog || []).slice().sort(); }
function allReady(p) { return p.cloud.names.every(function (n) { return p.cloud.ready(n); }); }
function savedStorage(p) { var o = {}; Object.keys(p.ls.m).forEach(function (k) { o[k] = p.ls.m[k]; }); return o; }
async function seeded() {            // a cloud that already holds an inventory and one expense day, written by phone A
  var db = makeDb(), pre = {}; pre[INV] = inv0(100); pre[EXP] = exp0([E('e1', 10)]);
  var A = makePhone('A', db, { preload: pre }); await settle([A]);
  return { db: db, A: A };
}
test('data-listen="none": a new phone opens no listener, reads every list once, and gets the data', async function () {
  var x = await seeded(), N = makePhone('N', x.db, { listen: 'none' }); await settle([N]);
  eq(liveOf(x.db, N), []); eq(listenedOf(N), []); eq(readOf(N).length, 13);
  eq(qty(N, 'cup'), 100); eq(days(N, D1), ['e1']); eq(allReady(N), true);
});
test('data-listen="none": the next page load reads nothing and still uploads its own change', async function () {
  var x = await seeded(), N = makePhone('N', x.db, { listen: 'none' }); await settle([N]);
  var N2 = makePhone('N2', x.db, { listen: 'none', raw: savedStorage(N) }); await settle([N2]);
  eq(liveOf(x.db, N2), []); eq(listenedOf(N2), []); eq(readOf(N2), []);
  var o = N2.get(EXP); o.days[D1].push(E('e2', 5)); N2.set(EXP, o); await settle([N2], 8);
  eq(cloudDoc(x.db, 'sync_expenses', 'day:' + D1).map(function (e) { return e.id; }).sort(), ['e1', 'e2']);
  eq(readOf(N2), []);               // uploading is a write, it needs no read and no listener
});
test('a page watches only the lists it shows; the rest were read once and are not watched', async function () {
  var x = await seeded(), P = makePhone('P', x.db, { uses: 'expenses', listen: 'expenses' }); await settle([P]);
  eq(liveOf(x.db, P), ['sync_expenses']); eq(listenedOf(P), ['sync_expenses']);
  eq(readOf(P).length, 12); eq(allReady(P), true);
  var P2 = makePhone('P2', x.db, { uses: 'expenses', listen: 'expenses', raw: savedStorage(P) }); await settle([P2]);
  eq(listenedOf(P2), ['sync_expenses']); eq(readOf(P2), []);          // second page load: one listener, no full read again
});
test('a page with data-uses and no data-listen listens to its data-uses lists only', async function () {
  var x = await seeded(), P = makePhone('P', x.db, { uses: 'inventory,expenses' }); await settle([P]);
  eq(liveOf(x.db, P), ['sync_expenses', 'sync_inventory']); eq(readOf(P).length, 11);
});
test('a change in a list the page does not watch reaches it only when it reads', async function () {
  var x = await seeded(), N = makePhone('N', x.db, { listen: 'none' }); await settle([N]);
  var a = x.A.get(INV); a.items[0].qty = 77; x.A.set(INV, a); await settle([x.A, N]);
  eq(qty(N, 'cup'), 100);                                              // not watched, so not here yet
  var before = readOf(N).length, r = await N.cloud.pullNow();
  eq(r, { ok: 13, failed: 0 }); eq(readOf(N).length - before, 13); eq(qty(N, 'cup'), 77);
  eq(liveOf(x.db, N), []);                                             // and still no listener
});
test('Sync now: a change made on this phone while it waited is uploaded after the read', async function () {
  var x = await seeded(), N = makePhone('N', x.db, { listen: 'none' }); await settle([N]);
  var o = N.get(EXP); o.days[D1].push(E('eN', 7)); N.set(EXP, o);
  var r = await N.cloud.pullNow(); await tick(40);
  eq(r.failed, 0); eq(pendingTotal(N), 0);
  eq(cloudDoc(x.db, 'sync_expenses', 'day:' + D1).map(function (e) { return e.id; }).sort(), ['e1', 'eN']);
});
test('offline: nothing is marked as read, no data is lost, and it reads again when online', async function () {
  var db = makeDb(), pre = {}; pre[EXP] = exp0([E('e9', 3)]);
  var N = makePhone('N', db, { listen: 'none', preload: pre }); N.goOffline(); await tick(40);
  eq(N.cloud.ready('expenses'), false); eq(days(N, D1), ['e9']);       // not read, local data untouched
  N.goOnline(); await settle([N], 4);
  var r = await N.cloud.pullNow(); await tick(30);
  eq(r.failed, 0); eq(N.cloud.ready('expenses'), true);
  eq(cloudDoc(db, 'sync_expenses', 'day:' + D1).map(function (e) { return e.id; }), ['e9']);     // the phone's own record went up
  eq(days(N, D1), ['e9']);
});
test('a failed first read waits 10 minutes instead of repeating on every page load', async function () {
  var x = await seeded(), N = makePhone('N', x.db, { listen: 'none' }); N.readFail = 'permission-denied'; N.online = true;
  await settle([N], 2);
  var first = readOf(N).length; eq(first >= 1, true); eq(allReady(N), false);
  var N2 = makePhone('N2', x.db, { listen: 'none', raw: savedStorage(N) }); N2.readFail = 'permission-denied'; await settle([N2], 2);
  eq(readOf(N2), []);                                                  // waiting, no new read
  N2.readFail = null; var r = await N2.cloud.pullNow();                // the person pressing Sync now may retry
  eq(r.failed, 0); eq(allReady(N2), true);
});
test('the first read of a list a page does not show keeps this phone\'s own records and uploads them', async function () {
  var db = makeDb(), pre = {}; pre[INV] = inv0(40); pre[EXP] = exp0([E('mine', 9)]);
  var A = makePhone('A', db, { preload: pre, uses: 'expenses', listen: 'expenses' }); await settle([A], 8);
  eq(liveOf(db, A), ['sync_expenses']);
  eq(cloudDoc(db, 'sync_inventory', 'item:cup').qty, 40);               // the inventory was not watched, and still went up
  eq(cloudDoc(db, 'sync_expenses', 'day:' + D1).map(function (e) { return e.id; }), ['mine']);
});
test('a page watching only what it shows still gets that list live', async function () {
  var x = await seeded(), P = makePhone('P', x.db, { uses: 'expenses', listen: 'expenses' }); await settle([P]);
  var a = x.A.get(EXP); a.days[D1].push(E('eA', 4)); x.A.set(EXP, a); await settle([x.A, P], 8);
  eq(P.els.length > 0, true);                                          // a page that shows the list gets the "Updated on another phone" bar, as before
  P.btn.onclick(); eq(days(P, D1), ['e1', 'eA']);                      // Refresh puts the other phone's change in
});
test('status does not stay on Syncing when a page watches nothing', async function () {
  var x = await seeded(), N = makePhone('N', x.db, { listen: 'none' }); await settle([N]);
  var N2 = makePhone('N2', x.db, { listen: 'none', raw: savedStorage(N) }); await tick(60);
  eq(N2.cloud.status().state, 'synced');
});

/* ---------- the role lookup is not done on every page load (Phase 2 of the free-reads work) ---------- */
var HOUR = 3600000;
function roleOpts(over) { var r = { email: 'A@x.com'.toLowerCase(), role: 'cashier', ageMs: HOUR }; Object.keys(over || {}).forEach(function (k) { r[k] = over[k]; }); return { role: r, listen: 'none' }; }
test('role: a saved role that is 1 hour old is not looked up again (no reads)', async function () {
  var P = makePhone('A', makeDb(), roleOpts()); await tick(60);
  eq(P.roleCalls || 0, 0); eq(P.roleRec.role, 'cashier');
});
test('role: a phone with no saved role looks it up once and saves it', async function () {
  var P = makePhone('A', makeDb(), { role: { email: '', role: '' }, listen: 'none' }); P.roleAnswer = 'manager'; await tick(60);
  eq(P.roleCalls, 1); eq(P.roleRec.role, 'manager'); eq(P.roleRec.email, 'a@x.com');
});
test('role: a saved role older than 12 hours is looked up again', async function () {
  var P = makePhone('A', makeDb(), roleOpts({ ageMs: 13 * HOUR })); P.roleAnswer = 'manager'; await tick(60);
  eq(P.roleCalls, 1); eq(P.roleRec.role, 'manager'); eq(Date.now() - P.roleRec.t < 5000, true);
});
test('role: a saved role just under 12 hours old is kept without a lookup', async function () {
  var P = makePhone('A', makeDb(), roleOpts({ ageMs: 12 * HOUR - 60000 })); await tick(60);
  eq(P.roleCalls || 0, 0);
});
test('role: a different account signing in on the phone is looked up', async function () {
  var P = makePhone('A', makeDb(), roleOpts({ email: 'someone.else@x.com' })); P.roleAnswer = 'cashier'; await tick(60);
  eq(P.roleCalls, 1); eq(P.roleRec.email, 'a@x.com');
});
test('role: a real sign in is always looked up, even when the saved role is new, and the flag is cleared', async function () {
  var P = makePhone('A', makeDb(), roleOpts()); await tick(60); eq(P.roleCalls || 0, 0);
  await P.cloud.signIn('a@x.com', 'pw');
  eq(P.ls.getItem('marinabays_role_check'), '1');
  var Q = makePhone('A', makeDb(), { role: { email: 'a@x.com', role: 'cashier', ageMs: HOUR }, listen: 'none', raw: { marinabays_role_check: '1' } }); Q.roleAnswer = 'manager'; await tick(60);
  eq(Q.roleCalls, 1); eq(Q.roleRec.role, 'manager'); eq(Q.ls.getItem('marinabays_role_check'), '0');
  var R = makePhone('A', makeDb(), { role: { email: 'a@x.com', role: 'manager', ageMs: HOUR }, listen: 'none', raw: savedStorage(Q) }); await tick(60);
  eq(R.roleCalls || 0, 0);                                             // the next page load is quiet again
});
test('role: a Google sign in also asks for a fresh lookup', async function () {
  var P = makePhone('A', makeDb(), roleOpts()); await tick(60);
  await P.cloud.signInGoogle(); eq(P.ls.getItem('marinabays_role_check'), '1');
});
test('role: offline, the lookup cannot finish and the saved role is kept (and asked again when online)', async function () {
  var db = makeDb(), P = makePhone('A', db, roleOpts({ ageMs: 20 * HOUR })); P.online = false; await tick(60);
  eq(P.roleSets, []); eq(P.roleRec.role, 'cashier');                   // nothing replaced
  var Q = makePhone('A', db, { role: { email: 'a@x.com', role: 'cashier', ageMs: 20 * HOUR }, listen: 'none' }); Q.roleAnswer = 'manager'; await tick(60);
  eq(Q.roleRec.role, 'manager');                                       // online again: asked and saved
});
test('role: a removed staff member gets "none" at the next lookup and the screens close', async function () {
  var P = makePhone('A', makeDb(), roleOpts({ ageMs: 13 * HOUR, role: 'cashier' })); P.roleAnswer = 'none'; await tick(60);
  eq(P.roleRec.role, 'none');
});
test('role: a phone left open checks again from the timer only when the saved role is old, and not more than every 10 minutes', async function () {
  var P = makePhone('A', makeDb(), roleOpts()); await tick(60);
  var tick1 = P.timers[P.timers.length - 1]; tick1(); await tick(20);
  eq(P.roleCalls || 0, 0);                                             // role is recent: the timer reads nothing
  P.roleRec.t = Date.now() - 13 * HOUR; P.roleAnswer = 'cashier'; tick1(); await tick(20);
  eq(P.roleCalls, 1);                                                  // old: asked once
  P.roleRec.t = Date.now() - 13 * HOUR; tick1(); await tick(20);
  eq(P.roleCalls, 1);                                                  // asked again only after 10 minutes, so a failing lookup does not repeat every minute
});
test('role: a clock set back does not keep an old role alive', async function () {
  var P = makePhone('A', makeDb(), roleOpts({ ageMs: -2 * HOUR })); P.roleAnswer = 'manager'; await tick(60);
  eq(P.roleCalls, 1);
});

/* ---------- usage view and the safety net (Phase 4 of the free-reads work) ---------- */
function pacificToday() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date()); }
function readsRaw(n) { return { marinabays_cloud_reads: JSON.stringify({ d: pacificToday(), n: n }) }; }
async function warmPhone() {          // a cloud with data, and a phone that has read every list (so its sync memory is saved)
  var x = await seeded(), W = makePhone('W', x.db, {}); await settle([W]); return { db: x.db, W: W };
}
test('low data mode starts at 1500 reads, not 6000', async function () {
  var x = await warmPhone(), raw = savedStorage(x.W); raw.marinabays_cloud_reads = readsRaw(1400).marinabays_cloud_reads;
  var P = makePhone('P', x.db, { raw: raw, uses: 'sales,expenses,kitchen,avail', listen: 'sales,expenses,kitchen,avail' }); await tick(60);
  eq(P.cloud.usage().low, false); eq(liveOf(x.db, P), ['sync_avail', 'sync_expenses', 'sync_kitchen', 'sync_sales']);
  var raw2 = savedStorage(x.W); raw2.marinabays_cloud_reads = readsRaw(1501).marinabays_cloud_reads;
  var Q = makePhone('Q', x.db, { raw: raw2, uses: 'sales,expenses,kitchen,avail', listen: 'sales,expenses,kitchen,avail' }); await tick(60);
  eq(Q.cloud.usage().low, true); eq(Q.cloud.usage().soft, 1500);
});
test('low data mode: the kitchen tickets and the out of stock list stay live, the other lists are not watched', async function () {
  var x = await warmPhone(), raw = savedStorage(x.W); raw.marinabays_cloud_reads = readsRaw(2000).marinabays_cloud_reads;
  var K = makePhone('K', x.db, { raw: raw, listen: 'kitchen' }); await tick(60);
  eq(liveOf(x.db, K), ['sync_kitchen']);
  var Pm = makePhone('P', x.db, { raw: raw, uses: 'menu,sales,shifts,config,avail', listen: 'menu,sales,shifts,config,avail' }); await tick(60);
  eq(liveOf(x.db, Pm), ['sync_avail']);                                // the POS in low data mode: only out of stock stays live
  eq(readOf(Pm), []);                                                  // and it reads nothing else
});
test('low data mode: a change made on this phone still uploads', async function () {
  var x = await warmPhone(), raw = savedStorage(x.W); raw.marinabays_cloud_reads = readsRaw(2000).marinabays_cloud_reads;
  var P = makePhone('P', x.db, { raw: raw, listen: 'avail' }); await tick(60);
  var o = P.get(EXP); o.days[D1].push(E('low1', 3)); P.set(EXP, o); await settle([P], 8);
  eq(cloudDoc(x.db, 'sync_expenses', 'day:' + D1).map(function (e) { return e.id; }).sort(), ['e1', 'low1']);
});
test('usage: reads counted today, the lists this page watches, and when each list was fully downloaded', async function () {
  var x = await seeded(), P = makePhone('P', x.db, { uses: 'expenses', listen: 'expenses' }); var t0 = Date.now(); await settle([P]);
  var u = P.cloud.usage();
  eq(u.listening, ['expenses']); eq(u.reads > 0, true); eq(u.low, false);
  P.cloud.names.forEach(function (n) { eq([n, u.lists[n].init, u.lists[n].saved, u.lists[n].fullAt >= t0 - 5], [n, true, true, true]); });   // the one time reads also get a time
  eq(JSON.parse(P.ls.getItem('marinabays_cloud_reads')).n, u.reads);
  var N = makePhone('N', x.db, { listen: 'none' }); await settle([N]);
  eq(N.cloud.usage().listening, []);
});
test('usage: the reads count starts again from 0 on a new day', async function () {
  var x = await seeded(), raw = { marinabays_cloud_reads: JSON.stringify({ d: '2000-01-01', n: 9999 }) };
  var P = makePhone('P', x.db, { raw: raw, listen: 'none' }); await tick(40);
  eq(P.cloud.usage().low, false); eq(P.cloud.usage().reads < 100, true);
});
test('warning: a phone with data and no saved sync memory is reported', async function () {
  var x = await seeded(), P = makePhone('P', x.db, { preload: (function () { var o = {}; o[INV] = inv0(5); return o; })(), listen: 'none' });
  P.failKey = 'marinabays_sync_v2';                                    // the phone cannot save its sync memory (storage full)
  await settle([P], 3); await tick(40);
  var u = P.cloud.usage(); eq(u.hasData, true); eq(u.noMemory, true); eq(u.memoryLost, true);
});
test('warning: not shown on a healthy phone, and it goes away when the memory can be saved again', async function () {
  var x = await seeded(), P = makePhone('P', x.db, { listen: 'none' });
  P.failKey = 'marinabays_sync_v2'; await settle([P], 3); await tick(40);
  eq(P.cloud.usage().memoryLost, true);
  P.failKey = null; await P.cloud.pullNow(); await tick(40);
  eq(P.cloud.usage().memoryLost, false);
  var W = makePhone('W', x.db, { listen: 'none' }); await settle([W]);
  eq(W.cloud.usage().memoryLost, false); eq(W.cloud.usage().noMemory, false);
});
test('warning: a phone with no data at all is not warned', async function () {
  var P = makePhone('E', makeDb(), { listen: 'none' }); P.failKey = 'marinabays_sync_v2'; await settle([P], 3);
  eq(P.cloud.usage().hasData, false); eq(P.cloud.usage().memoryLost, false);
});

/* ---------- Phase 0: the writes counter and the 300 orders a day estimate ---------- */
test('usage: writes are counted, and the count matches the documents the cloud received', async function () {
  var db = makeDb(), pre = {}; pre[SALES] = bigSales(25);
  var A = makePhone('A', db, { preload: pre, uses: 'sales', listen: 'sales' }); await settle([A]);
  var u = A.cloud.usage();
  eq(u.writes, db.writes); eq(u.writes >= 25, true); eq(u.writeLimit, 20000); eq(u.readLimit, 50000);
  eq(JSON.parse(A.ls.getItem('marinabays_cloud_writes')).n, u.writes);
  var o = A.get(SALES); o.sales[3].cor = 1; A.set(SALES, o); await settle([A]);       // one changed order: one more write, no more
  eq(A.cloud.usage().writes, db.writes); eq(db.writes, u.writes + 1);
});
test('usage: writes start again from 0 on a new day', async function () {
  var db = makeDb(), pre = {}; pre[SALES] = bigSales(5);
  var A = makePhone('A', db, { preload: pre, uses: 'sales' }); await settle([A]);
  var raw = savedStorage(A); raw.marinabays_cloud_writes = JSON.stringify({ d: '2020-01-01', n: 999 });
  var B = makePhone('B', makeDb(), { raw: raw, uses: 'sales' }); await tick(40);
  eq(B.cloud.usage().writes, 0);
});
test('estimate: 300 orders a day on 3 phones stays far under the free limits', async function () {
  var db = makeDb(), names = ['A', 'B', 'C'], ph = names.map(function (n) { return makePhone(n, db, { uses: 'sales,shifts', listen: 'sales,shifts' }); });
  await settle(ph, 3);
  var r0 = ph.map(function (p) { return p.cloud.usage().reads; }), made = 0;
  for (var round = 0; round < 30; round++) {            // 30 rounds of 10 orders = 300 orders, spread over the three phones
    var p = ph[round % 3], o = p.get(SALES) || { sales: [] };
    for (var i = 0; i < 10; i++) { var id = names[round % 3] + '-' + (made++); o.sales.push({ id: id, rno: '#1-' + made, t: 1000 + made, shift: 1, n: made, lines: [{ name: 'Latte', opt: '16 oz', price: 120, qty: 1, addons: [] }], gross: 120, disc: 0, net: 120, pay: 'cash' }); }
    if (round % 5 === 4) o.sales[o.sales.length - 1].cor = 1;                       // a few corrections
    p.set(SALES, o); await settle(ph, 3);
  }
  var reads = ph.map(function (p, k) { return p.cloud.usage().reads - r0[k]; }), writes = ph.map(function (p) { return p.cloud.usage().writes; });
  var R = reads.reduce(function (a, b) { return a + b; }, 0), W = writes.reduce(function (a, b) { return a + b; }, 0);
  console.log('     estimate for 300 orders on 3 phones: reads ' + R + ' (' + reads.join('/') + '), writes ' + W + ' (' + writes.join('/') + '), cloud counted ' + db.writes + ' writes');
  eq(made, 300); eq(W, db.writes);
  eq(W <= 20000 * 0.4, true); eq(R <= 50000 * 0.4, true);
  eq(Object.keys(coll(db, 'sync_sales')).length, 300);
});

/* ---------- Phase 1: deleted marks and versions in the cloud ---------- */
function v1Sales(n) { return bigSales(n).sales.map(function (x) { x.v = 1; x.u = 1000; x.sv = 2; return x; }); }
async function salesPair(n) {
  var db = makeDb(), pre = {}; pre[SALES] = { sales: v1Sales(n) };
  var A = makePhone('A', db, { preload: pre }); await settle([A]);
  var B = makePhone('B', db, {}); await settle([A, B]); return { db: db, A: A, B: B };
}
function rec(p, id) { return (p.get(SALES).sales || []).filter(function (x) { return x.id === id; })[0]; }
function cloudSale(db, id) { return cloudDoc(db, 'sync_sales', 'sale:' + id); }
test('a delete is one write, reaches the other phone as a Deleted order, and nothing is removed from the cloud', async function () {
  var x = await salesPair(10), w = x.db.writes;
  var o = x.A.get(SALES); var r = o.sales[2]; r.del = { t: 5, by: 'Ana', why: 'Wrong order', mgr: 1 }; r.v = 2; r.u = 2000; x.A.set(SALES, o); await settle([x.A, x.B], 3);
  eq(x.db.writes - w, 1, 'one write for a delete');
  eq(!!rec(x.B, 'sale-2').del && rec(x.B, 'sale-2').del.why === 'Wrong order', true, 'the other phone has it marked Deleted');
  eq(Object.keys(coll(x.db, 'sync_sales')).length, 10); eq(Object.keys(coll(x.db, 'sync_sales')).every(function (k) { return !coll(x.db, 'sync_sales')[k].d; }), true, 'no record is a cloud delete');
  eq((x.B.get(SALES).sales || []).length, 10);
});
test('a delete on one phone beats a correction made at the same time on the other (same version)', async function () {
  var x = await salesPair(5);
  x.A.goOffline(); x.B.goOffline();
  var a = x.A.get(SALES); a.sales[1].del = { t: 5, by: 'Ana', why: 'x' }; a.sales[1].v = 2; a.sales[1].u = 3000; x.A.set(SALES, a);
  var b = x.B.get(SALES); b.sales[1].cor = 1; b.sales[1].corT = 4000; b.sales[1].v = 2; b.sales[1].u = 4000; x.B.set(SALES, b);
  x.A.goOnline(); await settle([x.A, x.B], 3); x.B.goOnline(); await settle([x.A, x.B], 3);
  eq(!!rec(x.A, 'sale-1').del && !!rec(x.B, 'sale-1').del, true, 'both end Deleted'); eq(!!cloudSale(x.db, 'sale-1').del, true);
  eq(JSON.stringify(rec(x.A, 'sale-1')), JSON.stringify(rec(x.B, 'sale-1')), 'both phones hold the same record');
});
test('an old copy never uploads over a newer one, even if the old copy has the later clock time', async function () {
  var x = await salesPair(5);
  x.A.goOffline(); x.B.goOffline();
  var a = x.A.get(SALES); a.sales[3].v = 3; a.sales[3].u = 1500; a.sales[3].note = 'newer'; x.A.set(SALES, a);
  var b = x.B.get(SALES); b.sales[3].v = 2; b.sales[3].u = 9999999999999; b.sales[3].note = 'older'; x.B.set(SALES, b);     // lower version, but a clock far in the future
  x.B.goOnline(); await settle([x.A, x.B], 3); x.A.goOnline(); await settle([x.A, x.B], 3);
  eq(cloudSale(x.db, 'sale-3').note, 'newer'); eq(rec(x.A, 'sale-3').note, 'newer'); eq(rec(x.B, 'sale-3').note, 'newer'); eq(rec(x.B, 'sale-3').v, 3);
});
test('a phone that never touched an order takes the newer version and does not upload its old copy', async function () {
  var x = await salesPair(5), w = x.db.writes;
  var a = x.A.get(SALES); a.sales[0].v = 2; a.sales[0].u = 2000; a.sales[0].cor = 1; x.A.set(SALES, a); await settle([x.A, x.B], 3);
  eq(rec(x.B, 'sale-0').v, 2); eq(x.db.writes - w, 1, 'only the one change was written');
});
test('a broken record in the list does not stop the good orders from syncing', async function () {
  var db = makeDb(), pre = {}; var list = v1Sales(4); list.splice(2, 0, null, { id: 'broken', net: 'x' }, 5); pre[SALES] = { sales: list };
  var A = makePhone('A', db, { preload: pre }); await settle([A], 3);
  eq(Object.keys(coll(db, 'sync_sales')).filter(function (k) { return k !== 'sale:broken'; }).length, 4, 'the four good orders are in the cloud');
});

/* ---------- Phase 2: stock movements in the cloud ---------- */
var MV = 'marinabays_stockmv_v1', DAYX = '2026-12-11';
function ev(id, dev, q, t) { return { id: id, t: t || 1000, k: 'in', item: 'bar|Milk', q: q, dev: dev }; }
function evs(p) { var o = p.get(MV) || { days: {} }; return (o.days[DAYX] || []).map(function (e) { return e.id; }).sort(); }
test('stock movements: each phone writes only its own record, and both phones end with every movement', async function () {
  var db = makeDb(), pre = {}; pre[MV] = { days: {} }; pre[MV].days[DAYX] = [ev('a1', 'devA', 1, 1000)];
  var A = makePhone('A', db, { preload: pre }); await settle([A]);
  var B = makePhone('B', db, {}); await settle([A, B]);
  eq(evs(B), ['a1']);
  var b = B.get(MV); b.days[DAYX].push(ev('b1', 'devB', 2, 2000)); B.set(MV, b);
  var a = A.get(MV); a.days[DAYX].push(ev('a2', 'devA', 3, 3000)); A.set(MV, a); await settle([A, B], 3);
  eq(evs(A), ['a1', 'a2', 'b1']); eq(evs(B), ['a1', 'a2', 'b1']);
  eq(Object.keys(coll(db, 'sync_stockmv')).sort(), ['mv:' + DAYX + '|devA', 'mv:' + DAYX + '|devB']);
});
test('stock movements: two phones adding at the same time (one offline) lose nothing', async function () {
  var db = makeDb(), pre = {}; pre[MV] = { days: {} }; pre[MV].days[DAYX] = [ev('a1', 'devA', 1)];
  var A = makePhone('A', db, { preload: pre }); await settle([A]); var B = makePhone('B', db, {}); await settle([A, B]);
  A.goOffline(); B.goOffline();
  var a = A.get(MV); a.days[DAYX].push(ev('a2', 'devA', 2, 2000), ev('a3', 'devA', 3, 3000)); A.set(MV, a);
  var b = B.get(MV); b.days[DAYX].push(ev('b1', 'devB', 4, 2500)); B.set(MV, b);
  B.goOnline(); await settle([A, B], 3); A.goOnline(); await settle([A, B], 3);
  eq(evs(A), ['a1', 'a2', 'a3', 'b1']); eq(evs(B), ['a1', 'a2', 'a3', 'b1']);
});
test('stock movements: a phone that shares an id with another (a copied backup) still loses nothing', async function () {
  var db = makeDb(), pre = {}; pre[MV] = { days: {} }; pre[MV].days[DAYX] = [ev('a1', 'same', 1)];
  var A = makePhone('A', db, { preload: pre }); await settle([A]); var B = makePhone('B', db, {}); await settle([A, B]);
  A.goOffline(); B.goOffline();
  var a = A.get(MV); a.days[DAYX].push(ev('a2', 'same', 2, 2000)); A.set(MV, a);
  var b = B.get(MV); b.days[DAYX].push(ev('b2', 'same', 3, 2500)); B.set(MV, b);
  A.goOnline(); await settle([A, B], 3); B.goOnline(); await settle([A, B], 3);
  eq(evs(A), ['a1', 'a2', 'b2']); eq(evs(B), ['a1', 'a2', 'b2']);
});
test('stock movements: ten movements in a row make one write, a broken event is skipped', async function () {
  var db = makeDb(), pre = {}; pre[MV] = { days: {} }; pre[MV].days[DAYX] = [ev('a0', 'devA', 1)];
  var A = makePhone('A', db, { preload: pre }); await settle([A]); var w = db.writes;
  var a = A.get(MV); for (var i = 1; i <= 10; i++) a.days[DAYX].push(ev('a' + i, 'devA', i, 1000 + i)); a.days[DAYX].push(null, { q: 1 }, 5); A.set(MV, a); await settle([A], 3);
  eq(db.writes - w, 1, 'one record changed, one write'); eq(cloudDoc(db, 'sync_stockmv', 'mv:' + DAYX + '|devA').length, 11);
});
test('estimate with stock: 300 orders and 20 stock movements a day on 3 phones, and a stock page opened on each', async function () {
  var db = makeDb(), names = ['A', 'B', 'C'], ph = names.map(function (n) { return makePhone(n, db, { uses: 'sales,shifts,stockmv', listen: 'sales,shifts,stockmv' }); });
  await settle(ph, 3); var r0 = ph.map(function (p) { return p.cloud.usage().reads; }), made = 0, mvn = 0;
  for (var round = 0; round < 30; round++) {
    var k = round % 3, p = ph[k], o = p.get(SALES) || { sales: [] };
    for (var i = 0; i < 10; i++) { made++; o.sales.push({ id: names[k] + '-' + made, rno: 'P' + (k + 1) + '-' + made, t: 1000 + made, shift: 1, n: made, lines: [{ name: 'Latte', price: 120, qty: 1, addons: [] }], gross: 120, disc: 0, net: 120, pay: 'cash', inv: { 'bar|Milk': 0.2 }, v: 1, u: 1, sv: 2 }); }
    p.set(SALES, o);
    if (round % 3 === 0 && mvn < 20) { var m = p.get(MV) || { days: {} }; (m.days[DAYX] = m.days[DAYX] || []).push(ev('m' + (++mvn), 'dev' + names[k], 1, 5000 + mvn), ev('m' + (++mvn), 'dev' + names[k], 2, 5000 + mvn)); p.set(MV, m); }
    await settle(ph, 3);
  }
  var reads = ph.map(function (p, k) { return p.cloud.usage().reads - r0[k]; }), W = ph.reduce(function (a, p) { return a + p.cloud.usage().writes; }, 0), R = reads.reduce(function (a, b) { return a + b; }, 0);
  console.log('     estimate with stock: reads ' + R + ', writes ' + W + ' (300 orders, ' + mvn + ' movements)');
  eq(W <= 300 + 30, true); eq(R <= 900 + 120, true); eq(W <= 20000 * 0.4 && R <= 50000 * 0.4, true);
  var inCloud = 0; Object.keys(coll(db, 'sync_stockmv')).forEach(function (k) { inCloud += cloudDoc(db, 'sync_stockmv', k).length; }); eq(inCloud, mvn, 'every movement reached the cloud');
});

/* ---------- Phase 3: is the phone clock right? (measured from the server times the cloud already sends, no extra reads) ---------- */
async function clockPhone(serverOffsetMs, opts) {
  var db = makeDb(); db.clock = Date.now() + serverOffsetMs; var pre = {}; pre[SALES] = bigSales(3);
  var A = makePhone('A', db, Object.assign({ preload: pre }, opts || {})); await settle([A], 3); return { db: db, A: A };
}
test('clock: a phone that matches the server is fine and the check costs no extra reads', async function () {
  var x = await clockPhone(-300); var k = x.A.cloud.clock(); eq([k.known, k.warn, k.minutes], [true, false, 0]);
});
test('clock: a phone 20 minutes AHEAD of the server warns (measured from its own write coming back)', async function () {
  var x = await clockPhone(-20 * 60000); var k = x.A.cloud.clock(); eq([k.known, k.warn, k.ahead], [true, true, true]); eq(k.minutes >= 19 && k.minutes <= 21, true, 'about 20 minutes: ' + k.minutes);
});
test('clock: a phone 15 minutes BEHIND the server warns (a record is dated in its future)', async function () {
  var x = await clockPhone(15 * 60000); var k = x.A.cloud.clock(); eq([k.known, k.warn, k.ahead], [true, true, false]); eq(k.minutes >= 14 && k.minutes <= 16, true, 'about 15 minutes: ' + k.minutes);
});
test('clock: an old record that arrives late is not mistaken for a wrong clock', async function () {
  var db = makeDb(); db.clock = Date.now() - 3 * 3600000; var pre = {}; pre[SALES] = bigSales(3);
  var A = makePhone('A', db, { preload: pre }); await settle([A]); db.clock = Date.now() - 100;      // A uploaded long ago in server time; now a second phone downloads it
  var B = makePhone('B', db, {}); await settle([A, B], 3); eq(B.cloud.clock().known, false, 'a phone that only downloaded old records learned nothing'); eq(B.cloud.clock().warn, false);
});
test('clock: the check never changes what is uploaded and never blocks anything', async function () {
  var x = await clockPhone(-20 * 60000); var w = x.db.writes, o = x.A.get(SALES); o.sales[0].note = 'x'; o.sales[0].v = 2; x.A.set(SALES, o); await settle([x.A], 3); eq(x.db.writes - w, 1); eq(x.A.cloud.clock().warn, true);
});

(async function () {
  var fail = 0;
  for (var i = 0; i < tests.length; i++) {
    try { await tests[i].fn(); console.log('PASS ' + tests[i].name); }
    catch (e) { fail++; console.log('FAIL ' + tests[i].name + '\n     ' + e.message); }
  }
  console.log(fail ? fail + ' failed' : 'all ' + tests.length + ' passed');
  process.exit(fail ? 1 : 0);
})();
