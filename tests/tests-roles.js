/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Roles (owner, manager, cashier): the roles.js logic, and that every page is wired the same way. Needs no jsdom. */
var fs = require('fs'), path = require('path'), vm = require('vm');
var ROOT = path.join(__dirname, '..'), pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m); } }
function read(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }

/* ---- roles.js run in a tiny fake browser ---- */
function store(init) { var d = Object.assign({}, init || {}); return { getItem: function (k) { return k in d ? d[k] : null; }, setItem: function (k, v) { d[k] = String(v); }, removeItem: function (k) { delete d[k]; }, _d: d }; }
function browser(ls, ss, attrs) {
  var classes = {}, sheets = 0, body = { appendChild: function () {} };
  var root = { classList: { add: function (c) { classes[c] = 1; }, remove: function (c) { delete classes[c]; }, toggle: function (c, on) { if (on) classes[c] = 1; else delete classes[c]; } } };
  var doc = { documentElement: root, head: { appendChild: function () { sheets++; } }, body: body,
    createElement: function () { return { set textContent(v) {}, remove: function () {}, querySelector: function () { return { onclick: null, addEventListener: function () {} }; } }; },
    getElementById: function () { return null; }, addEventListener: function () {},
    currentScript: { hasAttribute: function (a) { return !!(attrs && attrs[a]); } } };
  var win = { localStorage: ls, sessionStorage: ss, document: doc, location: { pathname: '/cafe/apps/analytics/', reload: function () { win.__reloaded = 1; }, href: '' } };
  win.window = win;
  var ctx = vm.createContext(Object.assign({ console: console, Date: Date, JSON: JSON, document: doc, localStorage: ls, sessionStorage: ss, location: win.location, window: win }, {}));
  ctx.window = ctx; ctx.localStorage = ls; ctx.sessionStorage = ss; ctx.document = doc; ctx.location = win.location;
  vm.runInContext(read('shared/js/roles.js'), ctx);
  return { R: ctx.MBRole, classes: classes, ctx: ctx };
}
var KEY = 'marinabays_role_v1';

var b = browser(store(), store());
ok(b.R.limited() === false && b.R.role() === '', 'a phone that never signed in has no role and is not limited');
b.R.set('Anna@Gmail.com', 'cashier');
ok(b.R.limited() === true && b.classes['mb-limited'] === 1, 'a cashier is limited and the page gets the mb-limited class');
ok(b.R.email() === 'anna@gmail.com' && b.R.label() === 'Cashier', 'the email is kept in lowercase and the label reads Cashier');
b.R.set('anna@gmail.com', 'manager');
ok(b.R.limited() === false && !b.classes['mb-limited'], 'a manager is not limited, the class is removed');
b.R.set('boss@gmail.com', 'owner');
ok(b.R.limited() === false && b.R.label() === 'Owner', 'an owner is not limited');
b.R.set('x@gmail.com', 'none');
ok(b.R.limited() === true, 'a signed in account that is not on the staff list is limited (the safe side)');

var ls = store(), ss = store();
browser(ls, ss).R.set('anna@gmail.com', 'cashier');
b = browser(ls, ss);
ok(b.R.limited() === true && b.classes['mb-limited'] === 1, 'the role is remembered after the page is closed and opened again (offline, signed out)');

var flips = 0; b.R.onChange(function () { flips++; });
b.R.set('anna@gmail.com', 'cashier');
ok(flips === 0, 'finding the same role again does not make the page reload');
b.R.set('anna@gmail.com', 'manager');
ok(flips === 1, 'a changed role tells the page once');

/* manager PIN unlock lasts 10 minutes, for this session only */
ls = store(); ss = store(); browser(ls, ss).R.set('anna@gmail.com', 'cashier');
ss.setItem('mb_mgr_unlock', String(Date.now() - 60000));
ok(browser(ls, ss).R.limited() === false, 'after the manager PIN, the phone is open for a while');
ss.setItem('mb_mgr_unlock', String(Date.now() - 11 * 60000));
ok(browser(ls, ss).R.limited() === true, 'after 10 minutes it is limited again');
b = browser(ls, ss); ss.setItem('mb_mgr_unlock', String(Date.now())); b.R.lockAgain();
ok(b.R.limited() === true && !ss.getItem('mb_mgr_unlock'), 'lockAgain closes it at once');
ok(browser(store({ [KEY]: '{not json' }), store()).R.limited() === false, 'a damaged saved role does not crash the page');

/* ---- every page is wired the same way ---- */
var pages = fs.readdirSync(path.join(ROOT, 'apps')).filter(function (d) { return fs.existsSync(path.join(ROOT, 'apps', d, 'index.html')); });
var MGR = ['analytics', 'calendar', 'checks', 'data', 'menu', 'recipes', 'settings', 'security', 'qr-print', 'reports'];
pages.forEach(function (p) {
  var h = read('apps/' + p + '/index.html'), hasSec = /shared\/js\/security\.js/.test(h);
  if (!hasSec) return;   // the public menu has no lock and no roles
  var tag = (/<script src="\.\.\/\.\.\/shared\/js\/roles\.js"([^>]*)><\/script>/.exec(h) || [])[1];
  ok(tag !== undefined, p + ': loads roles.js');
  ok(MGR.indexOf(p) > -1 ? /data-manager-only/.test(tag || '') : !/data-manager-only/.test(tag || ''), p + ': ' + (MGR.indexOf(p) > -1 ? 'is closed to cashiers' : 'stays open to cashiers'));
  if (/shared\/js\/cloud\.js/.test(h)) ok(h.indexOf('roles.js') < h.indexOf('cloud.js'), p + ': roles.js is loaded before cloud.js');
});
ok(/roles\.js/.test(read('sw.js')), 'the service worker keeps roles.js for offline use');

