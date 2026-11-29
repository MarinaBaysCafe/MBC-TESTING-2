/** Report preview with copy / PDF / text download. */
import { SHEETS, SHEET_BY_ID } from "../config.js";
import { esc, segmented } from "../lib/dom.js";
import { dateBar } from "../ui/datebar.js";
import { buildText } from "../export/text.js";
import { buildPdf } from "../export/pdf.js";
import { downloadBlob } from "../export/download.js";

/** Clipboard API first, then the old textarea trick for browsers that block it. */
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

export function createOutputView(ctx) {
  const { state, ledger, els } = ctx;
  const name = (ext) => `${SHEET_BY_ID[state.outSheet].name}_Inventory_${state.date}.${ext}`;

  function mount() {
    const s = state.outSheet, d = state.date;
    const { done, total } = ledger.progress(d, s);
    els.bar.innerHTML = dateBar(d);
    els.controls.innerHTML = segmented(SHEETS.map((x) => ({ value: x.id, label: x.name })), s, "out-sheet", "Sheet");
    els.body.innerHTML = `
      ${done < total ? `<div class="inv-note"><span>${total - done} of ${total} items have no OUT yet, so their CI equals TOTAL.</span></div>` : ""}
      <button type="button" class="inv-btn inv-btn--wide" data-act="copy">Copy text</button>
      <pre class="inv-pre" id="inv-txt">${esc(buildText(ledger, s, d))}</pre>
      <div class="inv-actions">
        <button type="button" class="inv-btn" data-act="copy">Copy text</button>
        <button type="button" class="inv-btn inv-btn--ghost" data-act="pdf">Save PDF</button>
        <button type="button" class="inv-btn inv-btn--ghost" data-act="txt">Save .txt</button>
      </div>`;
  }

  async function onClick(e) {
    const seg = e.target.closest("[data-out-sheet]");
    if (seg) {
      state.outSheet = seg.dataset.outSheet;
      return mount();
    }
    const t = e.target.closest("[data-act]");
    if (!t) return;
    const s = state.outSheet, d = state.date;
    if (t.dataset.act === "copy") {
      const text = buildText(ledger, s, d);
      if (await copyText(text)) {
        const all = els.body.querySelectorAll('[data-act="copy"]');
        all.forEach((b) => (b.textContent = "Copied"));
        setTimeout(() => all.forEach((b) => (b.textContent = "Copy text")), 1500);
        ctx.toast("Copied to clipboard.");
      } else {
        const r = document.createRange();
        r.selectNodeContents(els.body.querySelector("#inv-txt"));
        getSelection().removeAllRanges();
        getSelection().addRange(r);
        ctx.toast("Text selected. Press copy on your keyboard or menu.");
      }
    } else if (t.dataset.act === "txt") {
      downloadBlob(name("txt"), new Blob([buildText(ledger, s, d)], { type: "text/plain" }));
    } else if (t.dataset.act === "pdf") {
      t.disabled = true;
      const label = t.textContent;
      t.textContent = "Building PDF…";
      try {
        downloadBlob(name("pdf"), await buildPdf(ledger, s, d));
      } catch {
        ctx.toast("Could not build the PDF. Check your internet connection and try again.");
      }
      t.disabled = false;
      t.textContent = label;
    }
  }

  return { mount, onClick };
}
