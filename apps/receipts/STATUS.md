Status: Receipts

Checked on 2 December 2026, after Phase 2.

Looks up past orders, reprints receipts and does refunds.

It reads the saved sales through shift-lib.js. A refund is copied to the vault like any other change to an order.

No test of its own. It is only checked by the page-load test in tests-pages.js. A test for refund and reprint is a good thing to add.

The PIN lock is on this page. The PIN is checked on the phone only, and there are no roles yet, so every signed in staff account can do everything. That is planned for Phase 3.

Roles (3 December 2026): this page stays open to cashiers. It loads roles.js so a cashier phone stays limited everywhere.

Google Sheets (3 December 2026): loads shared/js/sheets.js, so a phone set up for it sends its orders to the sheet in the background. Nothing on this screen changes. When an order is deleted here, the sheet row is marked Deleted.

Look (3 December 2026): same header as every page, with a Home button instead of a back arrow. The header line reads Receipts and how many are saved on this phone. The filter chips wrap.

POS update (7 December 2026): Refund is replaced by Corrected: the Status filter, badge, summary line ("N corrected (not counted)"), trail, CSV and the order actions. The order sheet offers Correct and re-record and Mark corrected only for orders of the open shift, and says so for the others. Both ask for a reason and the Manager PIN.

Update on 10 December 2026 (hardening Phase 0, safety net): The page now also loads problems.js so a broken saved order is skipped instead of crashing the page. No other change.

Update on 11 December 2026 (hardening Phase 1, sales can never be erased): The page loads version.js so it can show the Update needed and TEST MODE bars. No other change.
