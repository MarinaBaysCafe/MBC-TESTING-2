Status: Settings

Checked on 2 December 2026, after Phase 3.

Auto-print, payment methods, discounts, VAT, discount rules and the inventory units. Reset settings only touches these settings, and it has an undo.

A fresh install starts with Cash only, no discounts and no beeper or table numbers. The README still says the beeper and table default to 1 to 12, which is not true in the code. Either the README or the default should be changed.

Tested by tests-settings.js (23 checks), tests-escape.js and tests-util.js. The tests now bring their own sample settings (tests/fixtures.js).

The PIN lock is on this page. The PIN is checked on the phone only, and there are no roles yet, so every signed in staff account can do everything. That is planned for Phase 3.

The Activity log on this page now adds manager PIN to the lines a manager PIN approved.

Roles (3 December 2026): this page is now for the owner and managers. A cashier phone sees a "Managers only" screen with a Back to home button, and a Manager PIN button when a Manager PIN is set (it opens the page for 10 minutes). It is the same for a phone signed in with an account that is not on the staff list. Phones that never signed in are not limited. See shared/STATUS.md for how roles work.

Look (3 December 2026): fixed the cards being squeezed and cut off on a phone (they are now inside <main> so the page scrolls). Same header as every page, with a Home button instead of a back arrow.

POS update (7 December 2026): the Activity log text says Corrections, deletes and manual discounts (lines written before keep the words they were written with).

Update on 10 December 2026 (hardening Phase 0, safety net): New About this app card showing the version. Nothing else changed.

Update on 11 December 2026 (hardening Phase 1, sales can never be erased): The activity log shows before and after values.

Update on 11 December 2026 (hardening Phase 2, inventory that follows every sale): New Stock reasons card: the waste and adjustment reasons, one per line. Empty means the built in list.

Update on 13 December 2026 (hardening Phase 3, reports, receipts and legal): New Policies card with the privacy notice, terms and refund policy (drafts to start, not legal advice).
