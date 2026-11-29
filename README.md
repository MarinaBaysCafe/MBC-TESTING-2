# Marina Bay's Cafe apps: how to use

Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. See the LICENSE file.

Private tools for running the cafe. They work in a web browser and can be added to a phone's home screen. Everything is saved on the device first, so the apps keep working without internet. Sign in on the Sync page to share changes between phones.

Do not share the repository or the web address outside the cafe.

## A normal day

1. **Start a shift** in Shift (or when the POS asks). Enter the starting cash in the drawer.
2. **Take orders** in the POS and press Charge.
3. **Record expenses** in Expenses as they happen.
4. **Count the cash** in the Money counter, then **end the shift** in Shift. Enter the actual cash and who is closing.
5. **Check the day** in the Calendar.

## POS (pos.html)

- Tap items to build an order. Pick the size and add-ons when asked, and choose dine in or take out.
- **Charge**
  - **Discounts:** turn on PWD (20%), Senior Citizen (20%) or Employee (10%). Several can be on at once and they add up. Each can apply to the whole order or to one item. There is also a free ₱ or % field for other discounts.
  - **Payment:** each payment method has its own amount. Cash can be left blank to cover the rest. Press **Rest** next to a method to fill in whatever is still unpaid after the other amounts. Use the Exact, 100, 200, 500 and 1,000 buttons for cash received.
  - Press **Complete sale**. The receipt prints automatically if a printer is set up (turn this off in Settings). **Print again** is on the next screen.
- **Food and drinks are kept apart.** In the order and on the receipt, food comes first, then a dashed line, then drinks. The headings only show when the order has both.
- **Beeper and table number.** When you press Complete sale, a pop-up asks for the beeper number and the table number (big buttons, 1 to 12). Tap a number again to un-pick it. **Skip** or the X carries on with no numbers, and **Back** goes back to Charge. The numbers print on the receipt and show in Orders. In Settings you can add or take away numbers, or turn the pop-up off.
- **Owner's order.** A small button at the bottom of Charge. It puts the order on E-wallet and marks it as bought by the owner. If a family member ordered, type their name in the customer name box as usual. The name stays. Choosing another payment method turns the mark off.
- **Big amounts.** Typed amounts above 9,999,999.99 or below 0 cannot be charged. The POS asks "is this right?" before saving an order of 20,000 or more, or when the change is 5,000 or more.
- **Search** also finds Extras (like Rice) and words in a section's note.
- **Orders** shows today's orders.
  - **PIN approval:** if a PIN is set in Security, Refund, Correct, Delete, Delete shift and any manual "Other discount" ask for the PIN (and an optional reason). Each one is written to the **Activity log** in Settings (kept on that phone only).
  - **Refund:** counts the order as money returned and keeps it in the records.
  - **Correct:** refunds the order and opens a new one with the same items to change.
  - **Delete:** removes the order completely. Only available for orders in the shift that is still open. Use Refund if money was given back.

## Analytics (analytics.html)

- Pick a range (7 days, 30 days, this month, last month, 3 months, all time or your own dates). Cards show income, expenses and profit against the period before.
- Charts: income and expenses with a profit line, running total, where the money goes, sales mix, best weekdays, busy hours, top items and the last 6 months. Tap a bar to see its numbers.

## Check data (checks.html)

- Finds records that may not make sense: a shift left open, a big cash difference, an odd starting cash, orders with no shift or no amount, cash received below the bill, very large or double expenses, expenses dated in the future, and a money count that differs from the shift. Each one has choices (fix, delete or keep). Nothing changes until you tap.

## Shift (shift.html)

- The starting cash is filled in with the same amount as the last shift. The extra cash over it is the cash sales (less cash paid out).

- **Shift** tab: the open shift, its sales so far, and the buttons to start or end it.
- **Ending a shift:** enter the actual cash. The report shows the expected cash, the difference, sales, discounts, refunds, cash and e-wallet totals. The cups and lids used by the day's drinks are put into **OUT** on the Bar sheet of Inventory as soon as the shift is closed.
- **History** tab: every closed shift. Open one to print it, see its day in the Calendar, or **Delete shift**. Deleting asks twice and removes the shift and all of its orders (expenses and the money counter are left alone). The cups and lids of that shift come off the Inventory sheet again.
- Closed shifts cannot be reopened.

