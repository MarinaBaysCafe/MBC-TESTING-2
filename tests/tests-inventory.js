/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* The daily inventory modules (apps/inventory/js): ledger rules, actions, and the store that shares its key with the POS.
   Runs tests/inventory.test.mjs with node's own test runner and prints one PASS/FAIL line per test. Plain node, no jsdom. */
var cp = require('child_process'), path = require('path');
var r = cp.spawnSync(process.execPath, ['--test', '--test-reporter=spec', path.join(__dirname, 'inventory.test.mjs')], { encoding: 'utf8', cwd: path.join(__dirname, '..') });
var out = (r.stdout || '') + (r.stderr || ''), pass = 0, fail = 0;
out.split('\n').forEach(function (l) {
  var m = /^\s*(✔|✖)\s+(.*?)(\s+\(\d.*ms\))?$/.exec(l);
  if (!m || /^(tests|suites|pass|fail|cancelled|skipped|todo|duration)/.test(m[2])) return;
  if (m[1] === '✔') { pass++; console.log('PASS ' + m[2]); } else { fail++; console.log('FAIL ' + m[2]); }
});
if (r.status !== 0 && !fail) { fail++; console.log('FAIL node --test exited ' + r.status + '\n' + out.slice(-600)); }
console.log(fail ? fail + ' failed' : 'all ' + pass + ' passed'); process.exit(fail ? 1 : 0);
