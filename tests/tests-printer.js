/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Paper sizes and alignment of the receipt printer, and the speed of the order list with a lot of sales. Needs jsdom. */
var K = require('./jsdom-kit'), ok = K.ok;
(async function () {
  await K.start();
  var dom = await K.open('apps/printers/'), w = dom.window, d = w.document, P = w.MBPrinter;
  ok(dom.errors.length === 0, 'printers page loads with no script errors (' + dom.errors.join('|') + ')');
  var ids = P.PAPERS.map(function (x) { return x.id; }).join(',');
  ok(ids === '58,76,80,112,a6,a5,a4,letter', 'paper sizes: rolls 58, 76, 80, 112 mm and pages A6, A5, A4, Letter');
  ok(d.getElementById('fWidth').options.length === 8 && d.getElementById('pvWidth').options.length === 8, 'paper sizes: both pickers list every size');
  // line width of each size
  var line = function (width) { return P.preview(function (p) { p.rule('-'); }, width).length; };
  ok(line(58) === 32 && line(76) === 42 && line(80) === 48 && line(112) === 64 && line('a4') === 48 && line('letter') === 48, 'paper sizes: characters per line 32, 42, 48, 64, and 48 on pages');
  ok(line(undefined) === 32 && line('junk') === 32 && line(80) === 48, 'paper sizes: an old or unknown width still works');
  // add a printer of the dialog type with an A4 page, aligned in the middle by default
  K.click(w, d.getElementById('addBtn')); await K.sleep(20);
  d.getElementById('fType').value = 'dialog'; K.change(w, d.getElementById('fType'));
  ok(d.getElementById('alignRow').style.display === '' && d.getElementById('fAlign').value === 'center', 'alignment: shown for the print dialog, centered by default');
  d.getElementById('fWidth').value = 'a4'; K.change(w, d.getElementById('fWidth'));
  K.click(w, d.getElementById('saveBtn')); await K.sleep(20);
  var saved = JSON.parse(w.localStorage.getItem('marinabays_printers_v2')).printers[0];
  ok(saved.width === 'a4' && saved.align === 'center', 'paper sizes: A4 and center are saved');
  // a thermal type cannot keep a page size
  K.click(w, d.querySelector('#plist button[data-id]')); await K.sleep(20);
  d.getElementById('fType').value = 'ble'; K.change(w, d.getElementById('fType'));
  ok(d.getElementById('alignRow').style.display === 'none' && d.getElementById('fWidth').value === '80', 'paper sizes: a page size drops back to 80 mm for a Bluetooth printer');
  d.getElementById('fType').value = 'dialog'; K.change(w, d.getElementById('fType'));
  d.getElementById('fWidth').value = 'a5'; d.getElementById('fAlign').value = 'right'; K.change(w, d.getElementById('fAlign'));
  K.click(w, d.getElementById('saveBtn')); await K.sleep(20);
  saved = JSON.parse(w.localStorage.getItem('marinabays_printers_v2')).printers[0];
  ok(saved.width === 'a5' && saved.align === 'right', 'alignment: right on A5 is saved');
  // what the print dialog gets
  async function html(pr) { var f0 = d.querySelectorAll('iframe').length; await P.test(pr); var fr = d.querySelectorAll('iframe'); return fr[fr.length - 1].contentDocument.documentElement.outerHTML; }
  var h = await html({ id: 'x', type: 'dialog', width: 'a4', align: 'center', copies: 1, kinds: [] });
  ok(/size:A4/.test(h) && /margin:0 auto;/.test(h), 'print dialog: A4 page, receipt column centered');
  h = await html({ id: 'x', type: 'dialog', width: 'a6', align: 'left', copies: 1, kinds: [] });
  ok(/size:A6/.test(h) && /margin:0 auto 0 0;/.test(h), 'print dialog: A6 page, aligned left');
  h = await html({ id: 'x', type: 'dialog', width: 'letter', align: 'right', copies: 1, kinds: [] });
  ok(/size:letter/.test(h) && /margin:0 0 0 auto;/.test(h), 'print dialog: Letter page, aligned right');
  h = await html({ id: 'x', type: 'dialog', width: 76, copies: 1, kinds: [] });
  ok(/size:76mm auto/.test(h) && /margin:0 auto;/.test(h), 'print dialog: 76 mm roll, and no align set means center');
  h = await html({ id: 'x', type: 'dialog', width: 112, align: 'center', copies: 1, kinds: [] });
  ok(/size:112mm auto/.test(h), 'print dialog: 112 mm roll');
  K.done();
})().catch(function (e) { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
