/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Which lists each page listens to in the cloud. Every listener costs Firestore reads (free plan: 50,000 a day), so a page may listen only to
   the lists it shows. This reads the page files as text (no browser needed) and checks the data-uses / data-listen on the cloud.js tag.
   If you change what a page shows, change this table on purpose. Run all tests with:  node tests/run.js */
var fs = require('fs'), path = require('path');
var ROOT = path.join(__dirname, '..');
var pass = 0, fail = 0;
function ok(c, m) { if (c) pass++; else { fail++; console.log('FAIL ' + m); } }
function read(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

// what each page listens to once its lists have been read (an empty list means it opens no listener at all)
var EXPECT = {
  analytics: ['counter', 'expenses', 'sales', 'shifts'],
  calendar: ['counter', 'expenses', 'sales', 'shifts'],
  checks: ['counter', 'expenses', 'sales', 'shifts'],
  data: [],
  expenses: ['counter', 'expenses'],
  home: ['counter', 'expenses', 'sales', 'shifts', 'stockmv'],
  inventory: ['dailyinv'],
  kitchen: ['kitchen'],
  menu: ['avail', 'menu'],
  'money-counter': ['counter', 'expenses'],
  pos: ['avail', 'config', 'menu', 'sales', 'shifts'],
  printers: [],
  receipts: ['sales', 'shifts'],
  recipes: ['menu', 'recipes'],
  settings: ['config'],
  stock: ['sales', 'stockmv'],
  reports: [],
  policies: [],
  shift: ['counter', 'expenses', 'sales', 'shifts'],
  sync: []
};
var NO_CLOUD = ['public-menu', 'qr-print', 'security'];     // these pages do not load cloud.js at all

function tagOf(html) { var m = /<script[^>]*shared\/js\/cloud\.js[^>]*>/.exec(html); return m ? m[0] : null; }
function attr(tag, name) { var m = new RegExp(name + '="([^"]*)"').exec(tag); return m ? m[1] : null; }
function listensTo(tag) {
  var listen = attr(tag, 'data-listen'), uses = attr(tag, 'data-uses');
  if (listen != null && listen.trim().toLowerCase() === 'none') return [];
  var raw = listen != null && listen !== '' ? listen : (uses || '');
  if (!raw) return null;                                     // no attribute: cloud.js would listen to every list
  return raw.split(',').map(function (s) { return s.trim(); }).filter(Boolean).sort();
}

var pages = fs.readdirSync(path.join(ROOT, 'apps')).filter(function (d) { return fs.existsSync(path.join(ROOT, 'apps', d, 'index.html')); });
pages.forEach(function (p) {
  var html = read('apps/' + p + '/index.html'), tag = tagOf(html);
  if (NO_CLOUD.indexOf(p) > -1) { ok(!tag, p + ' does not load cloud.js'); return; }
  ok(!!tag, p + ' loads cloud.js (or is listed in NO_CLOUD)');
  if (!tag) return;
  var got = listensTo(tag);
  ok(got !== null, p + ' says which lists it listens to (data-uses or data-listen), so it does not listen to all 12');
  ok(EXPECT[p] !== undefined, p + ' is in the table of this test');
  if (got !== null && EXPECT[p] !== undefined) ok(same(got, EXPECT[p]), p + ' listens to ' + JSON.stringify(EXPECT[p]) + ' (got ' + JSON.stringify(got) + ')');
});
Object.keys(EXPECT).forEach(function (p) { ok(pages.indexOf(p) > -1, 'the table lists ' + p + ' but there is no such page'); });

// Data, Sync and Printers listen to nothing and still upload their own changes
['data', 'sync', 'printers'].forEach(function (p) {
  var tag = tagOf(read('apps/' + p + '/index.html'));
  ok(/data-listen="none"/.test(tag), p + ' uses data-listen="none"');
});

// every list name used on a page really exists in cloud.js
var cloud = read('shared/js/cloud.js'), names = ['menu', 'inventory', 'recipes', 'counter', 'sales', 'shifts', 'config', 'invlog', 'dailyinv', 'avail', 'kitchen', 'expenses', 'stockmv'];
Object.keys(EXPECT).forEach(function (p) { EXPECT[p].forEach(function (n) { ok(names.indexOf(n) > -1, p + ' names a real list: ' + n); }); });

// cloud.js: the none switch, the one time read, and the Sync now read
ok(/=== 'none'/.test(cloud) && /listenOnly = \{\}/.test(cloud), 'cloud.js understands data-listen="none"');
ok(/read: async function \(coll, sinceMs\)/.test(cloud) && /F\.getDocs\(q\)/.test(cloud), 'the Firebase backend can read a list one time (getDocs)');
ok(/once\.push\(n\)/.test(cloud) && /readOnce\(n\)/.test(cloud), 'a never read list on a page that does not show it is read once, not watched');
ok(/pullNow: pullNow/.test(cloud), 'MBCloud.pullNow is there for the Sync page');
var sync = read('apps/sync/index.html');
ok(/C\.pullNow\(\)/.test(sync), 'the Sync now button reads each list once (pullNow)');
ok(/C\.start\(\)/.test(sync), 'the Sync page still starts the cloud connection');

// Phase 4: low data mode starts earlier, the Sync page shows what this phone costs, and warns when the sync memory is lost
ok(/var READ_SOFT = 1500;/.test(cloud) && !/READ_SOFT = 6000/.test(cloud), 'low data mode starts at 1500 reads a day');
ok(/lowData\(\) && !\(listenOnly && listenOnly\[n\] && \(n === 'kitchen' \|\| n === 'avail'\)\)/.test(cloud), 'in low data mode the kitchen tickets and the out of stock list stay live on the pages that show them');
ok(/usage: usage,/.test(cloud) && /d\.fullAt = Date\.now\(\)/.test(cloud), 'cloud.js reports usage and keeps the time of each full download');
ok(/C\.usage\(\)/.test(sync) && /id="memWarn"/.test(sync) && /marinabays_sync_v2/.test(sync), 'the Sync page shows usage and the sync memory warning');
ok(/Reads counted today/.test(sync) && /Lists this page is watching/.test(sync) && /Last full download/.test(sync) && /Low data mode/.test(sync), 'the Sync page shows reads today, low data mode, the lists this page watches and the last full download');
names.forEach(function (n) { ok(new RegExp('\\b' + n + ': \'').test(sync.slice(sync.indexOf('var LABEL'), sync.indexOf('var LABEL') + 600)), 'the Sync page has a name for the ' + n + ' list'); });

console.log(fail ? fail + ' failed' : 'all ' + pass + ' passed');
process.exit(fail ? 1 : 0);
