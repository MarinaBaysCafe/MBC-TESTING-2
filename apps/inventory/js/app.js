/**
 * Entry point for embedding:
 *
 *   import { mountInventoryApp } from "./inventory/js/app.js";
 *   const app = mountInventoryApp(document.getElementById("inventory"), { storageKey: "myapp_inventory" });
 *
 * Options: store (bring your own), storageKey, logoSrc, initialTab, initialDate ("YYYY-MM-DD"),
 * homeHref (the logo and a Home button go there).
 * Everything is scoped to `root` (class prefix inv-, CSS vars --inv-*). No globals.
 */
import { STORAGE_KEY, TABS, SHEET_BY_ID } from "./config.js";
import { SEED } from "./data/seed.js";
import { createStore } from "./core/store.js";
import { createLedger } from "./core/ledger.js";
import { createActions } from "./core/actions.js";
import { icon, esc } from "./lib/dom.js";
import { isKey, shiftDay, todayKey } from "./lib/dates.js";
import { createCountView } from "./views/count.js";
import { createOutputView } from "./views/output.js";
import { createSetupView } from "./views/setup.js";

const SUBTITLE = { out: "Output", set: "Setup" };

export function mountInventoryApp(root, options = {}) {
  const store = options.store || createStore({ key: options.storageKey || STORAGE_KEY, seed: SEED });
  const ledger = createLedger(store);
  const actions = createActions(store, ledger, SEED);
  const logo = options.logoSrc || new URL("../assets/logo-64.png", import.meta.url).href;

  const logoImg = `<img class="inv-logo" src="${esc(logo)}" alt="" width="36" height="36">`;
  root.classList.add("inv-app");
  root.innerHTML = `
    <header class="inv-top"><div class="inv-top__in">
      <div class="inv-brand">${options.homeHref ? `<a class="inv-homelink" href="${esc(options.homeHref)}" aria-label="Home">${logoImg}</a>` : logoImg}
        <div class="inv-brand__txt"><div class="inv-brand__t">Marina Bay's Cafe</div><div class="inv-brand__s" data-slot="sub"></div></div>
        ${options.homeHref ? `<a class="inv-allapps" href="${esc(options.homeHref)}">Home</a>` : ""}</div>
      <div data-slot="bar"></div>
    </div></header>
    <main class="inv-main"><div class="inv-controls" data-slot="controls"></div><div data-slot="body"></div></main>
    <nav class="inv-nav" aria-label="Sections">${TABS.map((t) => `<button type="button" data-tab="${t.id}">${icon(t.icon)}<span>${t.label}</span></button>`).join("")}</nav>
    <div class="inv-toast" role="status" aria-live="polite" data-slot="toast"></div>`;

  const slot = (n) => root.querySelector(`[data-slot="${n}"]`);
  const els = { bar: slot("bar"), controls: slot("controls"), body: slot("body"), sub: slot("sub"), toast: slot("toast") };

  const state = {
    tab: options.initialTab || "bar",
    date: isKey(options.initialDate) ? options.initialDate : todayKey(),
    q: "", sec: "", f: "all",
    outSheet: "bar",
    setupSheet: "bar",
    setupDate: null,
  };

  let toastTimer;
  const ctx = {
    store, ledger, actions, state, els,
    toast(msg) {
      els.toast.textContent = msg;
      els.toast.classList.add("is-on");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => els.toast.classList.remove("is-on"), 3500);
    },
    applyTheme() {
      const t = store.data.settings.theme;
      if (t === "light" || t === "dark") root.dataset.invTheme = t;
      else delete root.dataset.invTheme;
    },
  };

  const count = createCountView(ctx);
  const views = { bar: count, kitchen: count, stock: count, out: createOutputView(ctx), set: createSetupView(ctx) };
  const view = () => views[state.tab];

  function render() {
    root.querySelectorAll("[data-tab]").forEach((b) => {
      if (b.dataset.tab === state.tab) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
    els.sub.textContent = "Inventory · " + (SUBTITLE[state.tab] || SHEET_BY_ID[state.tab].name + " count");
    view().mount();
  }

  function go(tab) {
    if (!views[tab]) return;
    const cur = view();
    if (cur.canLeave && !cur.canLeave()) return;
    state.tab = tab;
    state.q = "";
    state.sec = "";
    state.f = "all";
    state.setupDate = null;
    render();
    window.scrollTo?.(0, 0);
  }
  if (TABS.some((t) => t.id === state.tab) === false) state.tab = "bar";

  function setDate(k) {
    state.date = isKey(k) ? k : todayKey();
    render();
  }

  const onClick = (e) => {
    const tab = e.target.closest("[data-tab]");
    if (tab) return go(tab.dataset.tab);
    const goto = e.target.closest("[data-go]");
    if (goto) return go(goto.dataset.go);
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "day-prev") return setDate(shiftDay(state.date, -1));
    if (act === "day-next") return setDate(shiftDay(state.date, 1));
    if (act === "today") return setDate(todayKey());
    view().onClick?.(e);
  };
  const onChange = (e) => (e.target.id === "inv-date" ? setDate(e.target.value) : view().onChange?.(e));
  const onInput = (e) => view().onInput?.(e);
  const onKeydown = (e) => view().onKeydown?.(e);

  root.addEventListener("click", onClick);
  root.addEventListener("change", onChange);
  root.addEventListener("input", onInput);
  root.addEventListener("keydown", onKeydown);

  // Another page changed the stored data (a shift was closed and the cups and lids were put into OUT): show it right away.
  const offExternal = store.onExternal(() => {
    ctx.applyTheme();
    if (state.tab === "set") return; // Setup holds unsaved numbers; it reads fresh data when opened
    const v = view();
    if (v.refresh) v.refresh(); // count sheets: numbers change in place, typing is not interrupted
    else render();
  });
  const onShow = () => !document.hidden && store.refresh?.();
  document.addEventListener("visibilitychange", onShow);

  ctx.applyTheme();
  render();

  return {
    store,
    navigate: go,
    destroy() {
      root.removeEventListener("click", onClick);
      root.removeEventListener("change", onChange);
      root.removeEventListener("input", onInput);
      root.removeEventListener("keydown", onKeydown);
      document.removeEventListener("visibilitychange", onShow);
      offExternal();
      store.flush();
      root.innerHTML = "";
      root.classList.remove("inv-app");
    },
  };
}