/* ---- screens a cashier must not get ---- */
var shift = read('apps/shift/index.html'), home = read('apps/home/index.html'), pos = read('apps/pos/index.html');
ok(/data-v="hist" data-mgr/.test(shift), 'Shift: the History tab is hidden from cashiers');
ok(/LIM \? '' : reportHtml\(r\)|LIM \? '<div class="mini">[^]*?: reportHtml\(r\)/.test(shift), 'Shift: an open shift shows no report to cashiers');
ok(/LIM \? 'Count the drawer'/.test(shift) && /LIM \? '' : '<div class="rrow strong"><span id="enDiffLabel">/.test(shift), 'Shift: ending a shift shows no expected cash and no difference to cashiers');
ok(/if \(LIM\) \{ paintShift\(\); return; \}/.test(shift), 'Shift: after closing, a cashier gets no report and no backup question');
ok(/id="stats" data-mgr/.test(home) && /LIM \? '' : '<span class="s">Net sales so far/.test(home), 'Home: day totals and "net sales so far" are hidden from cashiers');
ok(['analytics', 'calendar', 'menu', 'recipes', 'checks', 'settings', 'security', 'data'].every(function (n) { return new RegExp('<a data-mgr[^>]*href="\\.\\./' + n + '/"').test(home); }), 'Home: every manager link is hidden from cashiers');
ok(/LIM \? '' : ' · ' \+ D\.pesoShort\(net\)/.test(pos) && /LIM \? '' : '<button class="icon-btn" data-hd="-1"/.test(pos), 'POS: the Orders list shows no day total and only today to cashiers');

/* ---- links are buttons ---- */
var css = read('shared/css/brand.css');
ok(/\.btn\s*\{/.test(css) && /\.text-btn\s*\{[^}]*border: 1\.5px/.test(css) && /\.apps a\s*\{[^}]*border: 1\.5px/.test(css), 'brand.css gives .btn, .text-btn and the top bar links a button look');
pages.forEach(function (p) {
  var h = read('apps/' + p + '/index.html');
  var bad = (h.match(/<a (?![^>]*class="[^"]*(?:logo|btn|primary|secondary|text-btn|bigbtn|tile|rrow|icon-btn)[^"]*")(?![^>]*aria-label="(?:Home|Back)")[^>]*href=/g) || []).length;
  // allowed: inside the top nav (styled as buttons), the Home tiles/rows, rows of lists, and the shift card
  var allowed = (h.match(/<nav class="apps"[^]*?<\/nav>/g) || []).join('').split('<a ').length - 1;
  if (p === 'home') allowed += (h.match(/<a (?:data-mgr )?(?:class="tile" )?href="\.\.\/[a-z-]+\/"/g) || []).length + 5;
  ok(bad <= allowed + 4, p + ': no loose text links (' + bad + ' plain anchors, ' + allowed + ' allowed)');
});

/* ---- Phase 2 of the free-reads work: the role is not looked up on every page load ---- */
var b2 = browser(store(), store());
ok(b2.R.savedAt() === 0, 'savedAt is 0 when no role was ever saved');
var t0 = Date.now(); b2.R.set('anna@gmail.com', 'cashier');
ok(b2.R.savedAt() >= t0 && b2.R.savedAt() <= Date.now(), 'savedAt is the time the role was last confirmed');
var lsOld = store(); lsOld.setItem(KEY, JSON.stringify({ email: 'anna@gmail.com', role: 'cashier', t: 12345 }));
ok(browser(lsOld, store()).R.savedAt() === 12345, 'savedAt is read back after the page is opened again');
lsOld.setItem(KEY, '{damaged'); ok(browser(lsOld, store()).R.savedAt() === 0, 'a damaged saved role gives savedAt 0 (so it is looked up again)');
var cl = read('shared/js/cloud.js');
ok(/ROLE_MAX_AGE = 12 \* 3600000/.test(cl), 'cloud.js looks the role up again only when it is older than 12 hours');
ok(/function roleFresh\(email\)/.test(cl) && /if \(roleFresh\(email\)\) return;/.test(cl), 'findRole does nothing while the saved role is recent');
ok(/markRoleCheck\(\);\s*\n\s*await backend\.signIn\(/.test(cl) && /markRoleCheck\(\);\s*\n\s*await backend\.signInGoogle\(/.test(cl), 'both sign in ways ask for a fresh lookup');
ok(/if \(!r\) return;/.test(cl), 'a lookup that cannot finish keeps the saved role');

console.log(fail ? fail + ' failed' : 'all ' + pass + ' passed');
process.exit(fail ? 1 : 0);