## Inventory (inventory.html)

The paper count sheets, kept on the phone and in the cafe's database (backed up, synced and reset with everything else).

- **Bar / Kitchen / Stockroom** tabs: pick the date, then fill **OI | IN | TOTAL | OUT | CI** for each item. OI is the last closing count and is locked. TOTAL = OI + IN. CI = TOTAL - OUT, never typed. A blank OUT means nothing was used. `0` or `OS` means out of stock.
- **Opening count** (Setup): the only CI you type. Pick the date it belongs to, fill the numbers, save. The next day starts from it.
- **Bar IN of an item that is also in the Stockroom** is added to the Stockroom OUT (switch it to "It was a delivery" to skip).
- **Cups and lids from the POS.** When a shift is closed, the cups and lids that its drinks used go into **OUT** on the Bar sheet of that day (12oz dabba, 16oz dabba, 22oz dabba, 12oz double wall, Dome lids, Flat lids, Black lids). The note under the row says "From sales".
  - The numbers are worked out from the sales of every closed shift of that date, so a second shift, a refund or a deleted shift just changes the total. A refund counts the drink as made, unless "Return cups/lids to stock" was ticked.
  - If you type a different OUT, your number stays and the row offers **Use N** to go back to the sales number. OI, IN and the opening count are never changed by the POS.
  - Nothing is added while the shift is still open. Items that are not on the Bar list are skipped.
- **Output**: copy the day as text, or save it as PDF (the paper form) or .txt.
- **Setup** also holds the item lists, light/dark, and a backup of only the inventory (the full backup is in Data).
- Open a day from the Calendar, or with `apps/inventory/?date=2026-11-27&tab=kitchen`.
- The old stock list (counts with + and -, Used/Added, Daily table, .xlsx) is gone. Its data is still in backups; nothing reads it any more.

## Calendar (calendar.html)

- A month grid that opens on today. Teal numbers are net sales and brown numbers are expenses. Tap a day to see its sales, shifts, money counter, expenses, cups and lids from sales, and how far each inventory sheet got (tap one to open it).

## Settings (settings.html)

- **Auto-print** the receipt after charging.
- **Payment methods:** Cash is always there. Add e-wallets or cards, or rename them. They can be split with cash when charging.
- **Discounts:** add, rename or change the percentages.
- **Inventory units:** the list offered on the Unit field.
- **Reset settings:** puts only these settings back to the defaults. Sales, shifts, menu, inventory and recipes are never touched. **Undo reset** brings the old settings back.

## Printers and receipts (printers.html)

- **Cash drawer:** plug the drawer into the printer's RJ11/RJ12 socket. In the printer's settings pick **Open on every charge** or **Open on cash sales only**, and press **Test**. If nothing opens, try **Pin 5**. A **Drawer** button then appears in the POS to open it without a sale (this is logged). Does not work with the print dialog.
- Add a printer (Bluetooth or USB) and choose it once. It stays paired until you press **Unpair**. Bluetooth printers reconnect by themselves when the POS opens or the link drops.
- **Paper size:** 58, 76, 80 and 112 mm rolls, and A6, A5, A4 and Letter pages. Pages only work with the Print dialog type. For the Print dialog you can also choose where the receipt sits on the paper: Center (the default), Left or Right.
- Web Bluetooth does not work in iPhone Safari. Use Chrome on Android or a computer.

## Other pages

| Page | What it does |
|---|---|
| `apps/home/` | Home page with links to everything |
| `apps/money-counter/` | Daily cash count |
| `apps/expenses/` | Daily expenses |
| `apps/recipes/` | Recipes and cost |
| `apps/menu/` | Menu editor (items, sizes, prices, add-ons) |
| `apps/data/` | Backup, restore, and start fresh (set everything to zero) |
| `apps/security/` | PIN lock |
| `apps/sync/` | Sign in and see the cloud sync status |

## Backups and cloud sync

