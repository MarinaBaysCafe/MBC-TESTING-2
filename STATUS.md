Status: Marina Bay's Cafe app (test build)

Checked on 2 December 2026, after Phase 4.

Goal for this work: security, accuracy, POS changes and data handling, designed as if for a cafe as big as Starbucks, using only what is available now (plain HTML and JavaScript, Firebase, no build step). The work is done in four phases and stops after each one.

Phase 1 is done. Rounding to the centavo is exact and the sale total is added in whole centavos. The four old tests were fixed with sample data.

Phase 2 is done in a safe form. Every order is also copied to a safety vault in IndexedDB. The Data page shows it and can put back missing orders or download them. A storage forecast tells you about how many days of orders fit in the room left. The live sales are still in localStorage. I did not build the archive that removes old orders from live storage. Cloud sync treats an order missing on a phone as deleted and deletes it for everyone, so that archive needs a change in cloud.js first. That is a separate piece of work.

Phase 3 is done, except for encryption of the data on the device. There is now a Manager PIN for refund, delete, correct and manual discount. Backups can be locked with a password. firestore.rules has owner, manager and cashier roles. I did not encrypt the data kept in the browser, because every app and the cloud sync read it directly, so it needs a new data layer first. The cloud rules could not be run in the emulator here, so they need a test in the Firebase Rules Playground before they are published.

Phase 4 is done in a smaller form. The POS shows how many orders are waiting to sync. The new POS screens (edit an order line, the Change box) now have tests. I measured speed and did not change it: the speed test with 6,000 orders passes, and the 5 MB storage limit is reached at about that many orders, so storage is the limit, not speed.

Not built in Phase 4, on purpose. A daily close lock: closed shifts are already fixed in their reports, refunds of old orders count in the open shift, and only the open shift's orders can be deleted. A lock on whole days would also block deleting test shifts, which you need now, and a lock kept only on one phone does not protect the others. Better to add it after go live and decide the rule then. Branch support: you did not say there is more than one branch, so I planned for one cafe. Several branches would need a branch tag on every order and branch rules in firestore.rules.

The new POS screens (toolbar, edit order line, big Change box) were added from the POS update zip. The menu, business details, starting settings and inventory in that zip were not copied on purpose. The owner wants a clean slate and will enter those by hand.

Each app folder has its own STATUS.md. The shared code and the tests have one too. All 24 test files pass.

Open questions for the owner: one cafe or several branches, and the real owner and staff emails for firestore.rules.

Update on 3 December 2026: roles and buttons

Cashier screens: the app now knows if a phone is owner, manager or cashier, from the staff list in Firestore (see firestore.rules and shared/STATUS.md). A cashier does not see Analytics, Calendar, Check data, Backup and reset, Menu, Recipes, Settings, Security, QR print, the History of shifts, the day totals on Home or in the POS Orders list, or the shift report. A cashier can still start and end a shift, but closes it blind: no expected cash, no difference, no report. Managers and owners see everything. A manager can open a cashier phone for 10 minutes with the Manager PIN. This hides screens; it is not protection against a technical person, because sales still sync onto every phone.

Design: links in text are buttons now. The top bar links, the text buttons and the quick links are bordered buttons with one shared look (shared/css/brand.css).

Before you rely on it: put the real owner and staff emails in firestore.rules, make the staff list, and sign in with a cashier account on a second phone. The role lookup could not be tried against real Firebase here.

Update on 3 December 2026: orders in Google Sheets

