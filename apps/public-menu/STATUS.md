Status: Public menu

Checked on 2 December 2026, after Phase 2.

The page customers see when they scan the QR code. It reads one public document from Firebase and has no sign in.

It shows only what menu-snapshot.js lets through. Text from the menu is escaped, so a bad item name cannot run a script.

Tested by tests-dom.js, tests-public.js and tests-legacy.js.

It has no security needs of its own beyond the escaping, since it is public and read only.

Roles (3 December 2026): not changed. It is the public page for customers, so it has no lock and no roles.
