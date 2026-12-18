# web#479: the item's page on a phone, four things — before and after

A phone 360 wide (732 of the page showing, as the tester's S23), light and dark, headless Chromium 159, the stand-in
core (`dev/fake-core.mjs`), no real content. `shots-479.mjs <BASE_URL> <OUT_DIR>` takes them.

- `before/`: `main` at `aac2091` (v1.64.0's pages).
- `after/`: PR web#480 (`7c8617d`) with PR web#481 (`4c510af`, a shut select's words in the middle of its height).

| Picture | What it shows |
| --- | --- |
| `1-back-pressed-box`, `1-address-pressed-box` | The dashed line is the box that is pressed: the way back and the address in "Original". |
| `2-original-address` | The address, with the arrow that leaves after it. |
| `3-select-open` | A select opened, the page following the system. **Before, nothing is seen opened: the list is the system's, and a headless Chromium does not draw it.** |
| `3-select-open-page-<x>-system-<y>` | The same with the page naming a theme the system does not have. |
| `4-scrolled-by-hand-to-612` | The page scrolled by hand to 612, where the tester saw the actions over "聊聊这一条". The stand-in's page is short: 612 is its end. |
| `4-chat-brought-into-view`, `4-last-row-brought-into-view` | Brought into view by the page (`scrollIntoView`, as the keyboard does). |
| `4-end-of-page` | The end of the page. |
