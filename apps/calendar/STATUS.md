Status: Calendar

Checked on 2 December 2026, after Phase 2.

A calendar view that brings together sales, shifts, expenses and inventory by day.

It reads from shift-lib.js and the daily inventory library.

Only tests-legacy.js touches it, plus the page-load test in tests-pages.js.

The PIN lock is on this page. The PIN is checked on the phone only, and there are no roles yet, so every signed in staff account can do everything. That is planned for Phase 3.

Roles (3 December 2026): this page is now for the owner and managers. A cashier phone sees a "Managers only" screen with a Back to home button, and a Manager PIN button when a Manager PIN is set (it opens the page for 10 minutes). It is the same for a phone signed in with an account that is not on the staff list. Phones that never signed in are not limited. See shared/STATUS.md for how roles work. The quick links under each day (Money counter, Expenses, Shift, POS, Print or copy this day) are now buttons.

Look (3 December 2026): same header and headings as every page (shared/css/ui.css). Header buttons are Home and Analytics.

POS update (7 December 2026): the sales rows say Corrected orders.

Update on 10 December 2026 (hardening Phase 0, safety net): The page now also loads problems.js so a broken saved order is skipped instead of crashing the page. No other change.

Update on 11 December 2026 (hardening Phase 1, sales can never be erased): The page loads version.js so it can show the Update needed and TEST MODE bars. No other change.
