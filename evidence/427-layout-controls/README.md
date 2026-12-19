# web#427, the second step, part B1: what is pressed (PR web#507)

`before/` is PR web#506's head (`7c6946b`, merged since: `main` with the wider reading, B2), `after/` is PR web#507's
branch at `708d3be` (`07c` at `30db13e`). 94 pictures each (`07c` and `18` at 1440 and 1920 only): 360×780, 390×844, 1024×768, 1440×900, 1920×1080,
light and dark. So what differs between the two is B1 alone: the buttons, their pictures, the arrow of the handled
line, the line of a box, the dark fill, and the row at the foot standing as wide as the reading.

Headless Chromium on a Linux desktop, not a real device; this machine's Chinese font has no 500 weight, so 500 is
drawn as regular here and will look a little heavier on a real device. Made up content only. Taken with
`shots-427b.mjs <BASE_URL> <OUT_DIR> controls` against a stand-in core (`dev/fake-core.mjs`).

| picture | what it shows |
|---|---|
| `01-today…` | Today (a desktop: one item open beside it) |
| `02-item…top`, `03-item…foot` | an item: the row of buttons at the foot (a desktop: as wide as the reading, pictures on the three actions; a phone: no pictures) |
| `04-item…handled-foot` | an item that was dealt with: the line that says so over the row, both as wide as the reading |
| `05-…card` | the card that comes up from the bottom (a phone) / the deep-dive card (a desktop) |
| `07-notes`, `07b-note` | the notes and one note |
| `07c-deep-read` | an entry of the deep-dive queue, opened: what was read and what else was found are 44 letters wide at the most |
| `08-settings`, `09-settings-account` | the settings: small buttons, selects |
| `10-handled-shut`, `10b-handled-open` | Today's "handled" line: its arrow, shut and open |
| `11-all-clear` | Today with nothing left (KE v2 用户体验 asked for 1440 and 1920, light: the drawing is not made larger by the wider column) |
| `12-notice…` | the notice and its "Undo" |
| `13-plus-box`, `14-search-open`, `15-feedback-select-and-box`, `16-door` | boxes to write in: their line is the card's line, like a select's |
| `17-calendar` | the month's page (asked for with `11`: its right column is as wide as the reading) |
| `18-digest-foot` | the daily digest beside its rows: the row at the foot ("Read, good night") ends at the reading's right edge |
