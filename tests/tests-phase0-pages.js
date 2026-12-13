/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Phase 0 on the real pages (jsdom): the version on Home and Settings, "Problems found" on Home and Data, the POS opening with a broken order,
   the one-click checked backup, and the writes line on the Sync page. Seeds a fake browser only, never real data. Needs jsdom. */
var K = require('./jsdom-kit'), ok = K.ok, fs = require('fs'), path = require('path');
var cache = +/mbc-v(\d+)/.exec(fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8'))[1];
function good(i, net) { return { id: 'g' + i, rno: '#1-0' + i, t: Date.now() - i * 1000, shift: 1, n: i, lines: [{ name: 'Latte', opt: '16 oz', price: net, qty: 1, addons: [] }], gross: net, disc: 0, net: net, pay: 'cash', pays: [], discs: [] }; }
var BROKEN = { id: 'broken1', net: 'x' };
(async function () {
  await K.start();
  var seed = { marinabays_sales_v1: { sales: [good(1, 100), good(2, 50.5), BROKEN] }, marinabays_shifts_v1: { nextNo: 2, cur: null, hist: [{ no: 1, net: 150.5, openedAt: 1, closedAt: 2 }] } };
  var dom = await K.open('apps/home/', { seed: seed, wait: 1500 }), w = dom.window, d = w.document;
  ok(dom.errors.length === 0, 'home: opens with a broken order and no script errors (' + dom.errors.join('|') + ')');
  ok(/Version \d+\.\d+\.\d+ \(cache ' + cache + '\)/.test(d.getElementById('appVer').textContent) || d.getElementById('appVer').textContent.indexOf('cache ' + cache) > -1, 'home: shows the app version with cache ' + cache + ' (' + d.getElementById('appVer').textContent + ')');
  ok(!d.getElementById('probBar').hidden && /1 saved record is broken/.test(d.getElementById('probBar').textContent), 'home: a bar says one saved record is broken');
  ok(JSON.parse(w.localStorage.getItem('marinabays_sales_v1')).sales.length === 3, 'home: the broken order is still in storage');
  w.close();
  dom = await K.open('apps/home/', { seed: { marinabays_sales_v1: { sales: [good(1, 100)] } }, wait: 1200 }); w = dom.window; d = w.document;
  ok(d.getElementById('probBar').hidden, 'home: no bar when nothing is broken'); w.close();

  dom = await K.open('apps/settings/', { seed: {}, wait: 1500 }); w = dom.window; d = w.document;
  ok(dom.errors.length === 0 && d.getElementById('aboutVer').textContent.indexOf('cache ' + cache) > -1, 'settings: shows the app version'); w.close();

  dom = await K.open('apps/pos/', { seed: seed, wait: 1800 }); w = dom.window; d = w.document;
  ok(dom.errors.length === 0 && w.MBShift.sales().length === 2, 'POS: opens with one broken order, shows the 2 good orders, no crash (' + dom.errors.join('|') + ')');
  ok(w.MBProblems.count() === 1, 'POS: the broken order is listed in the problems'); w.close();

  dom = await K.open('apps/data/', { seed: seed, wait: 1800 }); w = dom.window; d = w.document;
  ok(dom.errors.length === 0, 'data: opens with no script errors (' + dom.errors.join('|') + ')');
  ok(/1 saved record is broken/.test(d.getElementById('probInfo').textContent) && /Order broken1/.test(d.getElementById('probList').textContent) && /no total/.test(d.getElementById('probList').textContent), 'data: Problems found names the record and the reason');
  ok(!d.getElementById('probDownload').hidden, 'data: the broken records can be downloaded');
  K.click(w, d.getElementById('probDownload'));
  var body = null; try { body = JSON.parse(await new Promise(function (r) { var f = new w.FileReader(); f.onload = function () { r(f.result); }; f.readAsText(w.__blob); })); } catch (e) {}
  ok(body && body.length === 1 && body[0].record.id === 'broken1', 'data: the downloaded file holds the broken record');
  // one-click checked backup
  var before = w.localStorage.getItem('marinabays_sales_v1');
  K.click(w, d.getElementById('backup')); await K.sleep(400);
  ok(/Backup saved and checked: 3 orders, 1 closed shift/.test(d.getElementById('backupMsg').textContent) && !d.getElementById('backupMsg').hidden, 'data: one click saves the backup and says it was checked (' + d.getElementById('backupMsg').textContent.slice(0, 90) + ')');
  ok(/^marina-bays-backup-/.test(w.__downloaded || ''), 'data: the file was downloaded');
  ok(w.localStorage.getItem('marinabays_sales_v1') === before, 'data: the orders on the device are unchanged');
  w.close();

  dom = await K.open('apps/sync/', { seed: {}, wait: 1500 }); w = dom.window; d = w.document;
  ok(dom.errors.length === 0 && /Writes counted today/.test(d.getElementById('usage').textContent) && /Reads counted today/.test(d.getElementById('usage').textContent), 'sync: shows reads and writes counted today');
  K.done();
})().catch(function (e) { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
