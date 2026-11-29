/** Tiny DOM helpers and inline icons. */
export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const ICONS = {
  cup: '<path d="M5 9h12v5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5V9z"/><path d="M17 11h1.5a2.5 2.5 0 0 1 0 5H17"/><path d="M9 3.5c0 1.5 1 1.5 1 3M13 3.5c0 1.5 1 1.5 1 3"/>',
  pot: '<path d="M4 11h16v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-6z"/><path d="M2 11h20"/><path d="M9 7c0-1.6 1-2.5 3-2.5s3 .9 3 2.5"/>',
  box: '<path d="M3 8l9-5 9 5v8l-9 5-9-5V8z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  doc: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
};
export const icon = (name, cls = "inv-ico") =>
  `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ""}</svg>`;

/** Segmented control. items = [{value,label}], attr = data attribute name. */
export const segmented = (items, current, attr, label = "") =>
  `<div class="inv-seg" role="group" aria-label="${esc(label)}">${items
    .map((i) => `<button type="button" data-${attr}="${esc(i.value)}" aria-pressed="${i.value === current}">${esc(i.label)}</button>`)
    .join("")}</div>`;

/** Focus the next input after `el` that matches `selector` inside `scope`. */
export function focusNext(scope, el, selector) {
  const all = [...scope.querySelectorAll(selector)];
  const nxt = all[all.indexOf(el) + 1];
  if (nxt) {
    nxt.focus();
    nxt.select?.();
  } else el.blur();
}
