/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Locked backup on the Data page: save with a password, the file cannot be read, restore needs the password. Needs jsdom. */
var K = require('./jsdom-kit'), webcrypto = require('node:crypto').webcrypto, ok = K.ok;
var SALES = { sales: [{ id: 's1', net: 100, lines: [{ name: 'x', qty: 1 }], t: Date.now(), shift: 1 }] };
function pre(w) { w.scrollTo = function () {}; Object.defineProperty(w, 'crypto', { value: webcrypto, configurable: true }); w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder; }
function pick(w, d, content) { var inp = d.getElementById('file'), f = new w.File([content], 'b.json', { type: 'application/json' }); Object.defineProperty(inp, 'files', { value: [f], configurable: true }); inp.dispatchEvent(new w.Event('change')); }
async function blobText(w) { return w.__blob.text ? await w.__blob.text() : await new Promise(function (res) { var r = new w.FileReader(); r.onload = function () { res(r.result); }; r.readAsText(w.__blob); }); }
async function until(f, ms) { var t = Date.now(); while (Date.now() - t < (ms || 4000)) { if (f()) return true; await K.sleep(30); } return false; }

(async function () {
  await K.start();
  var dom = await K.open('apps/data/', { pre: pre, seed: { marinabays_sales_v1: SALES } }), w = dom.window, d = w.document;
  ok(!!d.getElementById('backupPw'), 'the Data page has a backup password box');

  d.getElementById('backupPw').value = 'abc'; K.click(w, d.getElementById('backup'));
  ok(await until(function () { return /at least 6/.test(d.getElementById('restoreMsg').textContent); }) && !w.__downloaded, 'a short password is refused and nothing is downloaded');

  d.getElementById('backupPw').value = 'cafe pass 1'; K.click(w, d.getElementById('backup'));
  ok(await until(function () { return w.__downloaded; }) && /^marina-bays-backup-\d{4}-\d\d-\d\d-locked\.json$/.test(w.__downloaded), 'with a password the file is named -locked (' + w.__downloaded + ')');
  var locked = await blobText(w);
  ok(JSON.parse(locked).app === 'marinabays-enc' && !/marinabays_sales_v1|"sales"/.test(locked), 'the downloaded file is locked: no sales or keys can be read in it');
  ok(d.getElementById('backupPw').value === '', 'the password box is cleared after saving');
  ok(/Last backup file saved[\s\S]*today/.test(d.getElementById('stats').textContent), 'a locked backup counts as the last backup');

  // plain backup still works with an empty box
  w.__downloaded = null; K.click(w, d.getElementById('backup'));
  ok(await until(function () { return w.__downloaded; }) && !/locked/.test(w.__downloaded), 'with no password the backup is a normal file');

  // restore: no password -> asked for it; wrong password -> refused; right password -> restore box
  w.localStorage.setItem('marinabays_sales_v1', JSON.stringify({ sales: [] }));
  pick(w, d, locked);
  ok(await until(function () { return /locked\. Type its password/.test(d.getElementById('restoreMsg').textContent); }), 'a locked file with no password typed asks for the password');
  d.getElementById('backupPw').value = 'wrong pass'; pick(w, d, locked);
  ok(await until(function () { return /Wrong password/.test(d.getElementById('restoreMsg').textContent); }) && JSON.parse(w.localStorage.getItem('marinabays_sales_v1')).sales.length === 0, 'a wrong password is refused and nothing changes');
  d.getElementById('backupPw').value = 'cafe pass 1'; pick(w, d, locked);
  function restoreBtn() { return [].slice.call(d.querySelectorAll('button')).filter(function (b) { return /^Restore$/.test(b.textContent.trim()); })[0]; }
  ok(await until(function () { return restoreBtn(); }), 'the right password opens the file and the confirm box shows a Restore button');
  ok(JSON.parse(w.localStorage.getItem('marinabays_sales_v1')).sales.length === 0, 'nothing is written before the person confirms');
  K.click(w, restoreBtn());
  ok(await until(function () { return JSON.parse(w.localStorage.getItem('marinabays_sales_v1')).sales.length === 1; }), 'restore wrote the sales back from the locked file');
  ok(dom.errors.length === 0, 'no page errors (' + dom.errors.join(' | ') + ')');
  K.done();
})().catch(function (e) { console.log('CRASH', e && e.stack || e); process.exit(1); });
