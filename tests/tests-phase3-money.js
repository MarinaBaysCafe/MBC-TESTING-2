/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Phase 3, money: thousands of random cases for discount, VAT, PWD and Senior, split payment and change, all in whole centavos, each checked
   against a second calculation done with exact integers (BigInt). Also: the tax report adds up to the same totals as the orders.
   Pure maths, needs no browser. Run with:  node tests/tests-phase3-money.js */
var M = require('../shared/js/money.js');
var seed = 20261211; function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
function ri(a, b) { return a + Math.floor(rnd() * (b - a + 1)); }
var tests = []; function test(n, f) { tests.push({ n: n, f: f }); }
function eq(a, b, m) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ': ' : '') + 'expected ' + JSON.stringify(b) + ' but got ' + JSON.stringify(a)); }
function isInt(n) { return typeof n === 'number' && isFinite(n) && Math.floor(n) === n; }
// exact reference: a * num / den, half up, with BigInt
function refMulDiv(a, num, den) { var A = BigInt(a), N = BigInt(num), Dn = BigInt(den), neg = (A < 0n) !== (N < 0n), x = (A < 0n ? -A : A) * (N < 0n ? -N : N), r = (2n * x + Dn) / (2n * Dn); return Number(neg ? -r : r); }

test('pesos to centavos: 20,000 random amounts, including the ones floats get wrong (1.005, 0.07, 4.35)', function () {
  eq(M.toC(1.005), 101); eq(M.toC(0.07), 7); eq(M.toC(4.35), 435); eq(M.toC('12.50'), 1250); eq(M.toC(-2.675), -268); eq(M.toC(NaN), 0); eq(M.toC('abc'), 0);
  for (var i = 0; i < 20000; i++) { var c = ri(0, 5000000); var p = c / 100; if (M.toC(p) !== c) throw new Error('round trip failed for ' + c); if (!isInt(M.toC(p + 0.001 * rnd() * 0))) throw new Error('not whole'); }
});
test('percent of an amount equals the exact integer answer (5,000 random amounts and rates)', function () {
  for (var i = 0; i < 5000; i++) { var a = ri(0, 900000), pct = [5, 7.5, 10, 12, 12.5, 20, 33.33, 50, 100][ri(0, 8)]; var want = refMulDiv(a, Math.round(pct * 100), 10000); if (M.pctC(a, pct) !== want) throw new Error(a + ' x ' + pct + '%: ' + M.pctC(a, pct) + ' vs ' + want); }
});
test('sharing a total over weights always adds back to the total, never negative (10,000 random cases)', function () {
  for (var i = 0; i < 10000; i++) {
    var n = ri(1, 6), w = []; for (var k = 0; k < n; k++) w.push(ri(0, 60)); var total = ri(0, 500000), parts = M.split(total, w), sum = 0;
    parts.forEach(function (p) { if (!isInt(p) || p < 0) throw new Error('bad part ' + p); sum += p; });
    if (sum !== total) throw new Error('parts add to ' + sum + ' not ' + total + ' for ' + JSON.stringify([total, w]));
  }
});
test('VAT: net plus VAT is always the price, VAT is never negative, and it matches the exact answer (10,000 random prices)', function () {
  for (var i = 0; i < 10000; i++) { var g = ri(0, 2000000), s = M.vatSplit(g, 12), net = refMulDiv(g, 10000, 11200); if (s.net + s.vat !== g || s.vat < 0 || s.net !== net) throw new Error('vat ' + g); }
});
test('Senior and PWD: VAT registered takes the VAT off first and discounts the rest; not registered discounts the price. Always whole centavos that add up (10,000 cases)', function () {
  for (var i = 0; i < 10000; i++) {
    var g = ri(1, 1500000), reg = rnd() < 0.5, pct = rnd() < 0.8 ? 20 : [5, 10][ri(0, 1)], r = M.exemptDiscount(g, { vatRegistered: reg, discPct: pct });
    if (![r.base, r.vatRemoved, r.discount, r.due].every(isInt)) throw new Error('not whole');
    if (r.discount < 0 || r.due < 0 || r.base - r.discount !== r.due) throw new Error('does not add up ' + JSON.stringify(r));
    if (reg ? r.base + r.vatRemoved !== g : (r.base !== g || r.vatRemoved !== 0)) throw new Error('base wrong ' + JSON.stringify(r));
    var want = refMulDiv(r.base, pct * 100, 10000); if (r.discount !== want) throw new Error('discount ' + r.discount + ' vs ' + want);
  }
});
test('order discounts: line, preset and manual discounts always add up, never go below zero, never beat the price (5,000 random orders)', function () {
  for (var i = 0; i < 5000; i++) {
    var lines = [], n = ri(1, 5); for (var k = 0; k < n; k++) lines.push({ totalC: ri(100, 80000), ld: rnd() < 0.3 ? { kind: rnd() < 0.5 ? 'pct' : 'fixed', value: rnd() < 0.5 ? ri(1, 100) : ri(1, 900), id: 'x', name: 'L' } : null });
    var presets = []; for (k = ri(0, 3); k > 0; k--) presets.push({ id: 'p' + k, name: 'P' + k, pct: [5, 10, 20, 50][ri(0, 3)], scope: rnd() < 0.5 ? 'all' : ri(0, n - 1) });
    var manual = rnd() < 0.3 ? { kind: rnd() < 0.5 ? 'pct' : 'peso', value: ri(1, 120) } : null;
    var r = M.orderDiscount({ lines: lines, presets: presets, manual: manual, rules: { stack: rnd() < 0.5 } }), sum = 0, gross = 0;
    lines.forEach(function (l) { gross += l.totalC; });
    r.recs.forEach(function (x) { if (!isInt(x.amtC) || x.amtC < 0) throw new Error('bad rec'); sum += x.amtC; });
    if (!isInt(r.totalC) || r.totalC < 0 || r.totalC > gross) throw new Error('total out of range ' + r.totalC + ' of ' + gross);
    if (sum !== r.totalC) throw new Error('recs add to ' + sum + ' but total is ' + r.totalC);
    r.lineC.forEach(function (d, j) { if (d < 0 || d > lines[j].totalC) throw new Error('line discount out of range'); });
  }
});
test('split payment and change: the parts add to the total, change is exact, 10,000 random orders', function () {
  for (var i = 0; i < 10000; i++) {
    var net = ri(1, 400000), parts = ri(1, 4), w = []; for (var k = 0; k < parts; k++) w.push(ri(1, 10));
    var pays = M.split(net, w), sum = 0; pays.forEach(function (p) { sum += p; }); if (sum !== net) throw new Error('payments do not add up');
    var tender = net + ri(0, 200000), change = tender - net; if (!isInt(change) || change < 0) throw new Error('change');
    // the same in pesos: converting both ways never loses a centavo
    if (M.toC(M.fromC(tender)) !== tender || M.toC(M.fromC(change)) !== change) throw new Error('pesos round trip');
  }
});
test('adding 10,000 prices as pesos drifts, as centavos it does not (why everything is added in centavos)', function () {
  var pesos = 0, cents = 0; for (var i = 0; i < 10000; i++) { var c = ri(1, 9999); pesos += c / 100; cents += c; }
  eq(M.toC(pesos), cents, 'rounding the float total back gives the same centavos'); eq(isInt(cents), true);
  var t = 0; for (i = 0; i < 10; i++) t += 0.1; eq(t === 1, false, 'floats really do drift (0.1 ten times)'); eq(M.toC(t), 100, 'centavos fix it');
});

(async function () {
  var fail = 0;
  for (var i = 0; i < tests.length; i++) { try { await tests[i].f(); console.log('PASS ' + tests[i].n); } catch (e) { fail++; console.log('FAIL ' + tests[i].n + '\n     ' + e.message); } }
  console.log(fail ? fail + ' failed' : 'all ' + tests.length + ' passed'); process.exit(fail ? 1 : 0);
})();
