# Orders in Google Sheets: setup

Every order the cafe saves can also be written to a Google Sheet, one row per item. The sheet is a **report copy**. The app and Firestore stay the real record. Changing the sheet by hand changes nothing in the app.

## 1. Make the sheet and the script (about 10 minutes, once)

1. Go to sheets.google.com and make a new sheet. Name it, for example, `Marina Bay's Cafe orders`.
2. Menu **Extensions, Apps Script**.
3. Delete what is there. Open `Code.gs` from this folder, copy all of it, and paste it in. Press **Save**.
4. Make the secret code: in Apps Script open **Project Settings** (the gear), scroll to **Script properties**, press **Add script property**. Name it `TOKEN`. For the value type a long random code, for example 20 or more letters and numbers. Save. Keep this code; the phones need it.
5. Press **Deploy, New deployment**. Press the gear next to "Select type" and choose **Web app**.
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Press **Deploy**. Allow the permissions Google asks for (it says the app is not verified: press Advanced, then continue).
6. Copy the **Web app URL**. It starts with `https://script.google.com/macros/s/` and ends with `/exec`.

"Anyone" only means anyone who has both the address and the secret code can send rows. Do not share them. If a phone is lost, change `TOKEN` in step 4 and save a new deployment version (Deploy, Manage deployments, Edit, New version), then enter the new code on the other phones.

## 2. Turn it on, on each phone

On a manager phone (or a cashier phone that a manager has unlocked with the Manager PIN): open **Backup and reset** (Data), find **Google Sheets**, paste the **Web app URL** and the **Secret code**, tick **Send orders to Google Sheets**, press **Save**, then **Test connection**.

Every phone that takes orders should be set up, so each order is sent as soon as there is internet. The address and the code stay on that phone only. They are not in backups and not in cloud sync.

To fill the sheet with orders from before today, press **Send past orders**.

## What the sheet looks like

One row per item. The order totals (gross, discount, net, payment, discounts used) are on the **first row of each order only**, so a sum of the column is never counted twice. The columns are:
Order ID, Order no., Date, Time, Shift, POS, Cashier, Type, Customer, Beeper, Table, Line, Item, Size, Add-ons, Note, Qty, Unit price, Line discount, Line total, Order gross, Order discount, Order net, Payment, Discounts used, Status, Corrected at, Owner order.

- **Status** is Paid, Corrected or Deleted. A correction sends the order again and the rows are replaced. Choices from the menu section (for example Iced) are listed first in the Add-ons column. A deleted order keeps its rows and says Deleted.
- Do not rename the **Status** header or move column A (Order ID); the script needs both.
- Sending twice never doubles anything. The script replaces the rows of an order it already has.
- A Google Sheet holds 10 million cells. With 28 columns that is hundreds of thousands of rows. Start a new sheet each year if you want to stay far from that.

## Good to know

- If the phone is offline, orders wait and go when it is back online (the app tries again every 30 seconds and when the internet returns). The Data page shows how many are waiting and the last problem.
- A deleted order is marked in the sheet only by the phone that deleted it, and only if that phone sends to the sheet.
- The sheet is not a second backup of the app. Use Backup in the app for that.
