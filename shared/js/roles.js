/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved.
   Who is using this phone: owner, manager or cashier. Loaded in the <head> of every page, after security.js.
   - The role comes from the staff list in Firestore (see firestore.rules). cloud.js looks it up after sign in and calls MBRole.set().
   - The last known role is kept on the phone, so a cashier phone stays limited when it is offline or signed out.
     A different account signing in on that phone replaces it.
   - A phone that never signed in has no role and is not limited (the PIN lock is the only guard there).
   - Limited = cashier, or signed in with an account that is not on the staff list and not an owner.
   - A manager can unlock a limited phone for 10 minutes with the Manager PIN (only when a Manager PIN is set).
   This hides screens. It does not stop someone technical from reading the data synced to the phone.
   Usage:
     <script src="../../shared/js/roles.js" data-manager-only></script>   page is closed to limited phones
     <div data-mgr>...</div>                                                 hidden on limited phones
     MBRole.limited()                                                        for page scripts */
(function () {
  var KEY = 'marinabays_role_v1', UNLOCK = 'mb_mgr_unlock', UNLOCK_MS = 10 * 60000;
  var root = document.documentElement, script = document.currentScript;
  var managerOnly = !!(script && script.hasAttribute('data-manager-only'));
  var listeners = [];

  function load() { try { var v = JSON.parse(localStorage.getItem(KEY)); if (v && typeof v === 'object') return v; } catch (e) {} return {}; }
  function save(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} }
  var rec = load();

  function role() { return rec.role || ''; }
  function unlocked() {
    try { var t = +sessionStorage.getItem(UNLOCK) || 0; return t && Date.now() - t < UNLOCK_MS; } catch (e) { return false; }
  }
  function limited() { return (rec.role === 'cashier' || rec.role === 'none') && !unlocked(); }
  function label() { return { owner: 'Owner', manager: 'Manager', cashier: 'Cashier', none: 'Not on the staff list' }[rec.role] || ''; }

  var st = document.createElement('style');
  st.textContent =
    'html.mb-limited [data-mgr]{display:none!important}' +
    'html.mb-role-block body > :not(#mb-role){visibility:hidden}' +
    '#mb-role{position:fixed;inset:0;z-index:99990;background:#f5f2ec;color:#1c2b33;display:flex;align-items:center;justify-content:center;padding:20px;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}' +
    '#mb-role .mb-box{width:100%;max-width:340px;text-align:center}' +
    '#mb-role h1{font-size:22px;margin:0 0 8px}' +
    '#mb-role p{margin:0 0 16px;color:#5b6b73;font-size:15px}' +
    '#mb-role button{display:block;width:100%;height:46px;margin-top:10px;border-radius:12px;font:inherit;font-weight:650;font-size:16px;cursor:pointer;border:1.5px solid #0d3a4e;background:#fff;color:#0d3a4e}' +
    '#mb-role button.mb-main{background:#0d3a4e;color:#fff}' +
    '#mb-role input{width:100%;height:46px;border:1.5px solid #c9c1b5;border-radius:10px;font:inherit;font-size:20px;letter-spacing:6px;text-align:center;box-sizing:border-box}' +
    '#mb-role .mb-err{min-height:20px;margin:8px 0 0;font-size:13px;color:#b3261e}';
  (document.head || root).appendChild(st);

  function apply() {
    var lim = limited();
    root.classList.toggle('mb-limited', lim);
    if (managerOnly) { if (lim) block(); else unblock(); }
  }

  /* ---------- the "managers only" screen ---------- */
  function homeUrl() { return location.pathname.replace(/apps\/[^/]*\/.*$/, '') + 'apps/home/'; }
  function block() {
    root.classList.add('mb-role-block');
    if (!document.body) { document.addEventListener('DOMContentLoaded', block); return; }
    if (document.getElementById('mb-role')) return;
    var sec = window.MBSecurity, canPin = !!(sec && sec.hasManager && sec.hasManager());
    var d = document.createElement('div');
    d.id = 'mb-role';
    d.innerHTML = '<div class="mb-box"><h1>Managers only</h1><p>This page is for the owner and managers. Ask a manager to open it, or go back.</p>' +
      '<div id="mb-pin" hidden><input id="mb-pin-in" type="password" inputmode="numeric" maxlength="6" placeholder="Manager PIN" autocomplete="off"><div class="mb-err" id="mb-pin-err"></div></div>' +
      (canPin ? '<button type="button" id="mb-ask">Manager PIN</button>' : '') +
      '<button type="button" class="mb-main" id="mb-back">Back to home</button></div>';
    document.body.appendChild(d);
    d.querySelector('#mb-back').onclick = function () { location.href = homeUrl(); };
    var ask = d.querySelector('#mb-ask');
    if (ask) ask.onclick = function () {
      var box = d.querySelector('#mb-pin'), inp = d.querySelector('#mb-pin-in'), err = d.querySelector('#mb-pin-err');
      if (box.hidden) { box.hidden = false; ask.textContent = 'Unlock'; inp.focus(); return; }
      if (!inp.value) { err.textContent = 'Enter the manager PIN'; return; }
      ask.disabled = true;
      sec.verifyManager(inp.value).then(function (ok) {
        ask.disabled = false;
        if (ok) { unlock(); } else { inp.value = ''; err.textContent = 'Wrong manager PIN'; inp.focus(); }
      }, function () { ask.disabled = false; err.textContent = 'Could not check the PIN'; });
    };
    d.querySelector('#mb-pin-in').addEventListener('keydown', function (e) { if (e.key === 'Enter' && ask) ask.click(); });
  }
  function unblock() {
    root.classList.remove('mb-role-block');
    var d = document.getElementById('mb-role'); if (d) d.remove();
  }

  function unlock() {
    try { sessionStorage.setItem(UNLOCK, String(Date.now())); } catch (e) {}
    apply(); changed();
    /* pages paint from their data when they load, so reload to bring back what was hidden in the scripts */
    try { location.reload(); } catch (e) {}
  }
  function changed() { listeners.forEach(function (f) { try { f(); } catch (e) {} }); }

  window.MBRole = {
    role: role,
    label: label,
    limited: limited,
    email: function () { return rec.email || ''; },
    savedAt: function () { return +rec.t || 0; },   // when the role was last confirmed by the staff list (cloud.js looks it up again only when this is old)
    /* called by cloud.js after sign in, with the role found in the staff list */
    set: function (email, r) {
      var was = limited();
      rec = { email: String(email || '').toLowerCase(), role: r, t: Date.now() };
      save(rec); apply();
      if (was !== limited()) { changed(); }
    },
    onChange: function (f) { listeners.push(f); },
    lockAgain: function () { try { sessionStorage.removeItem(UNLOCK); } catch (e) {} apply(); changed(); }
  };
  apply();
})();
