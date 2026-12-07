/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Starting inventory, laid out like the paper sheets (Bar, Stockroom, Kitchen) from "Updated last July 9, 2026".
   layout: 2 marks this list; a device with an older list is moved over to it automatically (counts are kept for items with the same name).
   group: "Bar", "Stockroom" or "Kitchen · <area>". The part before the dot is the sheet it belongs to.
   qty: 0 = out of stock, null = not counted yet. Keep every id unique. */
window.MB_DEFAULT_INVENTORY = {
  layout: 2,
  countedOn: "",
  items: []
};
