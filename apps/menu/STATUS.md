Status: Menu editor

Checked on 2 December 2026, after Phase 2.

Edit categories, items, sizes, prices and add-ons. It can publish a safe copy of the menu for the public menu page. The publish copy has no costs, recipes or stock.

The starting menu in shared/js/menu-default.js is empty on purpose. In this test build you add the items yourself.

Tested by tests-dom.js (publish box) and tests-public.js. The menu tests now use a sample menu from tests/fixtures.js.

The PIN lock is on this page. The PIN is checked on the phone only, and there are no roles yet, so every signed in staff account can do everything. That is planned for Phase 3.

Roles (3 December 2026): this page is now for the owner and managers. A cashier phone sees a "Managers only" screen with a Back to home button, and a Manager PIN button when a Manager PIN is set (it opens the page for 10 minutes). It is the same for a phone signed in with an account that is not on the staff list. Phones that never signed in are not limited. See shared/STATUS.md for how roles work. This also covers Publish menu, which a cashier could not use anyway (the cloud rules refuse it). The Preview and Print QR code links are now buttons.

Look (3 December 2026): same header and headings as every page (shared/css/ui.css). Header buttons are Home and POS.

POS update (7 December 2026): items can be moved up and down inside a section (pick the section on the Items tab; the order is the POS order). A section has Option groups (name, choices separated by commas, required or optional; duplicates and empty choices are dropped, a group needs a name and a choice). The group list for a section is built from the groups already in the menu (there is no fixed Drinks or Food list), and a new section starts with no group. The Sold out box is now Out of stock and shares the list with the POS button. The CSV has an Out of stock column. Lid is labelled Lid (for stock counts). The page also reacts when out of stock changes on another phone (data-uses has avail).

Categories (7 December 2026): the Sections tab starts with a Categories list (add, rename inline, delete, move up and down; each shows how many sections it has). Renaming renames it on all its sections; a duplicate name is refused; deleting asks first and leaves the sections without a category. A section picks its category from a box (No category, the list, or + New category...). The old Group text box with fixed suggestions is gone. Replaces the earlier line about the group list being built from the sections.

Overhaul (8 December 2026): the editor goes Category, Section, Item. Tabs are Menu, Add-ons and Data. A blank menu starts with Drinks, Food, Pastries or your own category. A category has a kind (Drinks, Food, Other) and a "Send to the kitchen screen" switch. A section has choices (like Type: Hot or Iced) and usual sizes, and lists its items. A drink item has sizes with a lid for each size; a food item has types or flavors with prices. An add-on group says if the bar or the kitchen makes it. Search and "prices to check" are on the first screen. Old menus open as they were. See STATUS.md in the main folder for the data fields.
