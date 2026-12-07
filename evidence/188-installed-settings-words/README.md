# web#188 (PR web#200): the three sentences in the installed copy — pictures

Taken on the PR's head `d9154d9c94a131808866efb44290915330e9bffa` (2026-12-08 03:17–03:30 AEDT, on ms) by cases 70 to
72b of `e2e/notify-stopped.spec.ts`: Playwright's Chromium, a stand-in for the browser's push layer, the fake core.
"Installed" is the browser saying that the page stands alone (`navigator.standalone`), and the device goes by the
browser's name: an Android phone (70), an iPhone (71), an iPad that says it is a Mac and has touch points (72), an iPad
that says so (72b). **Not a real phone**: what a real phone lists under its icon and in its settings is not shown here.

`phone` = Pixel 7's width (412 px); `desktop` = 1280 × 860 (the same page on a wide screen).

| Key | Where | 中文 | English |
|---|---|---|---|
| `notify.off_here` | the strip | `70-installed-android-strip-off-zh-phone.png` | `70-installed-android-strip-off-en-phone.png` |
| `notify.off_here` | Notifications | `70-installed-android-settings-off-zh-phone.png` | `70-installed-android-settings-off-en-phone.png` |
| `notify.off_here_never` | Notifications | `71-installed-iphone-settings-off-never-zh-phone.png` | `71-installed-iphone-settings-off-never-en-phone.png` |
| `notify.stays_off` | Notifications | `72-installed-ipad-settings-stays-off-zh-phone.png` | `72-installed-ipad-settings-stays-off-en-phone.png` |
| `notify.stays_off` | the strip | `72b-installed-ipad-strip-stays-off-zh-phone.png` | `72b-installed-ipad-strip-stays-off-en-phone.png` |

The same names ending in `-desktop.png` are the wide screen.
