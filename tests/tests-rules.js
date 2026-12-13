/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* A check of firestore.rules. It cannot run the rules (that needs the Firebase emulator, which needs Java and a download),
   so it checks the things that usually go wrong when the file is edited by hand: brackets, names that are used but not defined,
   and that the lists in the rules are the same lists the app syncs. Always try the rules in the Firebase Rules Playground too. */
var fs = require('fs'), path = require('path'), K = require('./jsdom-kit');
var rules = fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8'), cloud = fs.readFileSync(path.join(__dirname, '..', 'shared', 'js', 'cloud.js'), 'utf8');
var code = rules.split('\n').filter(function (l) { return !/^\s*\/\//.test(l); }).join('\n').replace(/\/\/.*$/gm, '');
var ok = K.ok;
function list(fn) { var m = code.match(new RegExp('function ' + fn + '\\(\\) \\{[^}]*\\}')); return m ? (m[0].match(/'[^']+'/g) || []).map(function (s) { return s.slice(1, -1); }) : null; }

['{}', '()', '[]'].forEach(function (p) {
  var o = (code.split(p[0]).length - 1), c = (code.split(p[1]).length - 1); ok(o === c && o > 0, 'brackets ' + p + ' balance (' + o + ' open, ' + c + ' close)');
});
var defined = {}; (code.match(/function (\w+)\(/g) || []).forEach(function (f) { defined[f.slice(9, -1)] = 1; });
var builtin = { exists: 1, get: 1, hasOnly: 1, keys: 1, size: 1, database: 1, request: 1, resource: 1, data: 1, auth: 1, token: 1, time: 1, lower: 1 };
var calls = {}; (code.replace(/function \w+\(/g, '').match(/\b[a-zA-Z_]\w*\(/g) || []).forEach(function (c) { calls[c.slice(0, -1)] = 1; });
var missing = Object.keys(calls).filter(function (n) { return !defined[n] && !builtin[n] && n !== 'match' && n !== 'allow' && n !== 'service' && n !== 'rules_version'; });
ok(missing.length === 0, 'every function that is used is defined' + (missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''));
var unused = Object.keys(defined).filter(function (n) { return !new RegExp(n + '\\(').test(code.replace('function ' + n + '(', '')); });
ok(unused.length === 0, 'every function that is defined is used' + (unused.length ? ' (unused: ' + unused.join(', ') + ')' : ''));

var names = list('names'), cw = list('cashierWrites'), appColls = (cloud.match(/coll: '(sync_\w+)'/g) || []).map(function (s) { return s.slice(7, -1); });
ok(!!names && names.slice().sort().join() === appColls.slice().sort().join(), 'the lists in the rules are the lists the app syncs (' + appColls.length + ')');
ok(!!cw && cw.every(function (n) { return names.indexOf(n) > -1; }), 'the cashier write list only holds real lists');
var mgrOnly = names.filter(function (n) { return cw.indexOf(n) < 0; }).sort();
ok(mgrOnly.join() === 'sync_config,sync_menu,sync_recipes', 'manager only lists are menu, settings and recipes (' + mgrOnly.join(', ') + ')');

ok(/match \/\{coll\}\/\{id\} \{[\s\S]*?allow delete: if false;/.test(code), 'synced records can never be deleted from the cloud');
ok(/match \/public_menu\/\{id\} \{[\s\S]*?allow list: if false;[\s\S]*?allow delete: if false;/.test(code), 'the public menu cannot be listed or deleted');
ok(/match \/public_menu\/\{id\} \{[\s\S]*?allow create, update: if isManager\(\)/.test(code), 'only managers can publish the public menu');
ok(/allow create, update: if coll in names\(\) && validDoc\(\)\s*&& \(isManager\(\) \|\| \(isCashier\(\) && coll in cashierWrites\(\)\)\)/.test(code), 'writes need a valid record and the right role for that list');
ok(/allow read: if isStaff\(\) && coll in names\(\)/.test(code), 'reads need a staff role');
ok(/match \/staff\/\{person\} \{[\s\S]*?allow create, update: if isOwner\(\)[\s\S]*?allow delete: if isOwner\(\)/.test(code), 'only owners add, change or remove staff');
ok(/role in \['manager', 'cashier'\]/.test(code) && !/role in \[[^\]]*owner/.test(code), 'a staff line can only be manager or cashier, never owner');
ok(/email_verified == true/.test(code), 'only verified Google emails count');
ok(!/request\.auth\.token\.email in \[/.test(code), 'no hard coded email list is left outside owners()');
ok(/d\.by == request\.auth\.token\.email/.test(code) && /d\.s == request\.time/.test(code), 'each record carries the real writer and the server time');
/* ---- Phase 3 of the free-reads work: who is staff comes from lists in the rules, not from a staff document read on every request ---- */
ok(!/\bexists\(/.test(code) && !/\bget\(/.test(code), 'the rules read no document to find a role (no exists( or get( call), so they cost no reads');
['owners', 'managers', 'cashiers'].forEach(function (f) {
  var l = list(f); ok(!!l && l.length > 0, f + '() is a list of emails');
  ok(!!l && l.every(function (e) { return /^[^@\s'"]+@[^@\s'"]+\.[^@\s'"]+$/.test(e) && e === e.toLowerCase(); }), f + '(): every entry looks like an email and is lowercase');
});
ok(/function mail\(\) \{\s*return request\.auth\.token\.email\.lower\(\);/.test(code), 'the signed in email is lowercased before it is looked up in a list');
ok(/function isOwner\(\) \{\s*return signedIn\(\) && mail\(\) in owners\(\);/.test(code), 'owners come from owners()');
ok(/function isManager\(\) \{\s*return isOwner\(\) \|\| \(signedIn\(\) && mail\(\) in managers\(\)\);/.test(code), 'managers are owners or the managers() list');
ok(/function isCashier\(\) \{\s*return signedIn\(\) && mail\(\) in cashiers\(\);/.test(code), 'cashiers come from cashiers()');
ok(/function isStaff\(\) \{\s*return isManager\(\) \|\| isCashier\(\);/.test(code), 'staff is a manager or a cashier');
ok(/match \/whoami\/\{role\} \{[\s\S]*?allow get: if \(role == 'owner' && isOwner\(\)\) \|\| \(role == 'manager' && isManager\(\)\) \|\| \(role == 'cashier' && isCashier\(\)\);[\s\S]*?allow list: if false;[\s\S]*?allow create, update, delete: if false;/.test(code), 'whoami can be read only for the role that is true for the person, and never listed or written');
ok(/match \/staff\/\{person\} \{[\s\S]*?allow get: if signedIn\(\) && \(mail\(\) == person \|\| isManager\(\)\);/.test(code), 'the old staff line can still be read by its own person, so the current app finds its role until it is switched');
var all = list('owners').concat(list('managers'), list('cashiers'));
if (all.some(function (e) { return /^(owner|manager1|cashier1|cashier2)@gmail\.com$/.test(e); })) console.log('NOTE example emails are still in firestore.rules. Replace them with the real ones before you publish.');
var ex = (rules.match(/function owners\(\) \{\s*return \[([^\]]*)\]/) || [])[1] || '';
if (/owner@gmail\.com/.test(ex)) console.log('NOTE the example owner email is still in firestore.rules. Replace it before you publish.');
K.done();
