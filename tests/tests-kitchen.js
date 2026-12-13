/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Kitchen tickets (shared/js/kitchen.js), the kitchen copy and the new receipt number, run against the real shift-lib.js.
   Also checks the cloud list, the rules, the service worker and the kitchen page. Needs no jsdom. Run with:  node tests/tests-kitchen.js */
var fs = require('fs'), path = require('path');
var ROOT = path.join(__dirname, '..'), pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m); } }
function eq(a, b, m) { var x = JSON.stringify(a), y = JSON.stringify(b); ok(x === y, (m || 'value') + (x === y ? '' : ' (got ' + x + ', expected ' + y + ')')); }
function read(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }

/* ---------- a fake browser: localStorage, window, document ---------- */
var store = {};
global.localStorage = { getItem: function (k) { return k in store ? store[k] : null; }, setItem: function (k, v) { store[k] = String(v); }, removeItem: function (k) { delete store[k]; } };
global.sessionStorage = global.localStorage; global.window = global; global.navigator = {}; global.addEventListener = function () {};
global.document = { addEventListener: function () {}, getElementById: function () { return null; }, createElement: function () { return { style: {} }; }, body: {}, readyState: 'complete' };
function boot() {
  store = {}; delete global.MBCloud;
  store.marinabays_menu_v1 = JSON.stringify({ groups: ['Drinks', 'Food', 'Pastries'], categories: [{ id: 'cd', name: 'Coffee', group: 'Drinks', optionGroups: [] }, { id: 'cf', name: 'Meals', group: 'Food', optionGroups: [] }, { id: 'cp', name: 'Pastry', group: 'Pastries', optionGroups: [] }], items: [], addonGroups: [] });   // food = a section in the Food group
  ['menu-default.js', 'inventory-default.js', 'app-data.js', 'daily-inv.js', 'shift-lib.js', 'kitchen.js'].forEach(function (f) { (0, eval)(read('shared/js/' + f)); });
  return global.MBShift;
}
var S = boot(), K = global.MBKitchen;
S.start(500, 'Ana');                                   // shift 1 of this phone (the POS needs an open shift)

/* ---------- sales: the real makeSale and addSale ---------- */
var LATTE = { name: 'Latte', opt: '16 oz', price: 120, qty: 1, addons: [], cat: 'cd' };           // Drinks section
var MOCHA = { name: 'Mocha', opt: 'Regular', price: 100, qty: 1, addons: [], note: 'less sugar', sel: [{ g: 'Sugar', v: 'Less' }], cat: 'cf' };   // Food section
var CROISSANT = { name: 'Croissant', opt: '', price: 80, qty: 1, addons: [], cat: 'cf' };
var MUFFIN = { name: 'Muffin', opt: 'Regular', price: 70, qty: 1, addons: [], cat: 'cp' };      // Pastries section: not food
function sell(lines, extra) {
  var s = S.makeSale(lines, { disc: 0, discs: [], splits: [{ id: 'cash', name: 'Cash', cash: true, amt: 1000 }], type: (extra && extra.type) || 'dine', bp: (extra && extra.bp) || 0, tb: (extra && extra.tb) || 0, cust: (extra && extra.cust) || '' });
  if (extra && extra.fix) s.fix = extra.fix;
  return S.addSale(s) ? s : null;
}
function tickets() { return JSON.parse(store.marinabays_kitchen_v1 || '{"tickets":[]}').tickets; }
function ticketOf(oid) { return tickets().filter(function (t) { return (t.ids || []).indexOf(oid) > -1; })[0]; }

/* ---------- receipt number and the kitchen copy ---------- */
var A = sell([MOCHA, LATTE]);
ok(/^P1-000001$/.test(A.rno), 'a new receipt number has the form P1-000001 (POS code and a continuous 6 digit number): ' + A.rno);
eq(A.q, 1, 'the queue number of the first order is 1');
var B = sell([CROISSANT]);
ok(/^P1-000002$/.test(B.rno) && B.q === 2, 'the next order gets P1-000002 and queue 2: ' + B.rno);
ok(S.isSeriesNo(A.rno) && !S.isSeriesNo('#1-1') && S.isNewNo('#50-01-120726'), 'the series form is recognised, the old forms are not');

