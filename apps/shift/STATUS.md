Status: Shift

Checked on 2 December 2026, after Phase 2.

Opens and closes a shift, shows the open shift with its sales so far, and keeps the history of closed shifts. Closing asks for the actual cash and prints a report with expected cash, the difference, sales, discounts, refunds, cash and e-wallet. A closed shift can be printed, shown in the Calendar or deleted (it asks twice).

Shift reports round to the centavo with the fixed r2 (half up). Deleting a shift also marks its orders as deleted in the vault, so they are never put back by mistake.

Tested by tests-shift.js (24 checks, including rounding), tests-datasafety.js, tests-escape.js and tests-legacy.js.

The PIN lock is on this page. The PIN is checked on the phone only, and there are no roles yet, so every signed in staff account can do everything. That is planned for Phase 3.

Roles (3 December 2026): a cashier closes the shift blind. On a cashier phone the open shift shows no report, the End shift sheet shows no expected cash and no difference, there is no Print current report and no End and print, and after closing there is no report and no backup question. The History tab and the CSV exports on the More tab are hidden, and a ?no= link to a closed shift does nothing. Owners and managers see everything as before, and the full report of every shift is in History. The Analytics link in the top bar is hidden for cashiers.

Google Sheets (3 December 2026): loads shared/js/sheets.js, so a phone set up for it sends its orders to the sheet in the background. Nothing on this screen changes. When an order is deleted here, the sheet row is marked Deleted.

Look (3 December 2026): same header and headings as every page (shared/css/ui.css). Header buttons are Home and POS.

POS update (7 December 2026): Refunds are Corrected: the drawer rows are Cash payments then Corrected, not counted (a minus), the sales rows say Corrected orders, the Sales tab shows a Corrected badge, and the CSV columns are Cash corrected and Corrected. Mark corrected is offered for orders of the open shift only. The cashier blind close is unchanged.

Update on 10 December 2026 (hardening Phase 0, safety net): The page now also loads problems.js so a broken saved order is skipped instead of crashing the page. No other change.

Update on 11 December 2026 (hardening Phase 1, sales can never be erased): Deleting an order or a shift asks for a reason (a list plus a details line) and the Manager PIN, then marks it Deleted. Ending a shift is blocked while orders are held in the POS or a receipt is printing, and still warns about unsent orders.

Update on 13 December 2026 (hardening Phase 3, reports, receipts and legal): New X-read button on the open shift: the report so far, the items sold, printable, and the shift stays open. A cashier phone gets the blind version without cash figures.
