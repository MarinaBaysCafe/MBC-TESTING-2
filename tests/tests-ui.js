/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* The look is the same on every page: one stylesheet order, one header, at most two header buttons, no leftover link text.
   Reads the files only. Needs no jsdom. */
var fs = require('fs'), path = require('path');
var ROOT = path.join(__dirname, '..'), pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m); } }
function read(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }
var apps = fs.readdirSync(path.join(ROOT, 'apps')).filter(function (d) { return fs.existsSync(path.join(ROOT, 'apps', d, 'index.html')); });
var shared = apps.filter(function (a) { return a !== 'inventory' && a !== 'public-menu'; });

shared.forEach(function (a) {
  var h = read('apps/' + a + '/index.html');
  var css = (h.match(/shared\/css\/[a-z-]+\.css/g) || []).map(function (x) { return x.replace(/.*\/|\.css/g, ''); }).join(',');
  ok(css === 'app,wide,brand,ui', a + ': loads app, wide, brand, ui in that order (' + css + ')');
  ok(/<div class="top">/.test(h) && /<a class="logo" href="\.\.\/home\/"|<img src="\.\.\/\.\.\/shared\/icons\/logo-64\.png"/.test(h), a + ': has the brand header with the logo');
  ok(/<b>Marina Bay's Cafe<\/b>/.test((/<div class="top">[^]*?<\/div>\s*(?:<nav|<main|<button|<\/div>)/.exec(h) || [h])[0]) || a === 'home', a + ': the header names the cafe, the page is the small line under it');
  var nav = (/<nav class="apps"[^>]*>([^]*?)<\/nav>/.exec(h) || [])[1];
  if (a !== 'home' && a !== 'pos') ok(nav && /<a href="\.\.\/home\/">Home<\/a>/.test(nav), a + ': a Home button in the header');
  if (nav) ok((nav.match(/<a /g) || []).length <= 2, a + ': at most two header buttons');
  ok(!/All apps/.test(h), a + ': no "All apps" (it is Home everywhere)');
  ok(!/<div class="top">\s*<a[^>]*class="icon-btn"/.test(h), a + ': no separate back-arrow header');
});
ok(/<main id="main">/.test(read('apps/settings/index.html')), 'Settings: the cards sit in <main>, so they scroll and are not squeezed');
var inv = read('apps/inventory/js/app.js');
ok(/Home<\/a>/.test(inv) && !/All apps/.test(inv) && /Marina Bay's Cafe<\/div>/.test(inv), 'Inventory: the same header words as the other pages');
var invCss = read('apps/inventory/css/inventory.css');
ok(/\.inv-link \{[^}]*border: 1\.5px/.test(invCss) && !/text-decoration: underline/.test(invCss.split('matches the other pages')[1] || ''), 'Inventory: small actions are buttons, not underlined text');

var ui = read('shared/css/ui.css');
ok(/\.sect, h2\.sec \{[^}]*text-transform: uppercase/.test(ui) && /font-family: inherit/.test(ui), 'headings are the system font, group labels are small capitals');
ok(/\.chips2 button/.test(ui) && /\.chip, \.chips2 button/.test(ui), 'one chip look for both chip components');
ok(/@media \(hover: hover\)/.test(ui) && /prefers-reduced-motion/.test(ui), 'hover only for a mouse, and less motion when asked');
ok(/ui\.css/.test(read('sw.js')), 'the service worker keeps ui.css for offline use');
console.log(fail ? fail + ' failed' : 'all ' + pass + ' passed');
process.exit(fail ? 1 : 0);