function fakePrinter() {
  var out = [];
  var p = { w: 32,
    text: function (s, o) { out.push((o && o.b ? '*' : '') + String(s)); }, center: function (s, o) { out.push((o && o.b ? '*' : '') + String(s)); },
    row: function (l, r) { out.push(l + ' ' + r); }, rule: function (c) { out.push(c || '-'); }, feed: function () {}, logo: function () {}, footer: function () { out.push('<footer>'); } };
  p.lines = out; return p;
}
var kp = fakePrinter(); S.kitchenReceipt(kp, A, 'KITCHEN COPY');
var kt = kp.lines.join('\n');
ok(/KITCHEN COPY/.test(kt) && /\*DINE IN/.test(kt), 'kitchen copy: the label, and DINE IN in bold');
var bp0 = fakePrinter(); S.saleReceipt(bp0, A, { label: 'BAR COPY' });
eq(kt.replace('KITCHEN COPY', 'X'), bp0.lines.join('\n').replace('BAR COPY', 'X'), 'kitchen copy: exactly the bar copy, only the label is different');
ok(/Latte/.test(kt) && /Mocha/.test(kt), 'kitchen copy: the whole order, drinks too');
eq(S.foodLines([LATTE, MOCHA, MUFFIN, CROISSANT]).map(function (l) { return l.name; }), ['Mocha', 'Croissant'], 'food = only sections in the Food group (a Pastries section is not food)');
var bp = fakePrinter(); S.saleReceipt(bp, A, { label: 'BAR COPY' });
ok(bp.lines[0] === 'BAR COPY' || /BAR COPY/.test(bp.lines.slice(0, 2).join(' ')), 'bar copy: carries the BAR COPY label');
var rp = fakePrinter(); S.saleReceipt(rp, A);
ok(!/BAR COPY/.test(rp.lines.join(' ')) && rp.lines.some(function (l) { return l === '*DINE IN'; }), 'the customer receipt has no bar label and DINE IN is bold');

/* ---------- tickets: food only, nothing for an order with no food ---------- */
var drinksOnly = sell([LATTE]);
eq(K.send(drinksOnly).ticket, null, 'an order with no food sends no ticket');
eq(ticketOf(drinksOnly.id), undefined, 'and nothing is saved for it');
var r1 = K.send(A);
ok(r1.ok && r1.ticket && r1.ticket.lines.length === 1 && r1.ticket.lines[0].name === 'Mocha', 'food only: the Latte (a drink) is not on the ticket');
eq(r1.ticket.lines[0].opts, ['Regular', 'Less'], 'the option choices are on the ticket');
eq([r1.ticket.type, r1.ticket.rno, r1.ticket.q, r1.ticket.rev, r1.ticket.void], ['dine', A.rno, 1, 0, 0], 'type, receipt number, queue, no revisions yet, not void');
var tk2 = K.send(sell([CROISSANT], { type: 'take', bp: 4 })).ticket;
eq([tk2.type, tk2.bp], ['take', 4], 'take out and the beeper number are on the ticket');

/* ---------- Correct order: the ticket is UPDATED, changes are highlighted, lines taken out are CANCELLED ---------- */
var diff = K.diffLines([K.norm(MOCHA)], [K.norm(MOCHA), K.norm(CROISSANT)]);
eq([diff.lines.map(function (l) { return l.hl; }), diff.gone.length], [[0, 1], 0], 'diff: the same line is not highlighted, the new one is');
diff = K.diffLines([K.norm(MOCHA)], [K.norm(Object.assign({}, MOCHA, { qty: 2 }))]);
eq([diff.lines[0].hl, diff.gone.length, diff.gone[0].qty], [1, 1, 1], 'diff: a changed quantity is highlighted and the old line is CANCELLED');

var corr = sell([MOCHA, CROISSANT], { fix: A.id });
K.send(corr);
var up = ticketOf(A.id);
ok(up && up.id === A.id && up.ids.indexOf(corr.id) > -1 && up.oid === corr.id, 'a correction updates the same ticket (the new order is now the one on it)');
eq([up.rev, up.lines.length, up.lines.filter(function (l) { return l.hl; }).map(function (l) { return l.name; })], [1, 2, ['Croissant']], 'UPDATED once, with the new Croissant highlighted');
eq(up.gone, [], 'nothing was cancelled in this correction');
var corr2 = sell([CROISSANT], { fix: corr.id });
K.send(corr2);
up = ticketOf(A.id);
eq([up.rev, up.gone.map(function (l) { return l.name; })], [2, ['Mocha']], 'a second correction that removes the Mocha shows it CANCELLED');
var corr3 = sell([LATTE], { fix: corr2.id });                                           // now no food at all
K.send(corr3);
up = ticketOf(A.id);
eq([up.lines.length, up.gone.map(function (l) { return l.name; })], [0, ['Croissant']], 'a correction with no food left keeps the ticket, with nothing to make');
var fresh = sell([CROISSANT], { fix: corr3.id });                                       // food again: back on the board
K.send(fresh); up = ticketOf(A.id);
eq([up.lines.length, up.done], [1, 0], 'food again after a correction: the ticket is back on the board');

