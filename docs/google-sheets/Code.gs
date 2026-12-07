/* Marina Bay's Cafe: receives orders from the cafe app and writes them to this sheet.
   One row per item. An order that is sent again replaces its old rows. Deleted orders are marked, not removed.
   Setup: see README.md in this folder. */

var SHEET_NAME = 'Orders';          // the tab that receives the orders
var ID_COLUMN = 1;                  // column A holds the order ID
var STATUS_HEADER = 'Status';

function doGet() {
  return json_({ ok: true, message: "Marina Bay's Cafe order export is running." });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return json_({ ok: false, error: 'The sheet is busy. Try again.' });
  try {
    var body = JSON.parse(e.postData.contents);
    var token = PropertiesService.getScriptProperties().getProperty('TOKEN');
    if (!token) return json_({ ok: false, error: 'The secret code is not set in the script yet (Project Settings, Script properties, TOKEN).' });
    if (body.token !== token) return json_({ ok: false, error: 'Wrong secret code.' });

    var sheet = getSheet_();
    if (body.action === 'ping') {
      return json_({ ok: true, name: SpreadsheetApp.getActiveSpreadsheet().getName(), orders: Math.max(0, sheet.getLastRow() - 1) });
    }
    if (body.action !== 'orders') return json_({ ok: false, error: 'Unknown request.' });

    var header = body.header || [];
    if (sheet.getLastRow() === 0 && header.length) {
      sheet.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
    var width = Math.max(sheet.getLastColumn(), header.length);
    var orders = body.orders || [], deleted = body.deleted || [];

    // 1. take out the old rows of every order that is being sent again (from the bottom up, so row numbers stay right)
    var ids = {};
    orders.forEach(function (o) { ids[o.id] = true; });
    var last = sheet.getLastRow(), colA = last > 1 ? sheet.getRange(2, ID_COLUMN, last - 1, 1).getValues() : [];
    var drop = [];
    for (var i = 0; i < colA.length; i++) { if (ids[colA[i][0]]) drop.push(i + 2); }
    for (var k = drop.length - 1; k >= 0; k--) {
      var end = drop[k], start = end;
      while (k > 0 && drop[k - 1] === start - 1) { start = drop[--k]; }
      sheet.deleteRows(start, end - start + 1);
    }

    // 2. add the new rows at the bottom
    var rows = [];
    orders.forEach(function (o) {
      (o.rows || []).forEach(function (r) { var x = r.slice(0, width); while (x.length < width) x.push(''); rows.push(x); });
    });
    if (rows.length) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, width).setValues(rows);

    // 3. mark deleted orders (the rows stay for the record)
    if (deleted.length) {
      var hdr = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0], sc = hdr.indexOf(STATUS_HEADER) + 1;
      var del = {}; deleted.forEach(function (id) { del[id] = true; });
      var n = sheet.getLastRow();
      if (sc > 0 && n > 1) {
        var a = sheet.getRange(2, ID_COLUMN, n - 1, 1).getValues(), st = sheet.getRange(2, sc, n - 1, 1).getValues(), changed = false;
        for (var j = 0; j < a.length; j++) { if (del[a[j][0]] && st[j][0] !== 'Deleted') { st[j][0] = 'Deleted'; changed = true; } }
        if (changed) sheet.getRange(2, sc, n - 1, 1).setValues(st);
      }
    }
    return json_({ ok: true, orders: orders.length, deleted: deleted.length });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function getSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
}
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
