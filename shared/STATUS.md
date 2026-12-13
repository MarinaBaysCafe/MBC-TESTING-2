Status: shared code

Checked on 2 December 2026, after Phase 4.

This folder holds the code and styles every app uses. There is no build step. Each page loads the files it needs with script tags, and sw.js lists them so the app works offline.

Main files. shift-lib.js keeps the sales and shifts and builds each sale. money.js does money in whole centavos and is used by the Charge screen. vault.js is new in Phase 2 and keeps a second copy of every order in IndexedDB. app-data.js holds the menu and inventory. cloud.js does the Firebase sync, one document per order. backup.js does backup and restore. security.js is the PIN lock. printer.js and receipt-logo.js do receipts. storage-guard.js and quota.js warn when storage gets full. checks.js is the data checks. pos-config.js holds the POS settings. The css folder has app.css, brand.css and wide.css.

Phase 1 changed r2 in shift-lib.js and daily-inv.js so half centavos round up, and the sale total is added in whole centavos. Phase 2 added vault.js and the hooks in shift-lib.js (vaultSync, vaultGone and restoreOrders).

Tests: tests-money.js, tests-shift.js, tests-vault.js, tests-merge.js, tests-storage.js, tests-backup.js, tests-sync.js, tests-printer.js and tests-util.js. Not directly tested yet: security.js, checks.js and inv-log.js.

Phase 2b added a storage forecast in storage-guard.js (MBStorage.forecast and forecastText). It reads the size of one order and the orders per day over the last 14 days, and says about how many days of room are left. The 70 percent warning now includes it.

Still open: live sales are still kept in localStorage (the vault is only a safety copy), so the 5 MB limit still applies to the normal data. I did not build the archive that removes old orders from live storage. Cloud sync reads an order that is missing on a phone as deleted and deletes it for everyone, so removing old orders needs a change in cloud.js first. Roles and encryption are Phase 3.

Phase 3 changed security.js (manager PIN: hasManager, verifyManager, setManagerPin, removeManagerPin), guard.js (needsManager, and the ask box uses the manager PIN for refund, delete, correct and manual discount) and backup.js (encrypt, decrypt, isEncrypted, saveLocked). New tests: tests-security.js, tests-lockedbackup.js and tests-rules.js, and the backup tests grew by 6.

Phase 4 changed cloud.js so pending() can look at only some lists.

Roles and buttons (3 December 2026)

New file shared/js/roles.js, loaded in the head of every app page after security.js. It knows who is using the phone: owner, manager, cashier, or none (signed in but not on the staff list). The answer comes from cloud.js after sign in and is kept in localStorage (marinabays_role_v1), so a cashier phone stays limited offline and signed out. A phone that never signed in has no role and is not limited. Limited means cashier or none.

How a page uses it:
- <script src="../../shared/js/roles.js" data-manager-only> closes the page to limited phones (Managers only screen).
- data-mgr on any element hides it on limited phones.
- MBRole.limited() tells a page script. MBRole.onChange(f) runs when the role changes. MBRole.label() gives the words for the screen.
- A manager can open a limited phone for 10 minutes with the Manager PIN (only when one is set in Security).
Manager only pages: analytics, calendar, checks, data, menu, recipes, settings, security, qr-print.

Limits, so nobody is surprised: this hides screens. Cashiers must write sales, so the sales data is still synced onto their phone and a technical person could read it. Real protection for the numbers would need the sales kept apart in the cloud, which is a bigger change. The role lookup was not run against real Firebase here (no network). Try it on a second phone with a cashier account after the staff list is made.

Buttons: shared/css/brand.css has a new block at the end. .btn and .btn.sm are outlined buttons that work on links and buttons. .text-btn is now a bordered button (it was underlined text). The links in the top bar are buttons. The old links in text are buttons now (Money counter, Expenses, Analytics table, Calendar quick links, Menu, QR print, reminder bars, 404 and the first page, and the Open Data button in the storage warning).