/* ---------- Mark corrected and Delete: the ticket goes VOID (the real shift-lib calls the hook) ---------- */
var V = sell([MOCHA]); K.send(V);
ok(S.markCorrected(V.id, true) === true, 'mark corrected works on this order');
eq([ticketOf(V.id).void, ticketOf(V.id).voidWhy], [1, 'corrected'], 'Mark corrected: the ticket is VOID (corrected)');
var D1 = sell([CROISSANT]); K.send(D1);
ok(S.deleteSale(D1.id), 'delete works on this order');
eq([ticketOf(D1.id).void, ticketOf(D1.id).voidWhy], [1, 'deleted'], 'Delete: the ticket is VOID (deleted)');
var C1 = sell([MOCHA]); K.send(C1);
S.markCorrected(C1.id, true, true);                                                     // replaced by a correction: NOT void
eq(ticketOf(C1.id).void, 0, 'a correction that replaces the order does not show VOID (the ticket is updated instead)');
ok(!K.voidOrder('nope', 'deleted'), 'voiding an order that has no ticket changes nothing');

/* ---------- done, recall and the list ---------- */
var list = [];
for (var i = 0; i < 7; i++) { var s7 = sell([CROISSANT]); list.push(K.send(s7).ticket); }
list.forEach(function (t, i) { K.markDone(t.id); });
var all = tickets(); list.forEach(function (t, i) { all.forEach(function (x) { if (x.id === t.id) x.doneT = 1000 + i; }); });   // list[6] is the last one done
store.marinabays_kitchen_v1 = JSON.stringify({ tickets: all });
var rec = K.recent();
eq(rec.length, 5, 'Recall lists the last 5 done tickets');
eq(rec[0].id, list[6].id, 'newest first');
ok(!K.recall(list[0].id), 'a done ticket older than the last 5 cannot be recalled');
ok(K.recall(list[6].id) && !ticketOf(list[6].id).done, 'a recent done ticket comes back to the board');
ok(K.open().some(function (t) { return t.id === list[6].id; }), 'and it is open again');
var openN = K.open().length;
ok(K.markDone(list[6].id) && K.open().length === openN - 1, 'Done removes it from the board and the count goes down');
var many = [];
for (var j = 0; j < 40; j++) { var t40 = K.send(sell([CROISSANT])).ticket; K.markDone(t40.id); many.push(t40.id); }
var kept = tickets(), doneKept = kept.filter(function (t) { return t.done; }).length;
ok(doneKept <= 30, 'done tickets are kept at most 30 (' + doneKept + ' kept)');
ok(K.open().length >= 1, 'open tickets are never dropped');
var ord = K.open().map(function (t) { return t.t; });
ok(ord.every(function (v, idx) { return idx === 0 || ord[idx - 1] <= v; }), 'the board is sorted oldest first');

/* ---------- status for the POS line "Sent to kitchen" ---------- */
var T = sell([MOCHA]); var tk = K.send(T).ticket;
ok(K.status(T.id) === 'off', 'no cloud on this phone: off');
global.MBCloud = { configured: true, status: function () { return { user: null, state: 'signedout' }; }, ready: function () { return true; }, pending: function () { return { kitchen: 0 }; }, syncNow: function () { global.__synced = (global.__synced || 0) + 1; } };
ok(K.status(T.id) === 'signedout', 'signed out: nothing reaches the kitchen yet');
global.MBCloud.status = function () { return { user: 'a@x.com', state: 'synced' }; };
ok(K.status(sell([LATTE]).id) === 'none', 'an order with no food is "none"');
global.MBCloud.ready = function () { return false; };
ok(K.status(T.id) === 'sending', 'the cloud list is not read yet: sending');
global.MBCloud.ready = function () { return true; }; global.MBCloud.pending = function () { return { kitchen: 2 }; };
ok(K.status(T.id) === 'sending', 'changes not uploaded yet: sending');
global.MBCloud.pending = function () { return { kitchen: 0 }; };
ok(K.status(T.id) === 'sent', 'uploaded and confirmed: sent');
global.MBCloud.status = function () { return { user: 'a@x.com', state: 'offline' }; };
ok(K.status(T.id) === 'failed', 'no internet: failed (the POS shows Retry)');
K.retry(); ok(global.__synced === 1, 'Retry asks the cloud to sync now');

