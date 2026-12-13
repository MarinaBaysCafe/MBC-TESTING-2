Status: Backup and reset

Checked on 2 December 2026, after Phase 3.

Saves a backup of everything in one file, restores from a backup (with an undo), and sets chosen data back to zero. New in Phase 2: the Safety copy section. It shows how many orders the vault holds and how many of them are missing from the normal saved data. You can put the missing ones back or download the safety copy as a file.

The stats list now has a Room left for orders row. It says about how many days of orders fit in the rest of the storage at the current pace. It shows nothing until there are enough orders to tell.

Set to zero also empties the vault when Sales and shifts is ticked. If it did not, the old orders would show up as missing. Orders that were deleted on purpose are never put back.

Tested by tests-datasafety.js and tests-backup.js. The vault itself is tested in tests-vault.js. The Safety copy buttons on the page are not driven by a page test yet, because jsdom has no IndexedDB.

The backup file is not encrypted. Encryption of backups and of the data on the device is planned for Phase 3.

New in Phase 3: locked backups. A password box sits above the backup button. With a password (6 or more characters) the file is locked with AES-GCM 256, using a key made from the password with PBKDF2 (250000 rounds, new salt each time). The file name ends in -locked.json and shows no sales or keys. To restore a locked file, type its password in the same box, then choose the file. A wrong password or a changed file is refused and nothing is changed. If the password is lost, nobody can open the file. The safety copy download is still a plain file. Tested by tests-lockedbackup.js (13 checks) and tests-backup.js.

Roles (3 December 2026): this page is now for the owner and managers. A cashier phone sees a "Managers only" screen with a Back to home button, and a Manager PIN button when a Manager PIN is set (it opens the page for 10 minutes). It is the same for a phone signed in with an account that is not on the staff list. Phones that never signed in are not limited. See shared/STATUS.md for how roles work.

Google Sheets (3 December 2026): new Google Sheets section on this page (managers only): Web app URL, Secret code, a Send orders switch, and the buttons Save, Test connection, Send now and Send past orders, with a line that says how many orders are waiting, when the last one went, and the last problem. The address and code are kept on this phone under mbsheets_* so they are not in backups and not in cloud sync. To set up a cashier phone, a manager unlocks it with the Manager PIN and opens this page. Setup steps for Google are in docs/google-sheets/README.md.

Look (3 December 2026): same header and headings as every page (shared/css/ui.css). Header buttons are Home only.

POS update (7 December 2026): backups include the out of stock list (marinabays_avail_v1) like every other marinabays_ key. Old backups with the old refund names are renamed when they are loaded.

Update on 7 December 2026: reset also clears kitchen tickets

Reset of sales and shifts now also empties the kitchen list (KEYS.kitchen, marinabays_kitchen_v1), so the kitchen board does not show orders that were reset. Files touched: apps/data/index.html. Data touched: marinabays_kitchen_v1 (on that reset only).
Before you rely on it: reset on a test phone and check the kitchen board is empty.

Update on 8 December 2026: free reads, Phase 1. The Data page now uses data-listen="none": it opens no listener. A restore or reset still uploads through the normal upload (the cloud version is checked first). A list this phone never read is read once. Files touched: apps/data/index.html. Before you rely on it: restore a backup on a test phone and check the changes reach the other phone after it opens Sync and presses Sync now.

Update on 10 December 2026 (hardening Phase 0, safety net): New Problems found list (order or shift, the reason, and a button to download the broken records; nothing is deleted). The backup button now saves the file, reads it back, and says how many orders, closed shifts and how much money it holds, and that it matches this device. If the file did not match, it is not given out and a message says so.

Update on 11 December 2026 (hardening Phase 1, sales can never be erased): New Deleted list (orders and shifts, who, when, why) with Restore (Manager PIN). Start fresh now moves sales and shifts to Deleted instead of erasing them, asks for a reason and the Manager PIN, and is refused while a shift is open. New Test mode switch. Restore from a backup shows a preview and merges. The vault no longer treats a deleted order as missing.

Update on 11 December 2026 (hardening Phase 2, inventory that follows every sale): Restore preview now also says how many stock movements will be added (none are ever removed). Start fresh does not touch stock movements.

Update on 13 December 2026 (hardening Phase 3, reports, receipts and legal): New Customer names tool: find the orders with a name and remove the name (sales stay), with a reason and the Manager PIN. The name is not written to the activity log.
