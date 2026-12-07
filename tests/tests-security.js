/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* The lock PIN, the manager PIN and the approval box (MBGuard). Runs the real pages in jsdom with Node's WebCrypto. Test tool only. */
var K = require('./jsdom-kit'), webcrypto = require('node:crypto').webcrypto, ok = K.ok, sleep = K.sleep;
function pre(w) { w.scrollTo = function () {}; Object.defineProperty(w, 'crypto', { value: webcrypto, configurable: true }); w.TextEncoder = TextEncoder; }
function q(d, s) { return d.querySelector(s); }
async function until(f, ms) { var t = Date.now(); while (Date.now() - t < (ms || 3000)) { if (f()) return true; await sleep(30); } return false; }

(async function () {
  await K.start();

  // ---- the library on the Settings page (it loads security.js and guard.js)
  var dom = await K.open('apps/settings/', { pre: pre }), w = dom.window, d = w.document, S = w.MBSecurity, G = w.MBGuard;
  ok(!S.hasManager() && !S.enabled(), 'fresh device: no lock PIN, no manager PIN');
  var code = await S.setPin('1234');
  ok(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code), 'lock PIN set, a recovery code is returned');
  var raw = w.localStorage.getItem('marinabays_security_v1');
  ok(raw.indexOf('1234') < 0 && raw.indexOf(code) < 0, 'neither the PIN nor the recovery code is stored in plain text');

  var e1 = ''; try { await S.setManagerPin('5678', '0000'); } catch (e) { e1 = e.message; }
  ok(/lock PIN is not right/.test(e1) && !S.hasManager(), 'manager PIN: refused with a wrong lock PIN');
  e1 = ''; try { await S.setManagerPin('1234', '1234'); } catch (e) { e1 = e.message; }
  ok(/different from the lock PIN/.test(e1) && !S.hasManager(), 'manager PIN: must be different from the lock PIN');
  e1 = ''; try { await S.setManagerPin('12', '1234'); } catch (e) { e1 = e.message; }
  ok(/4 to 6 digits/.test(e1), 'manager PIN: 4 to 6 digits only');
  ok(await S.setManagerPin('5678', '1234') === true && S.hasManager(), 'manager PIN set with the lock PIN');
  ok(w.localStorage.getItem('marinabays_security_v1').indexOf('5678') < 0, 'the manager PIN is not stored in plain text');
  ok(await S.verifyManager('5678') && !(await S.verifyManager('1234')) && !(await S.verifyManager('0000')), 'verifyManager: only the manager PIN passes');
  ok(await S.verify('1234') && !(await S.verify('5678')), 'the lock PIN does not open the manager PIN, and the other way round');
  e1 = ''; try { await S.setManagerPin('9999', '1234'); } catch (e) { e1 = e.message; }
  ok(/current manager PIN is not right/.test(e1), 'changing it needs the current manager PIN, the lock PIN is not enough');
  ok(await S.setManagerPin('9999', '5678') && await S.verifyManager('9999'), 'manager PIN changed with the current manager PIN');
  ok(await S.setManagerPin('5678', '9999') && await S.verifyManager('5678'), 'and changed back');

  // ---- the approval box
  ok(G.needsManager({ title: 'Mark order 5 corrected' }) && G.needsManager({ title: 'Delete Shift 2' }) && G.needsManager({ title: 'Correct order 5' }) && G.needsManager({ title: 'Manual discount' }), 'refund, delete, correct and manual discount need the manager');
  ok(!G.needsManager({ title: 'Open drawer' }) && !G.needsManager({ title: 'Correct', manager: false }) && G.needsManager({ title: 'Anything', manager: true }), 'other asks do not, and the caller can force it either way');

  var res = null; G.ask({ title: 'Mark order 5 corrected', detail: 'P100 left out' }).then(function (r) { res = r; });
  ok(await until(function () { return q(d, '#mbgPin'); }), 'correction: the approval box opens');
  ok(q(d, '#mbgPin').getAttribute('placeholder') === 'Manager PIN', 'it asks for the Manager PIN');
  q(d, '#mbgPin').value = '1234'; K.click(w, q(d, '#mbgOk'));                              // the lock PIN, which a cashier knows
  ok(await until(function () { return /Wrong manager PIN/.test(q(d, '#mbgErr').textContent); }) && res === null, 'the lock PIN does not approve a correction');
  q(d, '#mbgPin').value = '5678'; q(d, '#mbgWhy').value = 'wrong size'; K.click(w, q(d, '#mbgOk'));
  ok(await until(function () { return res; }) && res.ok && res.mgr && res.reason === 'wrong size', 'the manager PIN approves it and the reason is kept');
  G.log('Corrected', 'Order 5 · P100', 'wrong size');
  var last = G.list(1)[0]; ok(last.a === 'Corrected' && last.mgr === 1, 'the activity log marks the line as approved by the manager PIN');
  G.log('Reprint', 'Order 5', ''); ok(!G.list(1)[0].mgr, 'the next line is not marked');

  res = null; G.ask({ title: 'Reprint order 5' }).then(function (r) { res = r; });
  ok(await until(function () { return q(d, '#mbgPin'); }) && q(d, '#mbgPin').getAttribute('placeholder') === 'PIN', 'a normal ask still uses the lock PIN');
  q(d, '#mbgPin').value = '1234'; K.click(w, q(d, '#mbgOk'));
  ok(await until(function () { return res; }) && res.ok && !res.mgr, 'the lock PIN approves a normal ask');

  res = null; G.ask({ title: 'Delete order 9' }).then(function (r) { res = r; });
  await until(function () { return q(d, '#mbgPin'); }); K.click(w, q(d, '#mbgNo'));
  ok(await until(function () { return res; }) && res.ok === false, 'cancel refuses the action');

  // ---- turn the manager PIN off
  ok(!(await S.removeManagerPin('0000')) && S.hasManager(), 'turning it off: a wrong PIN does nothing');
  ok(await S.removeManagerPin(code) && !S.hasManager(), 'turning it off with the recovery code works (the owner keeps it)');
  res = null; G.ask({ title: 'Mark order 5 corrected' }).then(function (r) { res = r; });
  await until(function () { return q(d, '#mbgPin'); });
  ok(q(d, '#mbgPin').getAttribute('placeholder') === 'PIN', 'with no manager PIN a correction asks for the lock PIN again');
  q(d, '#mbgPin').value = '1234'; K.click(w, q(d, '#mbgOk')); await until(function () { return res; });
  ok(res.ok && !res.mgr, 'and the lock PIN approves it');
  ok(dom.errors.length === 0, 'no page errors on Settings (' + dom.errors.join(' | ') + ')');
  w.close();

  // ---- the Security page
  dom = await K.open('apps/security/', { pre: pre, wait: 600 }); w = dom.window; d = w.document; S = w.MBSecurity;
  K.type(w, q(d, '#newPin'), '1234'); K.type(w, q(d, '#newPin2'), '1234'); K.click(w, q(d, '#turnOn'));
  ok(await until(function () { return /^[A-Z0-9-]{14}$/.test(q(d, '#codeBox').textContent); }), 'Security page: turning the lock on shows the recovery code');
  K.click(w, q(d, '#gotCode')); await sleep(50);
  ok(!q(d, '#mgrOff').hidden && q(d, '#mgrOn').hidden, 'Security page: the manager PIN box is offered');
  K.type(w, q(d, '#mgrAuth'), '1234'); K.type(w, q(d, '#mgrNew'), '1234'); K.type(w, q(d, '#mgrNew2'), '1234'); K.click(w, q(d, '#mgrSet'));
  ok(await until(function () { return /different from the lock PIN/.test(q(d, '#mgrOffMsg').textContent); }), 'Security page: the same PIN is refused with a clear message');
  K.type(w, q(d, '#mgrNew'), '5678'); K.type(w, q(d, '#mgrNew2'), '5679'); K.click(w, q(d, '#mgrSet')); await sleep(50);
  ok(/do not match/.test(q(d, '#mgrOffMsg').textContent), 'Security page: two different entries are refused');
  K.type(w, q(d, '#mgrNew2'), '5678'); K.click(w, q(d, '#mgrSet'));
  ok(await until(function () { return S.hasManager() && q(d, '#mgrOff').hidden && !q(d, '#mgrOn').hidden; }), 'Security page: manager PIN set, the change and turn off boxes show');
  K.type(w, q(d, '#mgrRm'), '0000'); K.click(w, q(d, '#mgrRemove')); await sleep(300);
  ok(S.hasManager() && /not right/.test(q(d, '#mgrRmMsg').textContent), 'Security page: a wrong PIN does not turn it off');
  K.type(w, q(d, '#mgrRm'), '5678'); K.click(w, q(d, '#mgrRemove'));
  ok(await until(function () { return !S.hasManager() && !q(d, '#mgrOff').hidden; }), 'Security page: turned off with the manager PIN');
  ok(dom.errors.length === 0, 'no page errors on Security (' + dom.errors.join(' | ') + ')');
  K.done();
})().catch(function (e) { console.log('CRASH', e && e.stack || e); process.exit(1); });
