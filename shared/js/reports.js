/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved.
   Reports (Phase 3). Everything here only READS the saved orders and never writes anything.
   - Money is added up in whole centavos (MBMoney.toC / fromC), never as floats, so the columns always add up.
   - Dates are Asia/Manila dates (MBShift.phDate). A period is from..to, both included, as YYYY-MM-DD.
   - Only active orders count: deleted orders and test orders are not in MBShift.sales(), and corrected orders are left out of sales
     (they are listed in the discount and void report). A broken record was already skipped when the orders were loaded (problems.js).
   - itemsSold, taxReport, discountReport, margin: rows for the screen, CSV and PDF. xread: the mid shift report, with a blind version for cashiers. */
(function () {
  function env() { return { S: window.MBShift, M: window.MBMoney, D: window.MBData, K: window.MBStock }; }
  function num(v) { v = Number(v); return isFinite(v) ? v : 0; }
  function tc(x) { return env().M.toC(num(x)); }
  function inRange(S, s, from, to) { var k = S.phDate(s.t); return k >= from && k <= to; }
  function ordersIn(from, to, opt) {
    var E = env(); opt = opt || {};
    return E.S.sales().filter(function (s) { return s && !s.cor && inRange(E.S, s, from, to) && (opt.shift == null || s.shift === opt.shift); });
  }
  function lineCents(l) {
    var add = 0; (Array.isArray(l.addons) ? l.addons : []).forEach(function (a) { add += tc((num(a && a.p)) * (num(a && a.q) || 1)); });
    var qty = num(l.qty); return Math.round((tc(l.price) + add) * qty) - tc(l.disc);
  }

  /* ---------- items sold: every item, how many, and the sizes ---------- */
  function itemsSold(from, to, opt) {
    var by = {}, totalQty = 0, totalC = 0;
    ordersIn(from, to, opt).forEach(function (s) {
      (Array.isArray(s.lines) ? s.lines : []).forEach(function (l) {
        if (!l || typeof l !== 'object') return; var q = num(l.qty); if (!(q > 0)) return;
        var name = String(l.name || '(no name)'), e = by[name] || (by[name] = { name: name, qty: 0, cents: 0, sizes: {} }), c = lineCents(l), o = String(l.opt || '');
        e.qty += q; e.cents += c; var z = e.sizes[o] || (e.sizes[o] = { opt: o, qty: 0, cents: 0 }); z.qty += q; z.cents += c; totalQty += q; totalC += c;
      });
    });
    var rows = Object.keys(by).map(function (k) { var e = by[k]; e.sizes = Object.keys(e.sizes).map(function (o) { return e.sizes[o]; }).sort(function (a, b) { return b.qty - a.qty || (a.opt < b.opt ? -1 : 1); }); return e; })
      .sort(function (a, b) { return b.qty - a.qty || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0); });
    return { from: from, to: to, rows: rows, totalQty: totalQty, totalCents: totalC };
  }

  /* ---------- discounts split by type (the same share rule as the Analytics page) ---------- */
  function discountParts(s) {
    var M = env().M, dC = M.toC(s.disc || 0); if (dC <= 0) return [];
    var recs = (Array.isArray(s.discs) ? s.discs : []).filter(Boolean), amts;
    if (recs.length && recs.every(function (r) { return r.amt != null; })) amts = recs.map(function (r) { return M.toC(r.amt); });
    else if (recs.length) amts = M.split(dC, recs.map(function (r) { return Number(r.pct) || 1; }));
    else { recs = [{ name: 'Discount', item: '' }]; amts = [dC]; }
    var sum = amts.reduce(function (a, b) { return a + b; }, 0);
    if (sum !== dC) amts[amts.length - 1] += dC - sum;      // the parts always add up to the order's discount
    return recs.map(function (r, i) { return { name: String(r.name || 'Discount'), item: String(r.item || ''), c: amts[i] }; });
  }
  function kindOf(name) { return /senior/i.test(name) ? 'senior' : /pwd|disab/i.test(name) ? 'pwd' : 'other'; }

  /* ---------- tax report: one row per day ---------- */
  function taxReport(from, to) {
    var E = env(), S = E.S, M = E.M, days = {}, order = [];
    function day(k) { return days[k] || (days[k] = { date: k, orders: 0, first: '', last: '', firstT: Infinity, lastT: -Infinity, gross: 0, senior: 0, pwd: 0, other: 0, net: 0, exempt: 0, vatable: 0, vat: 0, deleted: 0, corrected: 0, novat: 0, mismatch: false }); }
    ordersIn(from, to).forEach(function (s) {
      var d = day(S.phDate(s.t)); d.orders++;
      if (s.rno) { if ((s.t || 0) < d.firstT) { d.firstT = s.t || 0; d.first = String(s.rno); } if ((s.t || 0) > d.lastT) { d.lastT = s.t || 0; d.last = String(s.rno); } }
      var g = M.toC(s.gross), n = M.toC(s.net), dc = 0; d.gross += g; d.net += n;
      discountParts(s).forEach(function (p) { d[kindOf(p.name)] += p.c; dc += p.c; });
      if (g - dc !== n) d.mismatch = true;
      if (s.vat) { d.exempt += M.toC(s.vat.exempt || 0); d.vatable += M.toC(s.vat.sales || 0); d.vat += M.toC(s.vat.amt || 0); } else d.novat++;
    });
    var del = E.S.deleted().sales || [];
    del.forEach(function (s) { var k = s.del && s.del.t ? S.phDate(s.del.t) : ''; if (k >= from && k <= to && !s.test) day(k).deleted++; });
    E.S.sales().forEach(function (s) { if (s.cor) { var k = S.phDate(s.corT || s.t); if (k >= from && k <= to) day(k).corrected++; } });
    Object.keys(days).sort().forEach(function (k) { order.push(days[k]); });
    var tot = { gross: 0, senior: 0, pwd: 0, other: 0, net: 0, exempt: 0, vatable: 0, vat: 0, orders: 0, deleted: 0, corrected: 0 };
    order.forEach(function (d) { Object.keys(tot).forEach(function (k) { tot[k] += d[k]; }); });
    return { from: from, to: to, rows: order, total: tot, vatRegistered: !!(window.MBConfig && window.MBConfig.get && window.MBConfig.get().vatRegistered) };
  }

  /* ---------- discount and void report ---------- */
  function discountReport(from, to) {
    var E = env(), S = E.S, M = E.M, byType = {}, byEmp = {}, byItem = {}, list = [], total = 0, count = 0;
    ordersIn(from, to).forEach(function (s) {
      var parts = discountParts(s); if (!parts.length) return; count++;
      var dc = 0; parts.forEach(function (p) { dc += p.c; byType[p.name] = (byType[p.name] || 0) + p.c; byItem[p.item || 'Whole order'] = (byItem[p.item || 'Whole order'] || 0) + p.c; });
      total += dc; byEmp[s.emp || 'Not recorded'] = (byEmp[s.emp || 'Not recorded'] || 0) + dc;
      list.push({ date: S.phDate(s.t), rno: s.rno || '', emp: s.emp || '', type: parts.map(function (p) { return p.name; }).join(' + '), cents: dc, gross: M.toC(s.gross) });
    });
    function rows(o) { return Object.keys(o).map(function (k) { return { name: k, cents: o[k] }; }).sort(function (a, b) { return b.cents - a.cents || (a.name < b.name ? -1 : 1); }); }
    var deleted = [], corrected = [];
    (S.deleted().sales || []).forEach(function (s) { var k = s.del && s.del.t ? S.phDate(s.del.t) : ''; if (k >= from && k <= to && !s.test) deleted.push({ date: k, rno: s.rno || '', cents: M.toC(s.net), by: s.del.by || '', why: s.del.why || '', mgr: !!s.del.mgr, via: s.del.via || '' }); });
    S.sales().forEach(function (s) { if (s.cor) { var k = S.phDate(s.corT || s.t); if (k >= from && k <= to) corrected.push({ date: k, rno: s.rno || '', cents: M.toC(s.gross), emp: s.emp || '' }); } });
    deleted.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    return { from: from, to: to, total: total, count: count, byType: rows(byType), byEmp: rows(byEmp), byItem: rows(byItem), list: list, deleted: deleted, corrected: corrected };
  }

  /* ---------- gross margin and cost of goods ---------- */
  function margin(from, to) {
    var E = env(), M = E.M, K = E.K, sales = 0, vat = 0, cogs = 0, est = 0, noCost = {}, items = {}, n = 0;
    ordersIn(from, to).forEach(function (s) {
      n++; var net = M.toC(s.net), v = s.vat ? M.toC(s.vat.amt || 0) : 0; sales += net - v; vat += v;
      var oc;
      if (typeof s.cost === 'number' && isFinite(s.cost)) oc = M.toC(s.cost);
      else { oc = 0; est++; (Array.isArray(s.lines) ? s.lines : []).forEach(function (l) { if (l && K) oc += Math.round(M.toC(K.unitCost(l)) * num(l.qty)); }); }
      cogs += oc;
      (Array.isArray(s.nc) ? s.nc : []).forEach(function (x) { noCost[x] = (noCost[x] || 0) + 1; });
      (Array.isArray(s.lines) ? s.lines : []).forEach(function (l) {
        if (!l || typeof l !== 'object' || !(num(l.qty) > 0)) return;
        var e = items[l.name] || (items[l.name] = { name: String(l.name || ''), qty: 0, cents: 0, cost: 0, missing: 0 }), u = K ? K.unitCost(l) : 0;
        e.qty += num(l.qty); e.cents += lineCents(l); if (u > 0) e.cost += Math.round(M.toC(u) * num(l.qty)); else e.missing += num(l.qty);
      });
    });
    var rows = Object.keys(items).map(function (k) { var e = items[k]; e.margin = e.cents - e.cost; e.pct = e.cents > 0 ? Math.round((e.cents - e.cost) / e.cents * 1000) / 10 : 0; return e; }).sort(function (a, b) { return b.margin - a.margin; });
    return { from: from, to: to, orders: n, sales: sales, vat: vat, cogs: cogs, margin: sales - cogs, pct: sales > 0 ? Math.round((sales - cogs) / sales * 1000) / 10 : 0, estimated: est, rows: rows, noCost: Object.keys(noCost).map(function (k) { return { name: k.split('|')[0], opt: k.slice(k.indexOf('|') + 1), n: noCost[k] }; }) };
  }

  /* ---------- X-read: the report so far, without closing the shift ---------- */
  function xread(blind) {
    var E = env(), S = E.S, cur = S.current(); if (!cur) return null;
    var r = S.report(cur, {}), it = itemsSold(S.phDate(cur.openedAt), S.phDate(Date.now()), { shift: cur.no }), items = 0;
    it.rows.forEach(function (x) { items += x.qty; });
    var x = { no: r.no, store: r.store, pos: r.pos, openedAt: r.openedAt, openedBy: r.openedBy, at: Date.now(), orders: r.orders, items: items, gross: r.gross, corrected: r.corrected, discounts: r.discounts, net: r.net, ewallet: r.ewallet, blind: !!blind, itemRows: it.rows };
    var disc = 0; S.salesOf(cur.no).forEach(function (s) { if (!s.cor && num(s.disc) > 0) disc++; }); x.discountCount = disc;
    x.byMethod = (r.byMethod || []).filter(function (m) { return !blind || !/^cash$/i.test(String(m.id)) && !/^cash$/i.test(String(m.name)); });
    if (!blind) { x.startCash = r.startCash; x.cash = r.cash; x.cashPayments = r.cashPayments; x.paidOut = r.paidOut; x.expected = r.expected; }
    return x;
  }
  function xReadSlip(p, x) {
    var S = env().S, N = function (v) { return Number(v).toFixed(2); };
    p.header('X-READ');
    p.center('Shift not closed. Not a final report.');
    p.text('Shift number: ' + x.no); p.text('POS: ' + x.pos); p.row('Shift opened', S.fmtDT(x.openedAt)); if (x.openedBy) p.text('  By: ' + x.openedBy, { indent: '      ' });
    p.row('Report time', S.fmtDT(x.at));
    p.rule(); p.center('Sales so far'); p.rule();
    p.row('Orders', String(x.orders)); p.row('Items sold', String(x.items)); p.row('Gross sales', N(x.gross), { b: true });
    p.row('Corrected orders', N(x.corrected)); p.row('Discounts', N(x.discounts)); p.row('Orders with a discount', String(x.discountCount)); p.row('Net sales', N(x.net), { b: true });
    p.row('E-wallet', N(x.ewallet));
    if (x.byMethod.length) { p.rule(); p.center('By payment method'); p.rule(); x.byMethod.forEach(function (m) { p.row(m.name, N(m.amt)); }); }
    if (!x.blind) { p.rule(); p.center('Cash drawer so far'); p.rule(); p.row('Starting cash', N(x.startCash)); p.row('Cash payments', N(x.cashPayments)); p.row('Paid out (expenses)', N(x.paidOut)); p.row('Expected cash now', N(x.expected), { b: true }); }
    p.rule(); p.center('Items sold'); p.rule();
    x.itemRows.forEach(function (i) { p.row(i.name, String(i.qty)); i.sizes.forEach(function (z) { if (z.opt && i.sizes.length > 1) p.text('  ' + z.opt + ' x ' + z.qty, { indent: '    ' }); }); });
    p.rule(); p.center('X-READ: the shift is still open');
  }

  /* ---------- CSV ---------- */
  function cell(v) { v = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function csv(rows) { return rows.map(function (r) { return r.map(cell).join(','); }).join('\r\n'); }
  function P(c) { return env().M.fromC(c).toFixed(2); }
  function itemsCsv(r) { var out = [['Item', 'Size', 'Quantity', 'Sales']]; r.rows.forEach(function (e) { out.push([e.name, 'All sizes', e.qty, P(e.cents)]); e.sizes.forEach(function (z) { if (e.sizes.length > 1 || z.opt) out.push([e.name, z.opt || 'Regular', z.qty, P(z.cents)]); }); }); out.push(['Total', '', r.totalQty, P(r.totalCents)]); return csv(out); }
  function taxCsv(t) {
    var out = [['Date', 'First receipt', 'Last receipt', 'Orders', 'Gross sales', 'Senior discount', 'PWD discount', 'Other discounts', 'Net sales', 'VAT-exempt sales', 'VATable sales', 'VAT', 'Deleted orders', 'Corrected orders']];
    t.rows.forEach(function (d) { out.push([d.date, d.first, d.last, d.orders, P(d.gross), P(d.senior), P(d.pwd), P(d.other), P(d.net), P(d.exempt), P(d.vatable), P(d.vat), d.deleted, d.corrected]); });
    var z = t.total; out.push(['Total', '', '', z.orders, P(z.gross), P(z.senior), P(z.pwd), P(z.other), P(z.net), P(z.exempt), P(z.vatable), P(z.vat), z.deleted, z.corrected]); return csv(out);
  }
  function discountCsv(r) {
    var out = [['Type', 'Count/Name', 'Amount']]; r.byType.forEach(function (x) { out.push(['Discount type', x.name, P(x.cents)]); }); r.byEmp.forEach(function (x) { out.push(['Employee', x.name, P(x.cents)]); });
    out.push([]); out.push(['Date', 'Receipt', 'Employee', 'Discount', 'Amount']); r.list.forEach(function (x) { out.push([x.date, x.rno, x.emp, x.type, P(x.cents)]); });
    out.push([]); out.push(['Deleted orders: date', 'Receipt', 'Amount', 'By', 'Reason', 'Manager PIN']); r.deleted.forEach(function (x) { out.push([x.date, x.rno, P(x.cents), x.by, x.why, x.mgr ? 'yes' : 'no']); });
    out.push([]); out.push(['Corrected orders: date', 'Receipt', 'Amount', 'Employee']); r.corrected.forEach(function (x) { out.push([x.date, x.rno, P(x.cents), x.emp]); }); return csv(out);
  }
  function marginCsv(m) {
    var out = [['Item', 'Quantity', 'Sales', 'Cost (today\'s recipe)', 'Margin', 'Margin %', 'Sold with no cost']]; m.rows.forEach(function (e) { out.push([e.name, e.qty, P(e.cents), P(e.cost), P(e.margin), e.pct, e.missing]); });
    out.push([]); out.push(['Summary', 'Sales without VAT', P(m.sales), 'Cost of goods', P(m.cogs), 'Margin', P(m.margin), m.pct + '%']); return csv(out);
  }

  window.MBReports = { ordersIn: ordersIn, itemsSold: itemsSold, taxReport: taxReport, discountReport: discountReport, margin: margin, xread: xread, xReadSlip: xReadSlip, csv: csv, itemsCsv: itemsCsv, taxCsv: taxCsv, discountCsv: discountCsv, marginCsv: marginCsv, lineCents: lineCents, discountParts: discountParts };
})();
