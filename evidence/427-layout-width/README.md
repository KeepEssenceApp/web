# web#427, the second step, part B2: how wide the column beside a list reads (PR web#506)

`before/` is `main` (with web#500 and web#501), `after/` is the PR's branch with `main` merged in. 108 pictures each:
360×780, 1024×768, 1280×800, 1440×900, 1680×1050, 1920×1080, light and dark.

Headless Chromium on a Linux desktop, not a real device. Made up content only. Taken with
`../427-layout-controls/shots-427b.mjs <BASE_URL> <OUT_DIR> width` against a stand-in core (`dev/fake-core.mjs`).

| picture | what it shows |
|---|---|
| `01-item-panel-top` (`01-item-top` on a phone) | an item beside the list: the reading's width |
| `02-…-original-open-foot` | "Original" open, scrolled to the foot: the row of buttons is not wider than it was |
| `03-text-item-original` | an item that is a text, its original open |
| `04-note`, `05-note-foot` | a note: its words are 44 letters wide at the most |
| `06-digest` | the daily digest beside its rows |
| `07-settings`, `08-settings-account`, `09-settings-rules` | the settings beside their list |

The reading measured: 616 at 1024 (as before), 645 at 1280 (640 before), 765 at 1440, 800 from 1680. At 360 and
1024 wide nothing differs between before and after.
