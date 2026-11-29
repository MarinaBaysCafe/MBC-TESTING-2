/** Bar / Kitchen / Stockroom counting screen. */
import { SHEET_BY_ID } from "../config.js";
import { esc, icon, focusNext } from "../lib/dom.js";
import { cleanQty, fmt, parseQty } from "../lib/num.js";
import { dateBar } from "../ui/datebar.js";

const ciText = (ci) => (ci == null ? "—" : ci === 0 ? "OS" : fmt(ci));
const oiText = (oi) => (oi == null ? "" : oi === 0 ? "OS" : fmt(oi));
const totalText = (sn) => (sn.oi == null && sn.r.i === "" ? "—" : fmt(sn.tot));

export function createCountView(ctx) {
  const { state, ledger, actions, els } = ctx;
  const sheet = () => state.tab;

  function hintHtml(it, sn) {
    const out = [];
    if (sn.bad) out.push(`<span class="inv-hint--bad">OUT is more than TOTAL. Check the count.</span>`);
    // Cups and lids: the closed shifts of this day filled OUT (row.a is what they used).
    const a = parseQty(sn.r.a);
    if (a != null) {
      out.push(
        parseQty(sn.r.u) === a
          ? `From sales: ${fmt(a)} used, set when the shift ended.`
          : `Sales used ${fmt(a)}. <button type="button" class="inv-link" data-act="use-sales">Use ${fmt(a)}</button>`
      );
    }
    if (ledger.stockMatch(sheet(), it) && sn.inn > 0) {
      out.push(
        sn.r.nl
          ? `Delivery, Stockroom not changed. <button type="button" class="inv-link" data-act="toggle-nl">Take from Stockroom</button>`
          : `Taken from Stockroom, its OUT is updated. <button type="button" class="inv-link" data-act="toggle-nl">It was a delivery</button>`
      );
    }
    return out.join(" ");
  }

  function rowHtml(it, sn) {
    const cls = ["inv-row", sn.counted && "is-done", sn.os && "is-os", sn.bad && "is-bad"].filter(Boolean).join(" ");
    const head = `<div class="inv-row__head"><h4 class="inv-row__name">${esc(it)}</h4><span class="inv-badge" data-badge ${sn.os ? "" : "hidden"}>OS</span></div>`;
    if (sn.base) {
      return `<article class="${cls} inv-row--base" data-item="${esc(it)}">${head}
        <p class="inv-basenote">Opening count <strong>${ciText(sn.ci)}</strong> from Setup.
        <button type="button" class="inv-link" data-go="set">Change</button></p></article>`;
    }
    const oi = sn.carried
      ? `<span class="inv-num inv-num--lock" data-oi title="Carried over from the last closing count">${esc(oiText(sn.oi))}</span>`
      : `<input class="inv-in" data-field="o" inputmode="decimal" autocomplete="off" enterkeyhint="next" placeholder="—" aria-label="OI for ${esc(it)}" value="${esc(sn.r.o)}">`;
    return `<article class="${cls}" data-item="${esc(it)}">${head}
      <div class="inv-cells">
        <div class="inv-cell"><span class="inv-lab">OI${sn.carried ? icon("lock", "inv-ico inv-ico--sm") : ""}</span>${oi}</div>
        <div class="inv-cell"><span class="inv-lab">IN</span><input class="inv-in" data-field="i" inputmode="decimal" autocomplete="off" enterkeyhint="next" aria-label="IN for ${esc(it)}" value="${esc(sn.r.i)}"></div>
        <div class="inv-cell"><span class="inv-lab">Total</span><span class="inv-num" data-total>${totalText(sn)}</span></div>
        <div class="inv-cell"><span class="inv-lab">Out</span><input class="inv-in inv-in--out" data-field="u" inputmode="decimal" autocomplete="off" enterkeyhint="next" aria-label="OUT for ${esc(it)}" value="${esc(sn.r.u)}"></div>
        <div class="inv-cell"><span class="inv-lab">CI</span><span class="inv-ci ${sn.ci == null ? "is-empty" : ""}" data-ci>${ciText(sn.ci)}</span></div>
      </div>
      <p class="inv-hint" data-hint>${hintHtml(it, sn)}</p></article>`;
  }

  function chipsHtml() {
    const secs = ledger.sections(sheet());
    if (secs.length < 2) return "";
    return [{ t: "" }, ...secs]
      .map((s) => `<button type="button" class="inv-chip" data-sec="${esc(s.t)}" aria-pressed="${state.sec === s.t}">${esc(s.t || "All")}</button>`)
      .join("");
  }

  function paintProgress() {
    const { done, total } = ledger.progress(state.date, sheet());
    const t = els.controls.querySelector("[data-prog-text]");
    if (!t) return;
    t.textContent = `${done} of ${total} counted`;
    els.controls.querySelector("[data-prog-bar]").style.width = (total ? (done / total) * 100 : 0) + "%";
    const fill = els.controls.querySelector('[data-act="fill-zero"]');
    if (fill) fill.hidden = done === total;
  }

  function paintList() {
    const s = sheet(), d = state.date, q = state.q.trim().toLowerCase();
    let html = "";
    for (const sec of ledger.sections(s)) {
      if (state.sec && state.sec !== sec.t) continue;
      let h = "";
      for (const it of sec.items) {
        if (q && !it.toLowerCase().includes(q)) continue;
        const sn = ledger.snapshot(d, s, it);
        if (state.f === "todo" && sn.counted) continue;
        if (state.f === "os" && !sn.os) continue;
        h += rowHtml(it, sn);
      }
      if (h) html += `<section class="inv-sec"><h3 class="inv-sec__t">${esc(sec.t)}</h3>${h}</section>`;
    }
    els.body.innerHTML = html || `<p class="inv-empty">${state.f === "todo" ? "Everything here is counted." : "No items match."}</p>`;
    paintProgress();
  }

  function paintRow(rowEl) {
    const sn = ledger.snapshot(state.date, sheet(), rowEl.dataset.item);
    rowEl.querySelector("[data-total]").textContent = totalText(sn);
    const ci = rowEl.querySelector("[data-ci]");
    ci.textContent = ciText(sn.ci);
    ci.classList.toggle("is-empty", sn.ci == null);
    rowEl.querySelector("[data-badge]").hidden = !sn.os;
    rowEl.classList.toggle("is-done", sn.counted);
    rowEl.classList.toggle("is-os", sn.os);
    rowEl.classList.toggle("is-bad", sn.bad);
    rowEl.querySelector("[data-hint]").innerHTML = hintHtml(rowEl.dataset.item, sn);
    paintProgress();
  }

  /** Another page changed the data (a shift closed): update the numbers in place, leave the field being typed in alone. */
  function refresh() {
    els.body.querySelectorAll(".inv-row[data-item]:not(.inv-row--base)").forEach((rowEl) => {
      const r = ledger.row(state.date, sheet(), rowEl.dataset.item);
      rowEl.querySelectorAll("input[data-field]").forEach((inp) => {
        if (inp !== document.activeElement) inp.value = r[inp.dataset.field] ?? "";
      });
      paintRow(rowEl);
    });
    paintProgress();
  }

  function mount() {
    const s = sheet(), meta = SHEET_BY_ID[s], d = state.date;
    if (state.sec && !ledger.sections(s).some((x) => x.t === state.sec)) state.sec = "";
    els.bar.innerHTML = dateBar(d);
    const filters = [["all", "All"], ["todo", "To count"], ["os", "OS"]];
    els.controls.innerHTML = `
      ${ledger.hasOpening(d, s) ? "" : `<div class="inv-note"><span>No opening count yet. Add one so OI fills in by itself.</span><button type="button" class="inv-link" data-go="set">Open Setup</button></div>`}
      <label class="inv-field"><span>${esc(meta.staffLabel)}</span><input class="inv-input" id="inv-staff" autocomplete="off" placeholder="Name" value="${esc(ledger.staff(d, s))}"></label>
      <input class="inv-input" id="inv-q" type="search" placeholder="Search ${esc(meta.name)} items" value="${esc(state.q)}" aria-label="Search items">
      <div class="inv-chips" id="inv-chips">${chipsHtml()}</div>
      <div class="inv-seg" role="group" aria-label="Show">${filters.map(([v, l]) => `<button type="button" data-filter="${v}" aria-pressed="${state.f === v}">${l}</button>`).join("")}</div>
      <div class="inv-prog"><div class="inv-meter"><i data-prog-bar></i></div><span data-prog-text></span><button type="button" class="inv-link" data-act="fill-zero">Fill blanks with 0</button></div>`;
    paintList();
  }

  function onClick(e) {
    const t = e.target.closest("[data-sec],[data-filter],[data-act]");
    if (!t) return;
    if (t.dataset.sec !== undefined) {
      state.sec = t.dataset.sec;
      els.controls.querySelector("#inv-chips").innerHTML = chipsHtml();
      paintList();
    } else if (t.dataset.filter) {
      state.f = t.dataset.filter;
      els.controls.querySelectorAll("[data-filter]").forEach((b) => b.setAttribute("aria-pressed", b === t));
      paintList();
    } else if (t.dataset.act === "toggle-nl") {
      const row = t.closest(".inv-row");
      actions.toggleDelivery(state.date, sheet(), row.dataset.item);
      paintRow(row);
    } else if (t.dataset.act === "use-sales") {
      const row = t.closest(".inv-row");
      if (actions.useSales(state.date, sheet(), row.dataset.item)) {
        const box = row.querySelector('input[data-field="u"]');
        if (box) box.value = ledger.row(state.date, sheet(), row.dataset.item).u;
        paintRow(row);
      }
    } else if (t.dataset.act === "fill-zero") {
      if (!confirm("Set OUT to 0 for every item you have not counted yet?")) return;
      const n = actions.fillBlankOut(state.date, sheet());
      ctx.toast(n ? `${n} items set to 0 used.` : "Nothing to fill.");
      paintList();
    }
  }

  function onInput(e) {
    const el = e.target;
    if (el.dataset.field) {
      const row = el.closest(".inv-row");
      const f = el.dataset.field;
      const v = cleanQty(el.value, { allowOS: f === "o" });
      if (v !== el.value) el.value = v;
      actions.setField(state.date, sheet(), row.dataset.item, f, v);
      paintRow(row);
    } else if (el.id === "inv-q") {
      state.q = el.value;
      paintList();
    } else if (el.id === "inv-staff") {
      actions.setStaff(state.date, sheet(), el.value);
    }
  }

  function onKeydown(e) {
    if (e.key === "Enter" && e.target.dataset.field) {
      e.preventDefault();
      focusNext(els.body, e.target, `input[data-field="${e.target.dataset.field}"]`);
    }
  }

  return { mount, refresh, onClick, onInput, onKeydown };
}