cloud.js: new getRole in the Firebase part and findRole after sign in. Nothing else in sync changed. quota.js: the Open Data link is a bordered button. sw.js: roles.js is kept for offline use and the cache name is now mbc-v53.

Orders to Google Sheets (3 December 2026)

New shared/js/sheets.js (loaded after shift-lib.js on POS, Shift, Receipts, Home and Data) and docs/google-sheets/Code.gs (the Google Apps Script) with docs/google-sheets/README.md (setup in plain steps).

How it works: the phone sends each order to the Apps Script web address, which writes one row per item to the Orders tab. The app looks at the last 3 days every 30 seconds (and when the internet comes back, and right after a delete) and sends whatever the sheet has not confirmed. The sheet confirms by answering ok, so an order is never counted as sent until Google says so. Sending is safe to repeat: the script removes the old rows of an order before writing its new rows. A refund changes the order, so it is sent again with Status Refunded. An order deleted on this phone (one order, or a whole shift) is marked Deleted in the sheet and its rows stay. Orders that are only missing on a phone (after a restore, for example) are never marked deleted.

Columns: Order ID, Order no., Date, Time (Philippine time), Shift, POS, Cashier, Type, Customer, Beeper, Table, Line, Item, Size, Add-ons, Note, Qty, Unit price, Line discount, Line total, Order gross, Order discount, Order net, Payment, Discounts used, Status, Refunded at, Owner order. The order totals sit on the first row of each order only, so a sum of a column never counts an order twice.

Keys on the phone: mbsheets_cfg_v1 (address, code, on/off), mbsheets_sent_v1 (what the sheet has confirmed, as a short fingerprint per order), mbsheets_del_v1 (deletes to mark), mbsheets_state_v1 (last sent, last problem). They start with mbsheets_, not marinabays_, on purpose: backup.js only saves marinabays_ keys, so the secret code is not in backup files. After a restore from a backup the app simply sends again what the sheet does not have.

Limits: the sheet is a report copy, nothing is read back. The secret code sits on each phone that sends, so a cashier phone that a manager sets up holds it (it is stored as plain text on the phone, like the other settings). The code only lets someone add or replace rows in this one sheet. Each phone that should send needs setting up. Google may take a few seconds to answer; the app waits up to 25 seconds, then tries again later. Only tested here against a mock of the Google endpoint and a copy of the script run in a fake sheet, not against real Google. Try Test connection, then one real sale.

sw.js: sheets.js is kept for offline use and the cache name is now mbc-v54.

One look for every page (3 December 2026)

New shared/css/ui.css, loaded last on every page (order is now app.css, wide.css, brand.css, ui.css). What it settles:
- Type: the serif is only for the cafe name in the header. Headings, tile titles and numbers are the system font. Two heading levels: a small capital label for a group (.sect, h2.sec) and a bold title for a block (h3, .exp-h, .day-h, .monthbar h2).
- Header: logo, the cafe name, the page name under it, and at most two buttons (one related page, and Home). "All apps" is now Home everywhere. The name no longer runs off the edge on a phone.
- Cards, fields, sheets and chips share one corner size, border and spacing (tokens at the top of ui.css). The Analytics date chips were their own copy of the chips; they now share the one look and wrap instead of hiding what is off to the side.
- Home: the Manage and Settings lists are a stack of cards on a phone (they had dark top borders and square corners).
- Hover feedback for a mouse (not on phones), and less motion for people who ask for it.
- sw.js: ui.css is kept for offline use and the cache name is now mbc-v55.

Header buttons by page: POS has Shift. Shift has POS. Calendar has Analytics. Analytics has Calendar. Menu has POS. Recipes and QR print have Menu. Every other page has Home only. The Menu link on the POS header and the Analytics link on the Shift header were taken out (they are one tap away on Home), to keep every header the same size.

POS update (7 December 2026)

