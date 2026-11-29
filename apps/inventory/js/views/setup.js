/** Setup: opening count (first CI) with its own date, item lists, appearance, backup. */
import { SHEETS, SHEET_BY_ID } from "../config.js";
import { esc, segmented, focusNext } from "../lib/dom.js";
import { cleanQty, parseQty } from "../lib/num.js";
import { fmtShort, shiftDay, todayKey, isKey } from "../lib/dates.js";
import { downloadBlob } from "../export/download.js";

export function createSetupView(ctx) {
  const { state, ledger, actions, store, els } = ctx;
  let dirty = false;

  const sheet = () => state.setupSheet;
  const inputs = () => [...els.body.querySelectorAll("[data-open]")];

  function openingCard(s, d) {
    const meta = SHEET_BY_ID[s];
    let filled = 0;
    const secs = ledger.sections(s).map((sec) => {
      const rows = sec.items.map((it) => {
        const b = ledger.row(d, s, it).b ?? "";
        if (b !== "") filled++;
        const os = b !== "" && parseQty(b) === 0;
        return `<label class="inv-open ${os ? "is-os" : ""}"><span class="inv-open__n">${esc(it)}</span><span class="inv-open__tag">OS</span>
          <input class="inv-in" data-open="${esc(it)}" inputmode="decimal" autocomplete="off" enterkeyhint="next" placeholder="—" value="${esc(b)}"></label>`;
      });
      return `<h3 class="inv-sec__t">${esc(sec.t)}</h3>${rows.join("")}`;
    });
    const later = ledger.sheetDays(s).some((k) => k > d);
    return `<section class="inv-card">
      <h2>Opening count</h2>
      <p class="inv-help">The closing count (CI) from your last paper sheet. The day after this date starts with these numbers as its OI, and OI is locked from then on. Type <b>0</b> or <b>OS</b> for out of stock.</p>
      <label class="inv-field"><span>CI of</span><input class="inv-input" type="date" id="inv-open-date" value="${esc(d)}" max="${esc(todayKey())}"></label>
      <p class="inv-help inv-help--sm">${esc(fmtShort(d))}. The ${esc(meta.name)} count for ${esc(fmtShort(shiftDay(d, 1)))} will start from this.${later ? " Days after it will recalculate." : ""}</p>
      <p class="inv-help inv-help--sm inv-open-count-gap" data-open-count>${filled} of ${ledger.items(s).length} filled</p>
      ${secs.join("")}
    </section>
    <div class="inv-actionbar">
      <button type="button" class="inv-btn" data-act="save-open">Save opening count</button>
      <button type="button" class="inv-btn inv-btn--ghost" data-act="clear-open">Clear</button>
    </div>`;
  }

  function mount() {
    const s = sheet();
    if (!state.setupDate || !isKey(state.setupDate)) state.setupDate = ledger.latestBaseline(s) || shiftDay(todayKey(), -1);
    dirty = false;
    els.bar.innerHTML = "";
    els.controls.innerHTML = segmented(SHEETS.map((x) => ({ value: x.id, label: x.name })), s, "setup-sheet", "Sheet");
    const theme = store.data.settings.theme;
    els.body.innerHTML = `
      ${openingCard(s, state.setupDate)}
      <details class="inv-card inv-fold"><summary>Item list for ${esc(SHEET_BY_ID[s].name)}</summary>
        <p class="inv-help">One item per line. A line that starts with # is a section. Renaming an item starts it fresh, its old counts stay under the old name.</p>
        <textarea class="inv-input inv-ta" id="inv-ta" spellcheck="false">${esc(store.data.sheets[s])}</textarea>
        <div class="inv-actions"><button type="button" class="inv-btn" data-act="save-list">Save list</button>
        <button type="button" class="inv-btn inv-btn--ghost" data-act="reset-list">Reset to paper list</button></div>
      </details>
      <details class="inv-card inv-fold"><summary>Appearance and backup</summary>
        <p class="inv-help">Theme</p>
        ${segmented([{ value: "auto", label: "Auto" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }], theme, "theme-set", "Theme")}
        <p class="inv-help inv-help--top">These counts are saved with the rest of the cafe data. They are included in the full backup (Backup and reset on the home page) and shared between phones when sync is on. The buttons below save or replace only the inventory.</p>
        <div class="inv-actions"><button type="button" class="inv-btn inv-btn--ghost" data-act="backup">Save inventory backup</button>
        <label class="inv-btn inv-btn--ghost">Restore inventory backup<input type="file" id="inv-restore" accept=".json,application/json" hidden></label></div>
      </details>`;
  }

  const canLeave = () => !dirty || confirm("You have unsaved opening counts. Leave without saving?");

  function onClick(e) {
    const seg = e.target.closest("[data-setup-sheet],[data-theme-set]");
    if (seg?.dataset.setupSheet) {
      if (!canLeave()) return;
      state.setupSheet = seg.dataset.setupSheet;
      state.setupDate = null;
      return mount();
    }
    if (seg?.dataset.themeSet) {
      actions.setTheme(seg.dataset.themeSet);
      ctx.applyTheme();
      els.body.querySelectorAll("[data-theme-set]").forEach((b) => b.setAttribute("aria-pressed", b === seg));
      return;
    }
    const t = e.target.closest("[data-act]");
    if (!t) return;
    const s = sheet(), d = state.setupDate;
    switch (t.dataset.act) {
      case "save-open": {
        const values = {};
        inputs().forEach((i) => (values[i.dataset.open] = i.value));
        inputs().forEach((i) => i.classList.remove("is-bad"));
        const r = actions.saveOpening(s, d, values);
        if (r.invalid.length) {
          inputs().filter((i) => r.invalid.includes(i.dataset.open)).forEach((i) => i.classList.add("is-bad"));
          els.body.querySelector(".inv-in.is-bad")?.focus();
          return ctx.toast(`${r.invalid.length} entries are not numbers. Nothing was saved.`);
        }
        dirty = false;
        ctx.toast(`Saved ${r.saved} counts. ${SHEET_BY_ID[s].name} starts from them on ${fmtShort(shiftDay(d, 1))}.`);
        break;
      }
      case "clear-open":
        if (!confirm(`Remove the ${SHEET_BY_ID[s].name} opening count for ${fmtShort(d)}?`)) return;
        actions.clearOpening(s, d);
        mount();
        ctx.toast("Opening count cleared.");
        break;
      case "save-list": {
        if (dirty && !confirm("Saving the list reloads the opening count form and drops unsaved numbers. Continue?")) return;
        const r = actions.saveList(s, els.body.querySelector("#inv-ta").value);
        mount();
        ctx.toast(r.dupes.length ? `Saved ${r.count} items. Repeated names share one row: ${r.dupes.slice(0, 3).join(", ")}` : `Saved ${r.count} items.`);
        break;
      }
      case "reset-list":
        if (!confirm("Replace this list with the paper list?")) return;
        els.body.querySelector("#inv-ta").value = actions.paperList(s);
        ctx.toast("Paper list loaded. Press Save list to keep it.");
        break;
      case "backup":
        downloadBlob(`marina-bays-inventory-${todayKey()}.json`, new Blob([store.exportJSON()], { type: "application/json" }));
        break;
    }
  }

  function onInput(e) {
    const el = e.target;
    if (!el.dataset.open) return;
    const v = cleanQty(el.value, { allowOS: true });
    if (v !== el.value) el.value = v;
    el.classList.remove("is-bad");
    el.closest(".inv-open").classList.toggle("is-os", v !== "" && parseQty(v) === 0);
    dirty = true;
    const n = inputs().filter((i) => i.value.trim() !== "").length;
    els.body.querySelector("[data-open-count]").textContent = `${n} of ${inputs().length} filled`;
  }

  function onChange(e) {
    const el = e.target;
    if (el.id === "inv-open-date") {
      if (!el.value) return;
      if (!canLeave()) {
        el.value = state.setupDate;
        return;
      }
      state.setupDate = el.value;
      mount();
    } else if (el.id === "inv-restore" && el.files[0]) {
      const fr = new FileReader();
      fr.onload = () => {
        if (!confirm("Replace all inventory counts and item lists with this file? Other phones get it too when sync is on.")) return;
        try {
          actions.restore(fr.result);
          ctx.applyTheme();
          mount();
          ctx.toast("Backup restored.");
        } catch {
          ctx.toast("That file is not a valid backup.");
        }
      };
      fr.readAsText(el.files[0]);
    }
  }

  function onKeydown(e) {
    if (e.key === "Enter" && e.target.dataset.open !== undefined) {
      e.preventDefault();
      focusNext(els.body, e.target, "input[data-open]");
    }
  }

  return { mount, onClick, onInput, onChange, onKeydown, canLeave };
}
