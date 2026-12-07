Status: Printers

Checked on 2 December 2026, after Phase 2.

Printer setup: cash drawer, paper size from 58 mm rolls to Letter pages, and the receipt layout. Printing code is in shared/js/printer.js.

No change in Phases 1 and 2.

Tested by tests-printer.js (14 checks), tests-escape.js and tests-util.js.

The PIN lock is on this page. The PIN is checked on the phone only, and there are no roles yet, so every signed in staff account can do everything. That is planned for Phase 3.

Roles (3 December 2026): this page stays open to cashiers. It loads roles.js so a cashier phone stays limited everywhere.

Look (3 December 2026): same header and headings as every page (shared/css/ui.css). Header buttons are Home only.