app-data.js: normMenu (reads an older menu with empty optionGroups and a desc on every item, writes nothing), optionGroupsFor(catId), and the Out of stock list: isOut, setOut, outCount, reloadAvail (key marinabays_avail_v1, one record per item {o: 1 or 0, t: time}, newest wins, setOut re-reads storage first so two tabs do not undo each other). An item's old soldOut flag counts until a record exists for it.

shift-lib.js: markCorrected replaces refund (the order keeps its place, cor = 1, corT, corShift for the old way, ret for cups and lids); normSale and normReport rename the old field names whenever sales or shift reports are read, merged, restored or saved; day and report fields are corrected and cashCorrected (the formula is the same: start + cash payments - cash of corrected orders - paid out); correctPrompt (reasons list) replaces refundPrompt; groupLines groups lines by menu section and is used by the receipt, the printed order ticket and the POS; order lines keep cn (section name) and sel (option choices, shown under the size on the receipt). A corrected order's receipt says CORRECTED - NOT COUNTED. The report rows are Corrected, not counted (cash) and Corrected orders.

cloud.js: new list avail (sync_avail). Fixed classify: for lists that keep only a fingerprint of what was synced, a phone that had not changed a record counted as having changed it, so it ignored the other phone's newer version and uploaded its old copy over it (menu, settings, sales, shifts, counter, recipes). It now compares the local record with the synced fingerprint. firestore.rules: sync_avail is in names() and in cashierWrites(); the menu is still manager only.

guard.js and security.js: the manager PIN is asked for delete, correct, mark corrected and manual discount (refund is gone from the list). sheets.js: Status is Corrected, the column is Corrected at, and the option choices come first in the Add-ons column; the sheet's old Refunded rows are replaced when an order is sent again (Send past orders does all). menu-snapshot.js: the public menu marks out of stock items from the same list. checks.js, daily-inv.js, vault.js: renamed fields.

Categories (7 December 2026): app-data.js has mergeGroups and groupNames (the ordered list of categories, kept in menu.groups and filled from the sections; saveMenu keeps it complete). shift-lib.js groupLines now groups by the category of the section (cat.group), in the order of groupNames, with no category last under Other; lines keep cg (the category when sold) next to cn (the section). cloud.js: the menu sends its category list as one record (groups) only when the list is not empty. Fixes the earlier note that said groupLines groups by section.

Update on 7 December 2026: kitchen tickets and the cloud list

shared/js/kitchen.js (new): MBKitchen. Tickets for the kitchen: send (after an order is saved; a corrected order updates the same ticket), voidOrder (mark corrected, delete, deleted shift), markDone, recall (last 5), recent, open, status (off, signedout, none, sending, sent, failed) for the POS line, retry, diffLines (changes between two versions of the food). Only food goes to the kitchen (MBShift.foodLines).

shift-lib.js: receipt number #<shift>-<queue>-<MMDDYY> for new orders (receiptNo, isNewNo); queue high-water per shift on this phone (qhw in marinabays_device_v1, so a deleted order's queue number is not reused); seqCommit and renumber leave the new numbers alone. Type text on receipts and tickets is bold and capital (DINE IN, TAKE OUT). saleReceipt takes an optional label (BAR COPY). New kitchenReceipt (food only, with options and notes, no logo). markCorrected takes a third argument, replaced: a corrected order that a new order replaces is not voided (its kitchen ticket is updated). markCorrected, deleteSale and deleteShift void the kitchen ticket. New exports: foodLines, receiptNo, isNewNo, kitchenReceipt.

cloud.js: new list kitchen (key marinabays_kitchen_v1, collection sync_kitchen, one record per ticket). New MBCloud.ready(list) (true once the list has been read from the cloud on this phone).

Files touched: kitchen.js (new), shift-lib.js, cloud.js.
Data touched: marinabays_kitchen_v1 (new), marinabays_device_v1 (queue counter per shift).

