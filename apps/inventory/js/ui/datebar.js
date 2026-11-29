import { esc } from "../lib/dom.js";
import { fmtWeekday, todayKey } from "../lib/dates.js";

/** Previous / date picker / next / Today. Events are handled once in app.js (data-act). */
export const dateBar = (d) => `
<div class="inv-datebar">
  <button type="button" class="inv-step" data-act="day-prev" aria-label="Previous day">&lsaquo;</button>
  <input type="date" id="inv-date" value="${esc(d)}" aria-label="Date (${esc(fmtWeekday(d))})">
  <button type="button" class="inv-step" data-act="day-next" aria-label="Next day">&rsaquo;</button>
  <button type="button" class="inv-today" data-act="today" ${d === todayKey() ? "disabled" : ""}>Today</button>
</div>`;
