Status: Analytics

Checked on 2 December 2026, after Phase 2.

Shows sales totals broken down by item, type of order (dine in or take out) and employee, built from the saved sales. It loads money.js and shift-lib.js.

It rebuilds its numbers from the sales list each time the data changes. This is fine now, but it will get slow with years of orders. Phase 2b (archive) will give it monthly summaries to read instead.

No test of its own. It is only checked by the page-load test in tests-pages.js. Totals would be worth checking against the shift reports.

The PIN lock is on this page. The PIN is checked on the phone only, and there are no roles yet, so every signed in staff account can do everything. That is planned for Phase 3.

Roles (3 December 2026): this page is now for the owner and managers. A cashier phone sees a "Managers only" screen with a Back to home button, and a Manager PIN button when a Manager PIN is set (it opens the page for 10 minutes). It is the same for a phone signed in with an account that is not on the staff list. Phones that never signed in are not limited. See shared/STATUS.md for how roles work. The date in the table is now a small button.

Look (3 December 2026): same header and headings as every page (shared/css/ui.css). Header buttons are Home and Calendar. The date chips use the shared chip look and wrap.

POS update (7 December 2026): the income note, the breakdowns and the by-cashier box say corrected orders (counted on the day they were corrected).

Update on 10 December 2026 (hardening Phase 0, safety net): The page now also loads problems.js so a broken saved order is skipped instead of crashing the page. No other change.

Update on 11 December 2026 (hardening Phase 1, sales can never be erased): The page loads version.js so it can show the Update needed and TEST MODE bars. No other change.