Before you rely on it:
- Test a sale, a correction, a mark corrected and a delete on two phones (one POS, one kitchen tablet). Check that the kitchen sees the ticket and the VOID and UPDATED banners.
- Check that an old receipt still reprints with its old number, and that a new one has the new form.
- The kitchen food rule is "not a drink group" (see apps/kitchen/STATUS.md).

Update on 8 December 2026: free reads, Phase 1 (fewer listeners). Files touched: shared/js/cloud.js, sw.js (cache is now mbc-v60).
The 68K reads in one day came from too many listeners and too many listener starts. Changes in cloud.js:
- data-listen="none" is new. A page with it opens no listener but still uploads its own changes. A page with neither data-uses nor data-listen still listens to all 12 lists, so every page that loads cloud.js must say which (tests-listeners.js checks this).
- A list this phone has never read, on a page that does not show it, is now read ONE time (getDocs, new backend.read) and then not watched. Before, it got a listener that stayed open for the whole page visit. After the first read the list is marked as read in marinabays_sync_v2, so later page loads do not read it again. A page that shows the list still watches it live, as before.
- A first read that fails (for example permission denied) waits 10 minutes before it is tried again, so it does not repeat on every page. Offline reads count as nothing read and are tried again on the next page load, at no cost.
- MBCloud.pullNow() is new: it reads every list once (only what changed since the last read, or everything for a list never read), then uploads what waits, and leaves no listener open. The Sync page uses it for Sync now. MBCloud.syncNow() is unchanged (upload only).
- When a page watches nothing, the status goes to synced and no longer stays on Syncing.
No data is dropped by any of this: uploads still check the cloud version first (setManyChecked), and a change made by another phone while this page was not watching is picked up from the saved cursor the next time the page watches that list or the Sync page reads it.
Likely hidden cause of very high read counts: a phone that has data but no saved sync memory (marinabays_sync_v2 missing or too big to save) reads every list in full on every page load. Phase 4 adds a warning for it on the Sync page.

Update on 8 December 2026: free reads, Phase 2 (fewer role lookups). Files touched: shared/js/cloud.js, shared/js/roles.js, sw.js (cache is now mbc-v61).
findRole used to run on every page load and cost 1 to 2 reads each time (the staff document, then a list read to detect an owner). Now the role saved on the phone (marinabays_role_v1, with the time it was confirmed) is trusted for 12 hours. It is looked up again only when: someone signs in (a flag marinabays_role_check is set by both sign in buttons, so it also works across the Google redirect), a different account is on the phone, there is no saved role, the saved role is older than 12 hours, or the phone clock was set back. A phone left open for days (the kitchen tablet) checks again from the 60 second timer, at most every 10 minutes while the lookup keeps failing. A lookup that cannot finish (offline) changes nothing: the saved role stays and it is asked again later. New: MBRole.savedAt().
A removed staff member: the cafe data is blocked on the server at once, because firestore.rules reads the staff document on every request. On their phone the role screens change at the next lookup (up to 12 hours, or at once if they sign out and in), then it shows Not on the staff list and limits the screens like a cashier. A listener that was already open on a page may keep running until that page is closed or reconnects. Data already on the phone stays there. firestore.rules is not changed.
A person added to the staff list who was Not on the staff list before gets the new role at the next lookup, or at once after sign out and sign in.

Update on 8 December 2026: free reads, Phase 3. Only firestore.rules (and sw.js, cache mbc-v62) changed. See apps/sync/STATUS.md for how the lists work and why the staff collection stays for now. cloud.js getRole is not changed yet: it still reads staff/{email}, then tries to list staff to detect an owner. Next step, after the new rules have run a day: switch getRole to read whoami/owner, then whoami/manager, then whoami/cashier (the first one the rules allow is the role, none allowed means none). That costs at most 3 reads every 12 hours per phone.

