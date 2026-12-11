# web#276: the frame of an item's only picture is as wide as the picture is drawn

Pictures of commit `70a9588` (and, named `before-…`, of `main` `8f5fe8f` without the fix), taken in Chromium with a
phone's viewport, 360 by 780 CSS px at 3x (the size of the S23 the fault was seen on), Chinese, light scheme, against the
fake core with made-up data. **Not a real phone, not a real account.** The pictures inside are made up: two colours
meeting on a slant inside a dark rim, so that it shows at a glance whether every side of the picture is there.

| file | what | frame (left, width × height) | picture's box |
|---|---|---|---|
| `before-01-tall-1080x2250-zh-360-top` / `-bottom` | before: one tall picture (1080×2250) | 39, 282 × 548 | 280 × 546, the picture about 262 wide in its middle |
| `01-tall-1080x2250-zh-360-top` / `-bottom` | after: the same picture | 39, 263.11 × 545.97 | 261.11 × 543.97 |
| `02-landscape-1600x900-zh-360` | one wide picture (1600×900) | 39, 282 × 159.5 | 280 × 157.5 |
| `03-square-1080x1080-zh-360` | one square picture (1080×1080) | 39, 282 × 282 | 280 × 280 |
| `04-cannot-be-had-zh-360` | one picture whose file is gone | 39, 282 × 211.5 | none |
| `05-three-for-the-left-edge-zh-360` | three (each 1080×2250), for the left edge | first square 39, 90 × 90 | 88 × 88, cut square |

The words above the pictures start at 39 and are 282 wide. 70vh is 546. `02` to `05` measure the same with and without
the fix. `-top` has the top of the picture under the words above it; `-bottom` is scrolled until its bottom edge is above
the buttons.
