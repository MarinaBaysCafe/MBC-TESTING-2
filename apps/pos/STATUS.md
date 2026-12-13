Status: Point of sale

Checked on 2 December 2026, after Phase 4.

This is the cashier screen. It takes the order, charges it, prints the receipt and saves the sale. It has dine in and take out, add-ons, PWD and Senior discounts, VAT, split payment with cash and e-wallet, the beeper and table pop-up, held orders you can resume, search and the day's orders. Folder files: index.html, charge.js (the Charge sheet) and barcodes.js.

POS update added on 2 December 2026 (from MBC-TESTING-2-main-pos-update.zip): one tidy toolbar for search, section and the Drawer, Held and Orders buttons, buttons instead of links in the top bar, tap an order line to edit it, and a big Change box on the Charge sheet and on the done screen (it turns red when the amount is short). The matching POS rules in shared/css/wide.css came with it. The vault script tag was put back in index.html after the copy. The edit-line and the Change box are now tested (Phase 4).

Money in the Charge screen is worked out in whole centavos through money.js, and the sale total is added up in centavos too. Every saved sale is also copied to the vault (the IndexedDB safety copy). If the browser storage is full, the sale is still refused as before, but the vault keeps it so it can be put back from the Data page.

Tested by tests-charge.js (75 checks), tests-perf.js, tests-datasafety.js, tests-escape.js, tests-legacy.js and tests-sw.js. The page also loads in tests-pages.js.

New in Phase 4: a small chip next to the title that says how many orders are waiting to sync (for example 4 orders waiting to sync, or Offline · 2 waiting, or Sync problem). It shows only when this device is signed in to the cloud and there is something to say. It checks at most every 20 seconds and only looks at sales and shifts, because checking every list reads and compares all orders. I could not measure its real cost here, because that needs a signed in Firebase session.

Speed: the speed test opens the POS with 6,000 saved orders and passes. About 6,000 orders is also roughly where the 5 MB storage limit is reached, so storage runs out before speed becomes the problem. The storage forecast in the Data page tells you how close you are.

Refund and delete in the POS now ask for the Manager PIN when one is set (Phase 3).

Tested by tests-pos-update.js (28 checks): editing an order line (quantity, note, size, remove), the Change box (Change, Still needed, marked red, the big change on the done screen), and the sync chip.

Not built: a daily close lock and branch support. See the root STATUS.md.

Roles and buttons (3 December 2026): on a cashier phone the Orders list shows only today's orders and no day total, and the earlier and later day arrows are hidden. The Menu link in the top bar is hidden for cashiers. The links in the top bar and the text buttons (Cancel, Rest, Split payment and so on) are now bordered buttons.

Google Sheets (3 December 2026): loads shared/js/sheets.js, so a phone set up for it sends its orders to the sheet in the background. Nothing on this screen changes. When an order is deleted here, the sheet row is marked Deleted.

Look (3 December 2026): same header and headings as every page (shared/css/ui.css). Header buttons are Home (hidden here, the logo goes Home) and Shift.

POS update (7 December 2026): (1) Orders are grouped by menu section (heading and dashed line when there is more than one) in the order panel, Orders and on receipts and tickets. A section's option groups (Type, Sugar...) show in the item sheet under the size (a required group starts on its first choice, an optional one on none; tap a chosen optional choice again to clear it), in the cart, in the line editor, in Orders and on the receipt. An item with option groups always opens its sheet (it is not added with one tap); a barcode scan adds the first choices. Two different choices are two lines. (2) Refund is gone. Orders shows Mark corrected and Correct order for orders of the open shift (an order of a closed shift says it cannot be corrected here). Both ask for a reason and the Manager PIN. Correct order opens the order again and marks the old one Corrected when the new one is completed (charge.js: markCorrected). The Orders list shows a Corrected badge. (3) New Out of stock button next to Drawer (always shown, with a count when something is out). It opens a searchable list of all items by section with a switch each; switching is instant and kept (no menu change, so cashiers can use it). Out of stock items are greyed with the label Out of stock and cannot be added (list, scanner, Add in the sheet if it was switched on another phone meanwhile). The page asks to refresh when another phone changes the list (data-uses has avail).

Categories (7 December 2026): the order panel, Orders and the receipts group by category (Drinks, Food... in the Menu app's order, a dashed line between, no category under Other last), not by section.

Update on 7 December 2026: Charge pop-ups, kitchen, copies, receipt number

charge.js: Charge now asks two things before a sale is saved: Read the order back (items with options and notes, customer, total; Yes, that is right / Back) and Confirm payment (paid by, cash received, change, to pay; Charge / Back). Then the same guards as before (manual discount PIN, big money) and the beeper and table pop-up. The saved sale is sent to the kitchen (MBKitchen.send, a corrected order updates its ticket). The corrected order is marked with markCorrected(..., true, true) so its ticket is not voided.

Done screen: a kitchen line (Sending to kitchen... / Sent to kitchen / Not sent ... with Retry), checked every second for up to 30 seconds, then "Not sent yet" with Retry. Two copy buttons: Print Bar Copy (the receipt with BAR COPY) and Print Kitchen Copy (food only, only when the order has food). After a copy has printed the button says Print Again. The customer receipt still prints automatically and Print again is still there.

index.html: loads kitchen.js. Done-screen styles (.kst, .copies, .cb-body).

Files touched: apps/pos/charge.js, apps/pos/index.html, shared/js/kitchen.js (used), shared/js/shift-lib.js (used).
Data touched: marinabays_kitchen_v1 (tickets), the sale's new receipt number (rno).

Before you rely on it:
- On a real POS: Charge shows the two pop-ups in order, Back returns to the order, nothing is saved until Charge.
- Check Sent to kitchen on the done screen with the kitchen tablet signed in. Turn the Wi-Fi off and check the line says Not sent and Retry works when it comes back.
- Print Bar Copy and Print Kitchen Copy on the printer. The label changes to Print Again after printing.
- Orders, Receipts, Sheets and Correct order with the new receipt numbers (tests pass; try it once on the device).

Update on 10 December 2026 (hardening Phase 0, safety net): The page now also loads problems.js so a broken saved order is skipped instead of crashing the page. No other change.

Update on 11 December 2026 (hardening Phase 1, sales can never be erased): Delete order asks for a reason first and marks the order Deleted. The order id is fixed before Charge so a double tap or a retry after a full storage saves one order. Activity log lines for corrections and discounts keep before and after values.

Update on 11 December 2026 (hardening Phase 2, inventory that follows every sale): After a sale that takes an item down to its low limit, one short message shows. It never delays or stops the sale. The order now carries the stock it used.

Update on 13 December 2026 (hardening Phase 3, reports, receipts and legal): A privacy notice shows once per phone when a customer name is first saved. A bar shows receipts that did not print, with Print again. Print again after a good print is marked REPRINT.
