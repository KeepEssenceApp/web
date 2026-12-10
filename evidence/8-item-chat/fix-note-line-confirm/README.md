# The small web `fix:` after web#264 (project#8 c7579953441, c7573349527)

Taken on the fix's commit `84163e8` (branch `fix/note-line-saved-by-you-and-clear-button-8`, on `main` `99b4168b`), from the
local fake core (made-up content), Chromium with a phone's viewport at 2x. Not a real phone: the "keyboard up" pictures are a
shorter viewport, not a real keyboard.

| file | what |
|---|---|
| `01-new-confirm-keyboard-up-{zh,en}-390.png` | The question of "new conversation", 390 wide, the height left with the keyboard up (470). Measured from the red button's lower edge to the composer's upper edge: zh 12.2px, en 13.0px. |
| `01-new-confirm-keyboard-up-{zh,en}-320.png` | The same, 320 wide, 360 high: zh 12.6px, en 12.8px. On this height the first line of the red sentence is above what is seen; the two buttons are whole. |
| `02-note-top-line-{zh,en}-390.png` | The top line of a note pasted back (`n3` of the seed): `2026年11月28日 · 阿深 · 你存的` / `28 November 2026 · 阿深 · saved by you`, one line. |
| `03-note-digest-line-{zh,en}-390.png` | The line that leads to the daily digest (`n1`): `出自12月8日周二的每日摘要` / `From the daily digest of Tue 8 December`. |
