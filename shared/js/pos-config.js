/* Editable app settings: payment methods, discount presets, inventory units, auto-print, beeper and table numbers.
   Defaults match the old hard-coded behavior. Stored under CFG_KEY. */
(function () {
  var KEY = 'marinabays_config_v1';
  function range(n) { var a = []; for (var i = 1; i <= n; i++) a.push(i); return a; }
  // whole numbers 1 to 999, no repeats, smallest first
  function cleanNums(a) {
    var seen = {}, out = [];
    (Array.isArray(a) ? a : []).forEach(function (x) { var n = Math.floor(Number(x)); if (isFinite(n) && n >= 1 && n <= 999 && !seen[n]) { seen[n] = 1; out.push(n); } });
    return out.sort(function (a, b) { return a - b; });
  }
  function defaults() {
    return {
      tags: { ask: true, beeper: [], table: [] },     // the beeper and table pop-up when charging
      autoPrint: true,
      vatRegistered: false,     // VAT-registered: PWD and Senior discounts come off the VAT-free price, and sale receipts show a VAT line
      vatPct: 12,
      methods: [{ id: 'cash', name: 'Cash', cash: true }],
      discounts: [],
      units: [],
      policies: { privacy: '', terms: '', refund: '', v: 1 },     // your own policy texts (empty = the draft in policies.js) and a number that goes up each time they are edited
      stock: { waste: [], adj: [], min: {} },     // reason codes for waste and adjustments (empty = the built in list) and the low stock limit of each stock item (see stock.js)
      discRules: { stack: false, limitPct: 0 }   // stack: several discounts may be added up. limitPct: a manual discount above this percent needs the PIN (0 = always)
    };
  }
  function load() {
    var d = defaults();
    try {
      var v = JSON.parse(localStorage.getItem(KEY));
      if (v) {
        if (typeof v.autoPrint === 'boolean') d.autoPrint = v.autoPrint;
        if (typeof v.vatRegistered === 'boolean') d.vatRegistered = v.vatRegistered;
        var vp = Number(v.vatPct); if (isFinite(vp) && vp > 0 && vp < 100) d.vatPct = vp;
        if (v.tags && typeof v.tags === 'object') {
          if (typeof v.tags.ask === 'boolean') d.tags.ask = v.tags.ask;
          if (Array.isArray(v.tags.beeper)) d.tags.beeper = cleanNums(v.tags.beeper);
          if (Array.isArray(v.tags.table)) d.tags.table = cleanNums(v.tags.table);
        }
        ['methods', 'discounts', 'units'].forEach(function (k) { if (Array.isArray(v[k]) && v[k].length) d[k] = v[k]; });
        if (v.policies && typeof v.policies === 'object') {
          ['privacy', 'terms', 'refund'].forEach(function (k) { if (typeof v.policies[k] === 'string') d.policies[k] = v.policies[k].slice(0, 6000); });
          var pv = Math.floor(Number(v.policies.v)); if (isFinite(pv) && pv > 0) d.policies.v = pv;
        }
        if (v.stock && typeof v.stock === 'object') {
          ['waste', 'adj'].forEach(function (k) { if (Array.isArray(v.stock[k])) d.stock[k] = v.stock[k].map(function (x) { return String(x == null ? '' : x).trim().slice(0, 40); }).filter(Boolean).slice(0, 30); });
          if (v.stock.min && typeof v.stock.min === 'object' && !Array.isArray(v.stock.min)) Object.keys(v.stock.min).forEach(function (k) { var n = Number(v.stock.min[k]); if (isFinite(n) && n > 0) d.stock.min[k] = n; });
        }
        if (v.discRules && typeof v.discRules === 'object') {
          if (typeof v.discRules.stack === 'boolean') d.discRules.stack = v.discRules.stack;
          var lp = Number(v.discRules.limitPct); if (isFinite(lp) && lp >= 0 && lp <= 100) d.discRules.limitPct = lp;
        }
      }
    } catch (e) {}
    if (!d.methods.some(function (m) { return m.id === 'cash'; })) d.methods.unshift(defaults().methods[0]);
    return d;
  }
  var cfg = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); return true; } catch (e) { return false; } }
  // add or take away one beeper / table number. kind: 'beeper' or 'table'. Returns true when the list changed.
  function tagAdd(kind, n) {
    n = Math.floor(Number(n)); if (!(kind === 'beeper' || kind === 'table') || !isFinite(n) || n < 1 || n > 999) return false;
    var l = cfg.tags[kind]; if (l.indexOf(n) !== -1) return false;
    l.push(n); l.sort(function (a, b) { return a - b; }); return true;
  }
  function tagRemove(kind, n) {
    if (!(kind === 'beeper' || kind === 'table')) return false;
    var l = cfg.tags[kind], i = l.indexOf(Number(n)); if (i === -1) return false; l.splice(i, 1); return true;
  }
  function uid(p) { return p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); }
  /* Safe reset: only settings, never sales, shifts, menu, inventory or recipes.
     A backup copy of the current settings is kept under KEY+'_backup' so it can be undone. */
  function resetSettings() {
    try { localStorage.setItem(KEY + '_backup', JSON.stringify(cfg)); } catch (e) {}
    cfg = defaults(); return save();
  }
  function undoReset() {
    try { var b = JSON.parse(localStorage.getItem(KEY + '_backup')); if (b) { cfg = b; return save(); } } catch (e) {}
    return false;
  }
  window.MBConfig = { get: function () { return cfg; }, save: save, uid: uid, tagAdd: tagAdd, tagRemove: tagRemove, defaults: defaults, resetSettings: resetSettings, undoReset: undoReset,
    hasBackup: function () { return !!localStorage.getItem(KEY + '_backup'); } };
})();
