# web#187 (PR web#199): "one more step" — pictures

Taken 2026-12-08 03:17–03:30 AEDT on ms by cases 60 to 66b of `e2e/notify-stopped.spec.ts`: Playwright's Chromium, a
stand-in for the browser's push layer, the fake core. **Not a real phone.**

They were taken on `d9154d9c94a131808866efb44290915330e9bffa`, the head of web#188 (PR web#200), which is this PR's
head `b43e722f4ed012ac8004ae6912c491bc70f4b1e0` with web#188's change on top. Every page shown is in a browser tab,
where web#188 changes nothing, so they are what this PR's head draws; they were not taken a second time on it.

`phone` = Pixel 7's width (412 px); `desktop` = 1280 × 860.

| What user experience asked to see | 中文 | English |
|---|---|---|
| 1. the cell in Notifications | `61-settings-one-more-zh-phone.png` | `61-settings-one-more-en-phone.png` |
| 2. the cell on the strip | `63-strip-one-more-zh-phone.png` | `63-strip-one-more-en-phone.png` |
| 3. the button while it waits (the hand-in held back) | `60-settings-connecting-zh-phone.png`; on the strip `63b-strip-connecting-zh-phone.png` | `60-settings-connecting-en-phone.png`; `63b-strip-connecting-en-phone.png` |
| 4. a press of the user's own at the limit: the button is back, and the sentence | `62-settings-limit-own-press-zh-phone.png` | `62-settings-limit-own-press-en-phone.png` |
| 5. the added cell, after 「还没开成」 (cto 7486769540): the same cell | `66-settings-one-more-after-not-on-yet-zh-phone.png`; on the strip `66b-strip-one-more-after-not-on-yet-zh-phone.png` | `66-settings-one-more-after-not-on-yet-en-phone.png`; `66b-strip-one-more-after-not-on-yet-en-phone.png` |

The same names ending in `-desktop.png` are the wide screen.
