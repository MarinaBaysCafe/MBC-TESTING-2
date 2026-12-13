/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved.
   Privacy notice, terms and refund policy, in plain language (Phase 3).
   The texts below are DRAFTS so the app has something to show. They are not legal advice: edit them in Settings (Policies) and have the privacy
   notice and the refund policy checked before you rely on them. Your own text is kept in the settings (config.policies); an empty box means the draft.
   needsNotice() says whether the privacy notice still has to be shown on this phone (once per phone, and again after the notice is edited). */
(function () {
  var SEEN = 'marinabays_privacy_seen_v1';
  var DRAFT = {
    privacy: "Your privacy at Marina Bay's Cafe\n\nWhat we keep: the name you give us for your order, and what you ordered.\n\nWhy: so we can call you when your order is ready, and so we can find your order if you ask us about it.\n\nWho can see it: only the staff of the cafe.\n\nHow long: we keep sales records for as long as we need them for our books and as the law asks. We do not sell your name or share it for advertising.\n\nYour rights: you can ask to see what we have about you, ask us to correct it, or ask us to remove your name from your orders. We will take your name off the order and keep the sale itself, because we still need it for our books. Ask any staff member and they will tell the manager.\n\nYou do not have to give a name. If you prefer not to, we will use a number.",
    terms: "Terms of sale\n\nPrices are in Philippine pesos and include VAT where VAT applies.\n\nPlease check your order before you pay. Tell us right away if something is wrong.\n\nWe may refuse or stop a sale if the payment cannot be completed.\n\nDiscounts for Senior Citizens and persons with disability need a valid ID, as the law requires.\n\nWe may change prices and the menu. The price shown when you order is the price you pay.",
    refund: "Refunds and changes\n\nIf your drink or food is wrong or not as ordered, tell us right away and we will make it again.\n\nIf we cannot fix it, the manager may return your payment. Refunds are decided by the manager on duty, and are given the same way you paid where we can.\n\nPlease keep your receipt. We may ask to see it.\n\nWe cannot take back food or drinks that were made correctly and already served."
  };
  function cfg() { try { var c = window.MBConfig && window.MBConfig.get ? window.MBConfig.get() : null; if (c && c.policies) return c.policies; } catch (e) {} try { var o = JSON.parse(localStorage.getItem('marinabays_config_v1')); if (o && o.policies) return o.policies; } catch (e) {} return {}; }
  function get(kind) { var t = cfg()[kind]; return typeof t === 'string' && t.trim() ? t : (DRAFT[kind] || ''); }
  function isCustom(kind) { var t = cfg()[kind]; return typeof t === 'string' && !!t.trim(); }
  function version() { var v = Number(cfg().v); return isFinite(v) && v > 0 ? Math.floor(v) : 1; }
  function needsNotice() { try { return Number(localStorage.getItem(SEEN)) !== version(); } catch (e) { return true; } }
  function markSeen() { try { localStorage.setItem(SEEN, String(version())); return true; } catch (e) { return false; } }
  function save(map) {
    var C = window.MBConfig; if (!C) return false; var c = C.get(); c.policies = c.policies || {};
    ['privacy', 'terms', 'refund'].forEach(function (k) { if (typeof map[k] === 'string') { var t = map[k].replace(/\r/g, '').slice(0, 6000); c.policies[k] = t.trim() === DRAFT[k].trim() ? '' : t; } });
    c.policies.v = version() + 1; return C.save();
  }
  window.MBPolicies = { DRAFT: DRAFT, get: get, isCustom: isCustom, version: version, needsNotice: needsNotice, markSeen: markSeen, save: save, SEEN_KEY: SEEN };
})();
