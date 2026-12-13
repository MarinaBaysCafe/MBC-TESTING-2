/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved.
   The app version, in ONE place. Shown on Home and Settings. The cache number must match CACHE in sw.js (a test checks it).
   Raise "cache" together with CACHE in sw.js on every change. Raise "app" when something you can see changes.
   "schema" is the data format number. A phone that finds data with a HIGHER number than its own stops saving and shows "Update needed",
   so an old copy of the app can never write over data in a newer format. Raise it only when the saved format changes in a way old code would damage.
   Also draws two small bars: "Update needed" and "TEST MODE". */
(function () {
  var V = { app: '1.3.0', cache: 67, schema: 2 }, newer = 0;
  V.label = V.app + ' (cache ' + V.cache + ')';
  V.seen = function (n) { n = Number(n) || 0; if (n > V.schema && n > newer) { newer = n; draw(); } };
  V.outdated = function () { return newer > V.schema; };
  V.testMode = function () { try { return localStorage.getItem('marinabays_testmode_v1') === '1'; } catch (e) { return false; } };
  function bar(id, bg, text) {
    if (document.getElementById(id)) return;
    var d = document.createElement('div'); d.id = id; d.setAttribute('role', 'alert');
    d.style.cssText = 'position:sticky;top:0;z-index:99999;padding:8px 12px;text-align:center;font:600 14px system-ui,sans-serif;color:#fff;background:' + bg;
    d.textContent = text; (document.body || document.documentElement).insertBefore(d, (document.body || document.documentElement).firstChild);
  }
  function draw() {
    if (typeof document === 'undefined' || !document.body) return;
    if (V.outdated()) bar('mbUpdateNeeded', '#b3261e', 'Update needed. This phone has an older app than the saved data. Saving is turned off so nothing is damaged. Close the app and open it again.');
    if (V.testMode()) bar('mbTestMode', '#7a4a00', 'TEST MODE. These orders are not real sales. They have their own receipt numbers (T-) and are hidden from the real books.');
  }
  // a clock warning (from cloud.js, which measures it for free). It only warns: a sale is never blocked.
  function clockBar() {
    if (typeof document === 'undefined' || !document.body || !window.MBCloud || !window.MBCloud.clock) return;
    var c = window.MBCloud.clock(), el = document.getElementById('mbClock');
    if (!c.warn) { if (el) el.remove(); return; }
    var t = 'Clock warning. This phone\'s clock is about ' + (c.minutes >= 120 ? Math.round(c.minutes / 60) + ' hours' : c.minutes + ' minutes') + (c.ahead ? ' ahead of' : ' behind') + ' the server time. Dates and times on orders may be wrong. Set the phone date and time to automatic.';
    if (el) { el.textContent = t; return; } bar('mbClock', '#8a5a00', t);
  }
  if (typeof document !== 'undefined') { setInterval(clockBar, 20000); setTimeout(clockBar, 3000); }
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', draw); else draw(); }
  window.MBVersion = V;
})();
