/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Starting menu for Marina Bay's Cafe.
   This file is only the starting point. Once you change the menu inside the app (Menu editor),
   the app keeps its own copy on that device and uses that instead.

   categories   : the sections of the menu. "sizes" is the list of size names offered when you add a new item.
   items        : each item has one or more "options" (a size or version, with its price).
                  best = best seller, soldOut = hidden from ordering, check = price still needs checking.
   lid          : which lid the section uses: "flat", "dome" (round, for frappe) or "none". Hot drinks always use the black lid.
   addonGroups  : the "Ship Upgrades". "cats" says which categories can use that group.
   To add or remove things by hand, copy one line and change it. Keep every id unique. */
window.MB_DEFAULT_MENU = {
  categories: [],
  items: [],
  addonGroups: []
};
