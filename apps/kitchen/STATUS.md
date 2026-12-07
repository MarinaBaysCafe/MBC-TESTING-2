Status: Kitchen screen (new, 7 December 2026)

Second screen for the kitchen tablet, mirrored to a monitor through HDMI. It shows the food of each order (from the POS, through the cloud) as tickets.

What it does: three tickets at a time, +N in queue, Done (removes the ticket), Recall (the last 5 done tickets, Put back), red after 60 minutes, UPDATED with changed lines highlighted, CANCELLED struck through, red VOID for corrected or deleted orders. The screen stays on (Screen Wake Lock; a warning when the browser cannot). It reads the kitchen list every 1.5 seconds and redraws the ages every 30 seconds.

Sign in: it needs a signed-in staff account (cashier or manager, or owner). Signed out, not on the staff list, or the staff list cannot be checked yet: a clear message instead of an empty screen. It is not manager only, so a cashier account may use it.

Files: index.html (page, styles and script), manifest.webmanifest (Add to Home screen). Logic is in shared/js/kitchen.js.
Data touched: marinabays_kitchen_v1 (done and open tickets; it writes only when Done or Recall is pressed).

Before you rely on it:
- Set up the tablet as in README (Kitchen screen setup). Check the message for a signed-out tablet and for an account not on the staff list.
- On the tablet and on the HDMI monitor in landscape: the three tickets fit, the text is readable from a distance, the screen does not sleep.
- Check a correction (UPDATED) and a mark corrected (VOID) show up on the tablet.
- Open issues: the kitchen food rule is "not a drink group" (Pastries, Rice go to the kitchen); a ticket changed on two phones at the same time keeps the last save; the monitor is only mirrored from the tablet, not a separate device.
