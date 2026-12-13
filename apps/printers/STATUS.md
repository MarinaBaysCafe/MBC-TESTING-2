Status: Printers

Checked on 2 December 2026, after Phase 2.

Printer setup: cash drawer, paper size from 58 mm rolls to Letter pages, and the receipt layout. Printing code is in shared/js/printer.js.

No change in Phases 1 and 2.

Tested by tests-printer.js (14 checks), tests-escape.js and tests-util.js.

The PIN lock is on this page. The PIN is checked on the phone only, and there are no roles yet, so every signed in staff account can do everything. That is planned for Phase 3.

Roles (3 December 2026): this page stays open to cashiers. It loads roles.js so a cashier phone stays limited everywhere.

Look (3 December 2026): same header and headings as every page (shared/css/ui.css). Header buttons are Home only.

Update on 8 December 2026: free reads, Phase 1. The Printers page now uses data-listen="none": it opens no listener (it shows no synced list). Files touched: apps/printers/index.html.

Update on 10 December 2026 (hardening Phase 0, safety net): The page now also loads problems.js so a broken saved order is skipped instead of crashing the page. No other change.

Update on 11 December 2026 (hardening Phase 1, sales can never be erased): The page loads version.js so it can show the Update needed and TEST MODE bars. No other change.

Update on 13 December 2026 (hardening Phase 3, reports, receipts and legal): New optional receipt lines: permit number, accreditation number, machine or serial number, date issued and other lines. They print under the TIN only when filled in.