Every order can now also be written to a Google Sheet, one row per item, through a small Google Apps Script. Setup is in docs/google-sheets/README.md (about 10 minutes: paste Code.gs into the sheet's Apps Script, set a secret code, deploy as a web app). Then, on each phone that takes orders, open Backup and reset (Data), paste the web address and the secret code, tick the switch and press Test connection. Orders wait and are retried if there is no internet. Refunds replace the order's rows. Deleted orders are marked Deleted. The address and code stay on the phone and are not in backups or cloud sync. The sheet is a report copy; nothing is read back from it.

Before you rely on it: try it once against your real Google account (Test connection, then one sale). It was tested here only against a copy of the script in a fake sheet and a mock of the Google address.

Update on 3 December 2026: one clean look

What was different, and is now the same: Settings and Receipts had their own back-arrow header (now the same header as the rest); Inventory had its own header words, underlined text actions and a different bottom bar marker (now matches); headings were serif on some pages and plain on others (now plain, with the cafe name as the only serif); the header had one, two or three buttons depending on the page (now Home plus at most one related page); two copies of the date chips; two cards that both said calendar; the "Sign in" label above a "Sign in with Google" button on Sync. Fixed a real bug: on Settings the cards were squeezed and cut off on a phone because they were not inside <main>.

Also: Money counter and Expenses had a "See this day in the calendar" button next to a Calendar tab. It is now "Day summary". Home said "1 items in 1 sections"; now "1 item in 1 section".

Not changed on purpose: the public menu page (what customers see) keeps its own design. The Inventory bottom bar keeps its icons, and its date bar stays in the header (it is a separate module with dark mode). Desktop width still differs by page on purpose: pages with two panels (POS, Calendar, Money counter, Expenses, Menu, Recipes, Home) use the wide layout, list and form pages stay in a narrow column.

Update on 7 December 2026: POS update (menu, corrections, out of stock)

1. Menu. Sections, items and descriptions were already user managed here (there was no fixed Drinks or Foods list; only the receipt and order split food from drinks). New: items can be moved up and down inside a section (the order is the POS order), and a section can have option groups (choices such as Type: Hot or Iced, or Sugar, set up in the Menu app, required or optional, asked on every item of that section). The POS shows them in the item sheet, the cart, the line editor, Orders and the receipt. Receipts, the printed order ticket, the order panel and Orders now group the items by menu section, in menu order, with a heading and a dashed line between sections (they used to split into Food then Drinks). Migration: an older menu is read with empty option groups and nothing else changes (nothing is written on read, so a cashier phone never saves the menu). Each order line now also keeps the section name and the chosen options, so an old receipt prints right after a section is renamed or deleted.

2. Corrections instead of refunds. No money is returned. "Refund" is now "Corrected" in the screens, receipts, reports, CSV files, the Google Sheet and the stored data. Mark corrected leaves the order out of sales, the drawer and the e-wallet totals. Correct order opens it again to change the items or the payment method, and the old order is marked Corrected when the new one is completed, so the drawer and e-wallet totals come out right. Both ask for a reason (Wrong payment method, Order changed, Other) and the Manager PIN. Only orders of the open shift can be corrected. Data renamed on read, with nothing lost: on an order ref, refT, refShift became cor, corT, corShift; on a shift report refunds, cashRefunds became corrected, cashCorrected (also for orders restored from a backup, the vault or another tab). The activity log keeps its old lines as they were written.

3. Out of stock. New Out of stock button in the POS top bar next to Drawer: a list of every item with a switch, instant, kept. A greyed item says Out of stock and cannot be added (list, search, barcode, or Add in the sheet). It is its own list (marinabays_avail_v1, sync_avail) because cashiers may write it and may not write the menu. The Sold out box in the Menu editor is the same list now (the old soldOut flag still counts until the item is switched).

Found and fixed on the way (it was in the code before this update): when a phone had not changed a record and another phone saved a new version, the phone did not take it and uploaded its old copy back over it. This affected the lists that are not merged: menu, settings, sales, shifts, counter and recipes (and would have affected out of stock). A menu or price change made on the owner's phone could be undone by a cashier phone. Fixed in cloud.js (classify). If you already used sync, check once that the menu on every phone is what you expect.

Files touched: shared/js/app-data.js, shift-lib.js, cloud.js, guard.js, security.js, sheets.js, menu-snapshot.js, daily-inv.js, checks.js, vault.js; apps/pos (index.html, charge.js), menu, receipts, shift, analytics, calendar, home, security, settings; firestore.rules; docs/google-sheets/README.md; README.md; tests. Data touched: marinabays_sales_v1 and marinabays_shifts_v1 (renamed on read, saved under the new names the next time they are saved), marinabays_avail_v1 (new), the menu (option groups kept inside each section, only when you save the menu).

Before you rely on it: publish the new firestore.rules (it adds sync_avail, writable by cashiers), update every phone together (an old phone does not understand the new names), and try one correction and one Out of stock on two phones.

Correction on 7 December 2026: receipts group by CATEGORY, not by section

I first grouped the order, the receipt and Orders by the section name (Hot coffee, Mains). That was wrong. They now group by the category of the item (Drinks, Food, Pastries... the Group on the section), in the order of the categories, with a heading for each and a dashed line between (Drinks, dashed line, Food, dashed line, Other). Two sections of one category are one list. Anything with no category (a section without one, extras such as Rice) is last under Other. Each sold line keeps its category (cg), so an old receipt reprints right after a rename.

The categories are now the user's own list. On the Sections tab of the Menu app: add, rename (its sections follow), delete (its sections keep working with no category) and reorder; a section picks its category from a box, or makes a new one. Nothing is fixed: the old Drinks and Food suggestions are gone. Migration: an older menu has no list, so it is made from the sections in the order the categories first appear; nothing is lost and nothing is written until the menu is saved. The list is saved with the menu (menu.groups) and syncs with it; a phone that never set a list takes the other phone's (the sync does not send an empty list, because a default empty list used to win over a real one).

The README and the earlier note (POS update, point 1) that say "by menu section" mean "by category" now.

Update on 7 December 2026: kitchen screen, bold DINE IN / TAKE OUT, new receipt number, Charge read-back

What changed:
1. Receipts and tickets print DINE IN and TAKE OUT in bold capitals.
2. New receipt number for new orders: #<shift no>-<queue, 2 digits>-<MMDDYY> (Philippine date of the order), e.g. #50-01-120726. The queue is the existing per-shift order number. It never goes back in a shift, even after a delete (a counter kept on the phone, dev.qhw). Old receipts keep their numbers. Without an open shift the old form is used.
3. Charge: two pop-ups before a sale is saved, Read the order back (Yes, that is right / Back) and Confirm payment (Charge / Back). The beeper and table pop-up is unchanged and comes after.
4. Kitchen screen (apps/kitchen/, new). Food only (drinks are left out by the same rule as the receipt). Three tickets at a time, +N in queue, red after 60 minutes, Done, Recall (last 5), UPDATED with changed lines highlighted, CANCELLED lines struck through, red VOID banner for corrected or deleted orders. Keeps the screen awake. Shows a clear message when signed out, not on the staff list, or when the staff list cannot be checked yet.
5. After payment: Sent to kitchen (or Not sent with Retry) on the done screen; Print Bar Copy (receipt with BAR COPY); Print Kitchen Copy (food only, only when the order has food); after a print the button says Print Again.
6. Corrections: Correct order updates the same kitchen ticket (UPDATED). Mark corrected, Delete and deleting a closed shift make the ticket VOID. (shift-lib hooks, so every screen that does these is covered.)
7. Kitchen setup section in README.md; Home has a Kitchen tile.
8. Tests: tests-kitchen.js (64 checks, no jsdom), tests-kitchen-pos.js (20 checks, jsdom). Two checks in tests-charge.js (food and drinks) were stale since the category change and now test categories. The Charge tests confirm the two pop-ups. The receipt number tests use the new form.

Files touched: shared/js/kitchen.js (new), shared/js/shift-lib.js, shared/js/cloud.js, apps/pos/charge.js, apps/pos/index.html, apps/kitchen/index.html (new), apps/kitchen/manifest.webmanifest (new), apps/kitchen/STATUS.md (new), apps/home/index.html, apps/data/index.html, firestore.rules, sw.js (CACHE mbc-v56), README.md, STATUS.md files, tests (see tests/STATUS.md).

Data touched: a new synced list marinabays_kitchen_v1 (sync_kitchen, one record per ticket). Its tickets are in backups like the other marinabays_ keys. The device counter marinabays_device_v1 gets a queue counter per shift (qhw). New orders have the new receipt number in rno.

Before you rely on it:
- Publish firestore.rules in the Firebase console first (adds sync_kitchen, writable by cashiers). Test in the Rules Playground. The rules were not run in the Firebase emulator here.
- Update every phone together. An older phone does not know the kitchen list.
- Set up the kitchen tablet (README, Kitchen screen setup) and check the test steps in the README on a real tablet with the HDMI monitor.
- Decide the kitchen food rule: food = not a drink group. Pastries or Rice go to the kitchen. Say if you want only the category named Food.
- Check the bar copy: it is the receipt with BAR COPY at the top (my reading of "Print Bar Copy").
- The Done screen says Sent to kitchen only after the cloud confirms the ticket; a phone that is not signed in says Not sent and Retry.
- Done tickets: only the last 30 are kept.

Update on 8 December 2026: new look, new Menu editor, kitchen add-ons

1. Look. The whole app now follows the cafe's posts: cream paper, deep harbor teal, brass gold, wave brown. Headings use DM Serif Display and text uses Montserrat. Both fonts are saved in shared/fonts (no internet needed). The header is cream with a brass line and a soft blob, the logo has no white box, buttons are rounded with a brass edge, cards are rounded, and section labels are sentence case instead of small capitals. The colors and fonts are in shared/css/brand.css and a short last block in shared/css/ui.css. The customer menu page (apps/public-menu) uses the same look. The kitchen screen keeps its own layout and only takes the new colors and fonts.

2. Menu editor (apps/menu). It now goes Category, then Section, then Item. A blank menu shows "Start your menu" with Drinks, Food, Pastries and Something else. A category has a name, a kind (Drinks, Food or Other) and a switch "Send to the kitchen screen". Sections sit inside a category. Items sit inside a section. A drink item has sizes, prices and a lid for each size (automatic, flat, dome, black or none). A food item has types or flavors, each with its own price. You can search all items and see the prices that need checking from the first screen. Items can be moved to another section. The Add-ons tab has a "Made by" box for each group: follows its sections, Kitchen or Bar.

3. Kitchen and add-ons. Before, a line went to the kitchen only if its category was named exactly "Food". Now the category's own switch decides, so Pastries or Rice meals can go to the kitchen with any name. An add-on group set to Kitchen always shows on the kitchen screen, even when ordered by itself; one set to Bar never does. Follows its sections is the old behavior. Drinks are decided by the category kind, not by the word "drink" in its name.

4. Data. The menu has a new field groupInfo (what each category is for) and each add-on group has dest. Each size can have lid. An older menu is read by name (Drinks is a drink, Food goes to the kitchen) and nothing is written until the menu is saved. groupInfo syncs with the menu (sync_menu key ginfo, no rules change needed). The CSV has Category and Lid columns.

5. Tests. All 30 test files pass. New checks in tests-pos-menu.js: category kind and kitchen switch, add-on Kitchen or Bar, lid per size, editor structure. Cache is mbc-v58.

Before you rely on it: update every phone together, open the Menu editor once and check the kind and kitchen switch of each category, and look at the lids on the drink sizes.
