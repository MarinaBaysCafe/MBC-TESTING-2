Status: Sync

Checked on 2 December 2026, after Phase 4.

Sign in with Google and see the cloud sync status. Orders sync as one Firestore document per order, so two phones do not overwrite each other's orders.

firestore.rules was rewritten in Phase 3 with roles. Owners are the emails listed in owners(), and the example owner@gmail.com must be replaced. Other people are added in the Firestore Data tab as a document in a collection named staff, with the person's lowercase email as the document ID and a role field of manager or cashier. A manager can read and write everything and publish the public menu. A cashier can read everything and write only sales, shifts, money counts, daily stock, stock log, inventory and expenses. Removing the staff document cuts that person off. A staff1@gmail.com style account that worked before now needs a staff document.

The rules cannot see inside an order, so refunds and deletes are protected by the Manager PIN on the device, not by the cloud. The rules were checked by tests-rules.js (18 checks on brackets, names, and that the lists match the app). They were not run in the Firebase emulator, because it needs a download that this environment blocks. Before publishing, try them in the Rules Playground, and sign in with a cashier account on a second phone to make sure syncing still works there.

The app screens do not show the signed in role yet.

New in Phase 4: MBCloud.pending() can take a list of names, for example pending(['sales', 'shifts']), so a page can check only those lists. The POS uses this for its waiting to sync chip.

Roles (3 December 2026): after signing in, the app looks up the signed in account in the staff list and keeps the answer on the phone. The Sync page now shows it, for example Signed in as anna@gmail.com (Cashier). The lookup is in cloud.js (getRole): a line in the staff list gives manager or cashier. No line, but the account can list the staff, means owner. No line and it cannot list means not on the staff list, which is treated like a cashier. If the phone is offline the last saved role is kept. Signing out does not clear the saved role, so a cashier cannot get the manager screens by signing out. Signing in with an owner or manager account on that phone lifts it. The note above that the screens do not show the role is out of date.

Look (3 December 2026): same header and headings as every page (shared/css/ui.css). Header buttons are Home only. The extra "Sign in" label above the Sign in with Google button is gone.

POS update (7 December 2026): new synced list avail (sync_avail) for out of stock items; cashiers can write it. Fixed a sync bug that was already there: a phone that had not changed a record ignored a newer version from another phone and uploaded its old copy over it (menu, settings, sales, shifts, counter, recipes). See shared/STATUS.md. Publish the new firestore.rules.
