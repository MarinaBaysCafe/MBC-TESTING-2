Status: Home

Checked on 2 December 2026, after Phase 2.

The start page with links to every app. It also loads the backup and storage warning code.

It loads the vault script because it uses shift-lib.js.

Tested through tests-datasafety.js, tests-escape.js and tests-legacy.js, and the page-load test.

The PIN lock is on this page. The PIN is checked on the phone only, and there are no roles yet, so every signed in staff account can do everything. That is planned for Phase 3.

Roles and buttons (3 December 2026): on a cashier phone the day totals (Net sales, Orders, Cups and Expenses today), the "Net sales so far" line on the shift card, the Check data and Backup reminders, and the tiles for Analytics, Calendar, Menu, Recipes, Check data, Settings, Security and Backup and reset are hidden. If the role changes while the page is open, it reloads once. The Review and Back up links in the reminder bars are now bordered buttons. The "Open point of sale" button was there twice; one was removed.

Google Sheets (3 December 2026): loads shared/js/sheets.js so orders are sent in the background while the home screen is open. Nothing on this screen changes.

Look (3 December 2026): tile and list titles are the system font; the Manage and Settings lists are a clean stack of cards on a phone. Section titles are small capitals. Fixed "1 items in 1 sections".

POS update (7 December 2026): the Receipts line says Search, reprint, correct and share.

Update on 7 December 2026: Kitchen tile

A Kitchen tile after Receipts links to apps/kitchen/. It is shown to everyone (the kitchen tablet uses a staff account; the screen itself checks the staff list). Files touched: apps/home/index.html. Data touched: none.
Before you rely on it: check the tile on a cashier phone and on a manager phone.

Update on 8 December 2026: free reads, Phase 1. Home now listens to sales, shifts, expenses and counter only (the numbers it shows today). It no longer listens to menu, recipes and config: the menu and recipe tiles show a count that is read from the phone and is refreshed when those pages are opened or the phone syncs. Files touched: apps/home/index.html.

Update on 10 December 2026 (hardening Phase 0, safety net): New bar when saved records are broken (managers and owners only, links to the Data page). The version is shown at the bottom. A cashier phone does not see the bar.

Update on 11 December 2026 (hardening Phase 1, sales can never be erased): The page loads version.js so it can show the Update needed and TEST MODE bars. No other change.

Update on 11 December 2026 (hardening Phase 2, inventory that follows every sale): New Stock tile, and a bar when items are at or below their low limit or below zero (selling is not stopped).

Update on 13 December 2026 (hardening Phase 3, reports, receipts and legal): New Reports (managers) and Policies tiles.