Update on 8 December 2026: free reads, Phase 4. Files touched: shared/js/cloud.js, sw.js (cache is now mbc-v63). READ_SOFT is now 1500 (was 6000): a phone that has caused 1500 reads in a day goes into low data mode, where it watches only lists it needs live. Kitchen tickets and the out of stock list stay live in low data mode on the pages that show them (Kitchen, POS, Menu). Uploads are not affected by low data mode. New MBCloud.usage(): reads today, the lists this page watches, per list init, saved and fullAt (the time of the last full download, set when a list is first read), and memoryLost (data on the phone but marinabays_sync_v2 missing or missing lists, shown as a warning on the Sync page). Lists read before this update have no fullAt until they are downloaded in full again (for example after Re-sync this phone). Not done on purpose: a limit on repeated full downloads for a phone whose memory cannot be saved. The warning tells the person; the cause is usually full phone storage.

Update on 10 December 2026 (hardening Phase 0, safety net): New files version.js (the version number, must match CACHE in sw.js, a test checks it) and problems.js (what counts as a broken order or shift report, kept deliberately loose so old orders are never flagged). shift-lib.js now leaves broken records out of memory but writes them back unchanged with the good ones, so nothing is lost; without problems.js it behaves exactly as before. backup.js has saveChecked, verifyText and liveTotals (save, read back, compare orders, whole centavos and shifts; a broken order does not stop a backup). Restore is still strict, as before. The reads and writes counters and the pause marker are no longer put into backups. cloud.js now also counts writes (stored in marinabays_cloud_writes, a count only, no cloud calls) and counts the reads a checked upload causes.

Update on 11 December 2026 (hardening Phase 1, sales can never be erased): shift-lib.js now keeps orders in four lists that are always written back together: active, deleted, other mode (test or real) and broken. Everything that totals uses only the active list, so a deleted order leaves every report by design. New functions: deleteSale and deleteShift (soft, with info), restoreSale, restoreShift, restoreWhy, deleteAll, deleted, allSales, testMode, setTestMode, closeBlockers, deletePrompt, newId, pickRec, isSeriesNo. Receipt numbers are P<pos>-<6 digits> (T-<6 digits> in test mode); the next number is found from the saved orders (deleted ones too) and a counter on the phone. version.js has schema 2, outdated(), seen() and draws the Update needed and TEST MODE bars. backup.js restore merges orders and shifts (preview() tells what will happen) and test mode and counters are not part of backups. cloud.js merges sales and shifts by version (pickRecText), skips broken records when uploading, and keeps no extra copy of sales for it. daily-inv.js ignores deleted and test orders. vault.js keeps deleted orders with their mark. sheets.js sends a restored order again. printer.js has busy(). guard.js log takes before and after values and keeps 1000 lines.

Update on 11 December 2026 (hardening Phase 2, inventory that follows every sale): New stock.js (MBStock): add() for movements (no edit, delete or clear exists, a test checks), usageFor() for the recipes, levels(), lowItems(), negativeItems(), crossings(), noRecipe(), unlinked(), recordCount(), variances(), reasons() and limits kept in the settings. shift-lib.js writes order.inv and order.nr when an order is made and shows stock used by name on the shift report. daily-inv.js has itemsBySheet(). pos-config.js keeps the stock settings (reasons and limits) so saving other settings does not drop them. cloud.js has a new list, stockmv, one record per phone per day, merged by keeping every event from both sides. backup.js merges the movement log on restore and leaves the phone id out of backups. version.js 1.2.0, cache 66.

Update on 13 December 2026 (hardening Phase 3, reports, receipts and legal): New files: reports.js (items sold, tax, discounts and voids, margin, X-read and the CSV text, all read only, whole centavos), pdf.js (a small offline PDF maker, portrait or landscape), policies.js (draft texts, the edit and the once per phone notice), printq.js (the print queue). stock.js and shift-lib.js now save each order's recipe cost (order.cost, and order.nc for lines with no cost). shift-lib.js: receipt header prints the optional legal lines, customerOrders() and removeCustomerName(). cloud.js: clock() from the server times it already receives. version.js draws a clock warning bar. pos-config.js keeps the policy texts. backup.js leaves the clock, print queue and phone id out.
