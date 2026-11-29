import { mountInventoryApp } from "./app.js";
import { STORAGE_KEY } from "./config.js";

// Before the app starts: copy the standalone app's data in once (if any), and make sure the cups and lids
// of recently closed shifts are on the sheet (covers a shift closed on another phone, or a merge that lost them).
const D = window.MBDailyInv;
try {
  D?.adoptLegacy();
  D?.syncRecent();
} catch {
  /* the sheet still opens */
}

const q = new URLSearchParams(location.search);
const tab = q.get("tab");
mountInventoryApp(document.getElementById("app"), {
  storageKey: STORAGE_KEY,
  logoSrc: "../../shared/icons/logo-64.png",
  homeHref: "../home/",
  initialDate: q.get("date") || undefined,
  initialTab: ["bar", "kitchen", "stock", "out", "set"].includes(tab) ? tab : undefined,
});
