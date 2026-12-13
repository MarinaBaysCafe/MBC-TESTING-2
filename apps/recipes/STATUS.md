Status: Recipes

Checked on 2 December 2026, after Phase 2.

Recipes and cost per item, tied to the menu and the inventory items.

No change in Phases 1 and 2.

No test of its own. It is only checked by the page-load test in tests-pages.js.

The PIN lock is on this page. The PIN is checked on the phone only, and there are no roles yet, so every signed in staff account can do everything. That is planned for Phase 3.

Roles (3 December 2026): this page is now for the owner and managers. A cashier phone sees a "Managers only" screen with a Back to home button, and a Manager PIN button when a Manager PIN is set (it opens the page for 10 minutes). It is the same for a phone signed in with an account that is not on the staff list. Phones that never signed in are not limited. See shared/STATUS.md for how roles work.

Look (3 December 2026): same header and headings as every page (shared/css/ui.css). Header buttons are Home and Menu.

Update on 11 December 2026 (hardening Phase 2, inventory that follows every sale): Each ingredient has a stock item pick (the Bar, Kitchen and Stockroom items) and a Uses number in the unit you count. An ingredient with no stock item only counts toward cost. The page warns when a stock item is picked with no Uses number.