/* ---------- the list is one synced record per ticket (cloud.js) ---------- */
var cloud = read('shared/js/cloud.js');
ok(/kitchen: \{\s*key: 'marinabays_kitchen_v1', coll: 'sync_kitchen'/.test(cloud), 'cloud.js has the kitchen list (sync_kitchen, one record per ticket)');
ok(/ready: function \(n\)/.test(cloud), 'cloud.js has the ready check the POS line uses');

/* ---------- rules, service worker, data reset ---------- */
var rules = read('firestore.rules');
var namesBlock = /function names\(\) \{([^}]*)\}/.exec(rules)[1], cwBlock = /function cashierWrites\(\) \{([^}]*)\}/.exec(rules)[1];
ok(/sync_kitchen/.test(namesBlock), 'rules: sync_kitchen is one of the synced lists');
ok(/sync_kitchen/.test(cwBlock), 'rules: a cashier may write sync_kitchen (the POS and the kitchen screen)');
ok(!/sync_menu/.test(cwBlock) && !/sync_recipes/.test(cwBlock), 'rules: the menu and recipes are still manager only');
var sw = read('sw.js');
ok(/CACHE = 'mbc-v67'/.test(sw), 'the cache version is raised (mbc-v64)');
ok(/'\.\/shared\/js\/kitchen\.js'/.test(sw) && /'\.\/apps\/kitchen\/'/.test(sw), 'the service worker keeps kitchen.js and the kitchen page for offline use');
ok(/marinabays_kitchen_v1/.test(read('apps/data/index.html')), 'Data reset also clears the kitchen tickets');

/* ---------- the kitchen page: the rules it promises ---------- */
var page = read('apps/kitchen/index.html');
ok(/shared\/js\/kitchen\.js/.test(page) && /shared\/js\/roles\.js/.test(page) && !/data-manager-only/.test(page), 'the kitchen page loads kitchen.js and is open to staff (not managers only)');
ok(/Not signed in/.test(page) && /Not on the staff list/.test(page) && /Checking the staff list/.test(page), 'a clear message when signed out, not on the staff list, or the list is not checked yet');
ok(/wakeLock/.test(page) && /Screen stays on/.test(page), 'the screen is kept awake (Screen Wake Lock), with a note when the browser cannot');
ok(/VOID: /.test(page) && /UPDATED/.test(page) && /CANCELLED/.test(page) && /in queue/.test(page), 'VOID, UPDATED, CANCELLED and the "in queue" banner are on the page');
ok(/Recall/.test(page) && /data-done/.test(page), 'Done and Recall are on the page');
ok(/css\/app\.css.*css\/wide\.css.*css\/brand\.css.*css\/ui\.css/s.test(page), 'the page uses the same stylesheets in the same order');
ok(/<a class="logo" href="\.\.\/home\/"/.test(page) && /<nav class="apps"[^>]*><a href="\.\.\/home\/">Home<\/a><\/nav>/.test(page), 'the page has the standard header with Home');
ok(/manifest\.webmanifest/.test(page) && fs.existsSync(path.join(ROOT, 'apps/kitchen/manifest.webmanifest')), 'the page can be added to the home screen (manifest)');
ok(K.LATE_MS === 3600000, 'a ticket turns red after 60 minutes');

/* ---------- receipts: the shared file is one piece of code ---------- */
ok(/kitchenReceipt/.test(read('shared/js/shift-lib.js')) && /BAR COPY/.test(read('apps/pos/charge.js')), 'the POS prints the bar copy and the kitchen copy');

console.log(fail ? fail + ' failed, ' + pass + ' passed' : 'all ' + pass + ' passed');
process.exit(fail ? 1 : 0);
