# web#186: the five rows that say 「没读出来」 / "Couldn't read" — pictures

Taken on the PR's head `3fe16c4d248680c333189beaefeba526da3191bb` (2026-12-08 02:01 AEDT, on ms), in a detached
checkout of that commit: the PR's branch was not touched. Chromium of Playwright, against the fake core, with made-up
items (the samples of `e2e/unreadable-mark.spec.ts`: four that could not be read, with a title and without, for each of
the two ways an item comes out as not read; two that were read, with a title and without). Not a real phone, not a real
core. The file that took them is `zz-186-pictures.spec.ts`, beside this page; it is not part of the PR.

`phone` = Pixel 7 (412 px wide), `desktop` = 1280 × 860. A name ending in `-page` is the whole page the place stands
on; the same name without it is that place alone.

| Place | 中文 | English |
|---|---|---|
| 1. 「今天处理过的」 a line of Handled today (`Today.tsx`) | `1-handled-today-zh-phone.png`, `…-zh-desktop.png` | `1-handled-today-en-phone.png`, `…-en-desktop.png` |
| 2. 精读队列 a row of the deep-read queue in Notes (`QueueRow`) | `2-queue-row-notes-zh-phone.png`, `…-zh-desktop.png` | `2-queue-row-notes-en-phone.png`, `…-en-desktop.png` |
| 3. the short list beside Notes (`Panels.tsx`; a wide screen only) | `3-queue-short-list-zh-desktop.png` | `3-queue-short-list-en-desktop.png` |
| 4. 每日摘要 a line worth a deep dive (`WorthCard`) | `4-digest-worth-zh-phone.png`, `…-zh-desktop.png` | `4-digest-worth-en-phone.png`, `…-en-desktop.png` |
| 5. 每日摘要 a line of the rest (`RestLine`) | `5-digest-rest-zh-phone.png`, `…-zh-desktop.png` | `5-digest-rest-en-phone.png`, `…-en-desktop.png` |

In every picture the rows that could not be read carry the mark and the rows that were read do not; the two rows
without a title carry the same name (「你存的网页」 / "A page you saved"), and only the mark tells them apart.

On the phone, in `1-handled-today-*-phone.png`, the lower rows are under the page's own round save bar: that bar stands
over the page on the real screen too. The whole page is in `1-handled-today-*-phone-page.png`.