- Download a backup from **Data** before deleting or resetting anything real. A backup includes sales, shifts, menu, the daily inventory sheets, settings, recipes, counts and expenses.
- When signed in on the Sync page, changes are copied to Firebase and shared between phones. This includes the menu, the daily inventory sheets, settings, recipes, counts, expenses, sales and shifts. Printer settings, the PIN and the open order stay on each phone.
- Resetting in Data also clears the same data on every other signed-in phone.
- If two phones change the same record, the one saved last wins.
- Firestore rules: the lists use the collections `sync_config`, `sync_invlog` and `sync_dailyinv` (the daily inventory sheets: one record per day and sheet, merged item by item, so a POS phone closing a shift and a phone counting the Bar do not overwrite each other). If your rules only allow certain collections by name, add these.

## Folder layout
- `index.html` opens the home page. It stays in the top folder so the old address and installed apps keep working. `404.html` sends old page addresses (like `pos.html`) to the new place.
- `sw.js` is the offline helper. It must stay in the top folder. `firestore.rules` is for the Firebase console.
- `apps/` has one folder for each screen (Inventory is a small app of its own, with `js/` and `css/` inside `apps/inventory/`): home, pos, receipts, shift, inventory, recipes, menu, expenses, money-counter, calendar, analytics, checks, data, settings, printers, security, sync, qr-print and public-menu. Files that only one screen uses sit in that screen's folder (for example `apps/pos/barcodes.js`).
- `shared/js` is code used by more than one screen (data, shifts, sync, printing, PIN). `shared/css` is the look. `shared/icons` is pictures and app icons.
- `docs/` has the barcode menu PDF. `tools/` has the script that makes it. `tests/` has all the tests.
- Every screen is at the same depth (`apps/<name>/`), so links between screens look like `../shift/`. After you add or change a file, raise `CACHE` in `sw.js` and add the file to its list.

## Public menu and QR code
- In the Menu app, open the Items tab and tap **Publish menu**. This sends a safe copy of the menu (names, sizes, prices, add-ons, sold out) to a public page. Costs, recipes, stock and sales are never sent. Items marked "price needs checking" are left out. You must be signed in on the Sync page.
- **Print QR code** makes table cards (A6) or a poster (A4), one card per table if you type table numbers like 1-10. Use the print window's Save as PDF if you prefer a file.
- Customers scan the code and see `apps/public-menu/`. No login. It also works again from the phone's saved copy when the signal is weak.
- Publish again after you change a price or mark something sold out. The Menu app tells you when the published page is behind.
- Before the first publish, put the rules from `firestore.rules` in the Firebase console (Firestore, Rules) and put your own emails in the `staff()` list. This also locks the other cafe data to those accounts. Check in the Rules Playground first.
- The QR code opens the address of the site where you printed it. If the site address changes, print new codes.

## Dates and time

All dates and times use Philippine time (Asia/Manila), whatever the device's own time zone is. The calendar starts on today's Philippine date and moves to the next day at midnight.

## For the person maintaining the code

- The look (colors, fonts, header) lives in `shared/css/brand.css`. Change the colors at the top and every page follows.
- Starting data lives in `shared/js/menu-default.js`. The Inventory item lists start from `apps/inventory/js/data/seed.js` (`shared/js/inventory-default.js` is only the old stock list). Once something is changed in an app, the app keeps its own copy on that device.
- `shared/js/pos-config.js` holds the editable settings, `shared/js/daily-inv.js` the daily inventory database and its link to the POS (cups and lids into OUT; keep its `KEY` equal to `STORAGE_KEY` in `apps/inventory/js/config.js`), `shared/js/shift-lib.js` sales and shifts, `shared/js/cloud.js` the sync.
- When a file changes, raise the version number in `sw.js` so phones load the new files. The app now opens from the phone's saved copy first (fast on weak internet) and updates in the background, so a new version shows on the second open unless the version number is raised.
- `shared/js/guard.js` holds the PIN approval and the activity log.
- `shared/js/menu-snapshot.js` builds the public menu copy, `apps/public-menu/` shows it, `apps/qr-print/` prints the QR cards, `apps/qr-print/qrcode.js` is the MIT licensed QR library (see `apps/qr-print/qrcode-LICENSE.txt`).
- Tests: open `tests/index.html`, or run `node tests/tests-money.js`, `node tests/tests-shift.js`, `node tests/tests-storage.js`, `node tests/tests-public.js`, `node tests/tests-sync.js`, `node tests/tests-inventory.js`. The page tests (jsdom) do not run ES modules, so the Inventory screen itself is only checked to load; try it in a browser after changing `apps/inventory/js`.
