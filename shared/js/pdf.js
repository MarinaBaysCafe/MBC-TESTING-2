/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved.
   A small PDF maker for report tables. Plain JavaScript, no library, no internet: it works offline on a phone.
   Text only (the built in Helvetica fonts, WinAnsi), A4 (portrait, or landscape with landscape: true), a title, and any number of sections with a heading, a table and a note.
   MBPdf.make({ title, subtitle, sections: [{ heading, headers: [...], rows: [[...]], widths: [pt, ...], align: ['l','r',...], note }] }) returns a Uint8Array.
   MBPdf.save(name, doc) makes it and downloads it. The peso sign is written as "PHP" because the built in fonts have no peso sign. */
(function () {
  var MX = 40, TOP = 56, BOT = 56;
  var AW = { 32: 278, 33: 278, 34: 355, 35: 556, 36: 556, 37: 889, 38: 667, 39: 191, 40: 333, 41: 333, 42: 389, 43: 584, 44: 278, 45: 333, 46: 278, 47: 278, 58: 278, 59: 278, 60: 584, 61: 584, 62: 584, 63: 556, 64: 1015,
    65: 667, 66: 667, 67: 722, 68: 722, 69: 667, 70: 611, 71: 778, 72: 722, 73: 278, 74: 500, 75: 667, 76: 556, 77: 833, 78: 722, 79: 778, 80: 667, 81: 778, 82: 722, 83: 667, 84: 611, 85: 722, 86: 667, 87: 944, 88: 667, 89: 667, 90: 611,
    91: 278, 92: 278, 93: 278, 94: 469, 95: 556, 96: 333, 97: 556, 98: 556, 99: 500, 100: 556, 101: 556, 102: 278, 103: 556, 104: 556, 105: 222, 106: 222, 107: 500, 108: 222, 109: 833, 110: 556, 111: 556, 112: 556, 113: 556, 114: 333, 115: 500, 116: 278, 117: 556, 118: 500, 119: 722, 120: 500, 121: 500, 122: 500, 123: 334, 124: 260, 125: 334, 126: 584 };
  for (var d = 48; d <= 57; d++) AW[d] = 556;
  // text to the single byte characters the PDF font can show
  function clean(s) {
    s = String(s == null ? '' : s).replace(/\u20B1/g, 'PHP ').replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...').replace(/\u2192/g, '->').replace(/[\r\n\t]+/g, ' ');
    var o = ''; for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); o += (c >= 32 && c <= 126) || (c >= 161 && c <= 255) ? s.charAt(i) : (c < 32 ? ' ' : '?'); }
    return o;
  }
  function esc(s) { var o = ''; for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i), ch = s.charAt(i); o += ch === '\\' || ch === '(' || ch === ')' ? '\\' + ch : (c > 126 ? '\\' + ('00' + c.toString(8)).slice(-3) : ch); } return o; }
  function tw(s, size, bold) { var t = 0; for (var i = 0; i < s.length; i++) t += (AW[s.charCodeAt(i)] || 556); return t * size / 1000 * (bold ? 1.07 : 1); }
  function fit(s, width, size, bold) { s = clean(s); if (tw(s, size, bold) <= width) return s; while (s.length > 1 && tw(s + '...', size, bold) > width) s = s.slice(0, -1); return s + '...'; }
  function f2(n) { return (Math.round(n * 100) / 100).toString(); }

  function make(doc) {
    doc = doc || {}; var W = doc.landscape ? 842 : 595, H = doc.landscape ? 595 : 842, pages = [], ops, y;
    function newPage() { ops = []; pages.push(ops); y = H - TOP; }
    function text(x, yy, s, size, bold, right, width) { s = fit(s, width || 9999, size, bold); var xx = right ? x - tw(s, size, bold) : x; ops.push('BT /' + (bold ? 'F2' : 'F1') + ' ' + size + ' Tf ' + f2(xx) + ' ' + f2(yy) + ' Td (' + esc(s) + ') Tj ET'); }
    function line(x1, y1, x2, y2, w) { ops.push((w || 0.5) + ' w ' + f2(x1) + ' ' + f2(y1) + ' m ' + f2(x2) + ' ' + f2(y2) + ' l S'); }
    newPage();
    text(MX, y, doc.title || 'Report', 16, true); y -= 15;
    if (doc.subtitle) { text(MX, y, doc.subtitle, 9, false); y -= 12; }
    y -= 8;
    (doc.sections || []).forEach(function (sec) {
      var cols = (sec.headers || []).length, widths = sec.widths && sec.widths.length === cols ? sec.widths.slice() : [], align = sec.align || [];
      if (!widths.length) for (var i = 0; i < cols; i++) widths.push((W - 2 * MX) / Math.max(cols, 1));
      var total = widths.reduce(function (a, b) { return a + b; }, 0), k = total > W - 2 * MX ? (W - 2 * MX) / total : 1; widths = widths.map(function (w) { return w * k; });
      function header() {
        var x = MX; (sec.headers || []).forEach(function (h, i) { var r = align[i] === 'r'; text(r ? x + widths[i] - 4 : x + 2, y, h, 8.5, true, r, widths[i] - 6); x += widths[i]; });
        y -= 3; line(MX, y, MX + widths.reduce(function (a, b) { return a + b; }, 0), y, 0.8); y -= 11;
      }
      if (y < BOT + 70) newPage();
      if (sec.heading) { text(MX, y, sec.heading, 11, true); y -= 14; }
      if (cols) header();
      (sec.rows || []).forEach(function (row) {
        if (y < BOT + 12) { newPage(); if (cols) header(); }
        var x = MX, bold = row && row.bold; var cells = row && row.cells ? row.cells : row;
        (cells || []).forEach(function (c, i) { var r = align[i] === 'r'; text(r ? x + widths[i] - 4 : x + 2, y, c, 8.5, !!bold, r, widths[i] - 6); x += widths[i]; });
        y -= 3; line(MX, y, MX + widths.reduce(function (a, b) { return a + b; }, 0), y, 0.25); y -= 9.5;
      });
      if (!(sec.rows || []).length) { text(MX + 2, y, 'Nothing to show for this period.', 8.5, false); y -= 12; }
      if (sec.note) { y -= 2; text(MX, y, sec.note, 8, false); y -= 11; }
      y -= 10;
    });
    // footer with the page number on every page
    var stamp = clean(doc.footer || "Marina Bay's Cafe");
    pages.forEach(function (p, i) { ops = p; text(MX, 30, stamp, 8, false); text(W - MX, 30, 'Page ' + (i + 1) + ' of ' + pages.length, 8, false, true); });

    // the file: objects, then the cross reference table with the byte position of every object
    var objs = [], n = 4 + pages.length * 2;      // 1 catalog, 2 pages, 3 and 4 fonts, then page and content for each page
    objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    var kids = []; for (var i = 0; i < pages.length; i++) kids.push((5 + i * 2) + ' 0 R');
    objs[2] = '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + pages.length + ' >>';
    objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    pages.forEach(function (p, i) {
      var body = p.join('\n'), pid = 5 + i * 2, cid = pid + 1;
      objs[pid] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + cid + ' 0 R >>';
      objs[cid] = '<< /Length ' + body.length + ' >>\nstream\n' + body + '\nendstream';
    });
    var info = n + 1; objs[info] = '<< /Title (' + esc(clean(doc.title || 'Report')) + ') /Producer (Marina Bay\'s Cafe) >>';
    var out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', pos = [];
    for (var o = 1; o <= info; o++) { pos[o] = out.length; out += o + ' 0 obj\n' + objs[o] + '\nendobj\n'; }
    var xr = out.length; out += 'xref\n0 ' + (info + 1) + '\n0000000000 65535 f \n';
    for (o = 1; o <= info; o++) out += ('0000000000' + pos[o]).slice(-10) + ' 00000 n \n';
    out += 'trailer\n<< /Size ' + (info + 1) + ' /Root 1 0 R /Info ' + info + ' 0 R >>\nstartxref\n' + xr + '\n%%EOF\n';
    var bytes = new Uint8Array(out.length); for (i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
    return bytes;
  }
  function save(name, doc) { var b = make(doc); window.MBData.download(name, b, 'application/pdf'); return b; }
  window.MBPdf = { make: make, save: save, clean: clean };
})();
