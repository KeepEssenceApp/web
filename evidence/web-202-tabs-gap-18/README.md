# web#202: pictures and readings (no code)

The settings' tab bar at 360 and 320 px, Chinese and English, on the head of the web#202 PR
(`2966f99caca07f52e1ec5b919026abd1c5edb438`: the tabs 18 px apart from 346 to 365 px, 22 px elsewhere) and on
web#193's head (`73b05a044653dfdc419f3cb5e9914bf67848cb72`: 22 px everywhere).

**None of this is a real phone.** Taken 2026-12-08 05:00 AEDT on ms (Mac Studio, macOS 27.2.1) with Playwright
1.65.1's own headless Chromium 159.0.8154.6, opened as a Pixel 7 (2.625 device pixels to a CSS pixel) and made
360 and 320 px wide; each picture is the top 300 CSS px of the page, opened by its address. Made-up data (the
fake core's seed).

## The five with words on them (for 用户体验)

| file | what |
|---|---|
| `zh-360-account-ms-chromium-pingfang.png` | Chinese, 360 px: six tabs on one line, 14 px to spare (PingFang SC, 16 px a character) |
| `zh-320-account-ms-chromium-pingfang.png` | Chinese, 320 px: five tabs and 账户 under them, as on web#193's head (22 px there) |
| `en-360-assistants-ms-chromium-roboto.png` | English, 360 px, **Roboto**: four tabs and two, 13.62 px to spare on the first line |
| `en-320-assistants-ms-chromium-apple-typeface.png` | English, 320 px, the Mac's own typeface (.SF NS): three, two and one, as on web#193's head |
| `en-320-assistants-ms-chromium-roboto.png` | English, 320 px, Roboto: three and three, 4.23 px to spare on the second line, as on web#193's head |

Each says under the picture: the machine, the browser, the typeface the browser really drew the tabs' letters with
(read from the browser), the version, and what was read.

**Roboto is not on this Mac.** For the Roboto pictures the variable font of Google Fonts (`Roboto[wdth,wght].ttf`,
sha256 `d7598e12c5dbef095ff8272cfc55da0250bd07fbdecbac8a530b9b277872a134`) was loaded into the page when the
picture was taken, and the page's font was set to Roboto: what the app's own font stack comes to on an Android
phone (worked out from the stack; the English typeface of a real S23 has not been measured). The app itself is
not changed and loads no web font.

## The rest

- `<zh|en>-<360|320>-<page>-after.png`, `…-before.png`: the six pages in this Mac's typefaces (PingFang SC,
  .SF NS); "after" is the PR's head, "before" web#193's head. English at 360 px in .SF NS is four and two with
  0.16 px to spare: that is a Mac's typeface at a width no phone with that typeface has.
- `en-<360|320>-<page>-after-roboto.png`, `…-before-roboto.png`: the same in Roboto.
- `readings-after.json`, `readings-before.json`, `readings-after-roboto.json`, `readings-before-roboto.json`:
  for every picture the window, the bar's box, the gap, each tab's box and line, each line's last edge and what
  is left of the bar after it, and the typefaces read from the browser.

## Read (first line's spare, px)

| | web#193's head (22 px) | the PR's head |
|---|---|---|
| Chinese 360, PingFang SC | five + 账户, 48 | **one line, 14** |
| Chinese 320, PingFang SC | five + 账户, 8 | the same |
| English 360, Roboto | four + two, 1.62 | **four + two, 13.62** |
| English 360, .SF NS (no such phone) | three + three, 102.94 | four + two, 0.16 |
| English 320, .SF NS | three + two + one, 62.94 | the same |
| English 320, Roboto | three + three, 71.56 (second line 4.23) | the same |

The six tabs' widths in Roboto, with the room each keeps for its word in weight 600: 76.05, 40.09, 56.3, 87.94,
92.16, 59.67 (the first four 260.38). The same split on all six pages in every row above.
