Status: Check data

Checked on 2 December 2026, after Phase 2.

A page that looks through the saved sales, expenses and money counts for records that do not make sense, and offers a choice for each one. The checks live in shared/js/checks.js.

Nothing is changed unless a person taps a choice. Keep it only hides that problem on this device.

No test of its own. It is only checked by the page-load test in tests-pages.js. The rules in checks.js should get unit tests.

The PIN lock is on this page. The PIN is checked on the phone only, and there are no roles yet, so every signed in staff account can do everything. That is planned for Phase 3.

Roles (3 December 2026): this page is now for the owner and managers. A cashier phone sees a "Managers only" screen with a Back to home button, and a Manager PIN button when a Manager PIN is set (it opens the page for 10 minutes). It is the same for a phone signed in with an account that is not on the staff list. Phones that never signed in are not limited. See shared/STATUS.md for how roles work.

Look (3 December 2026): same header and headings as every page (shared/css/ui.css). Header buttons are Home only.

Update on 10 December 2026 (hardening Phase 0, safety net): The page now also loads problems.js so a broken saved order is skipped instead of crashing the page. No other change.

Update on 11 December 2026 (hardening Phase 1, sales can never be erased): The page loads version.js so it can show the Update needed and TEST MODE bars. No other change.
