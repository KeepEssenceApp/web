web#335: the + of a phone's bottom row, held for half a second, opens the box to write in and reads no clipboard.

Taken 2026-12-14 on Linux, Playwright's headless Chromium, 360 x 780 (a Galaxy S23's width), Pixel 7 emulation,
against the in-memory stand-in of the core (dev/fake-core.mjs). Not a real phone, and no keyboard is drawn.
"before": main at 8ee2fdd (what v1.49.1 is). "after": commit 6eacf74 of fix/hold-plus-write-335.
The clipboard is a stand-in that holds one link and counts how often it is read.

1-plus-held-700ms-link-on-clipboard: a finger down on the + for 700 ms, then lifted.
   before: the clipboard is read once, a card is added (7 -> 8), the notice of the save is up.
   after:  the layer is open with the box focused, the clipboard is read 0 times, 7 cards -> 7, no notice.
2-after-undo: the + pressed, then Undo.
   before: the sentence alone.  after: the sentence with "写一段" / "Write something".
3-getting-started: /start, the first step's sentence on a phone.
