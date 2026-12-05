# web#87, the Android way of the first-run layer: pictures (no code)

Taken 2026-12-05 from commit `533e61aa8a69e38b614dd4ec9f321466f6a78197` (branch `feat/first-run-android-install-105`), built
and run behind the fake of the contract, in headless Chromium saying it is Chrome on an Android phone. Not a real phone:
nothing was installed, the browser's prompt and "installed" are events the probe sent, and "opened as the installed
app" is the page being told so. Width 360 px (a Samsung S23's), and 320 px for the two `320px` pictures.

| picture | what it shows |
|---|---|
| `1-first-entry` | a never-saved account opens Today: the layer, the install first, saving on this page second; no card behind |
| `2-no-prompt-fold-open` | the button pressed where the browser offers no prompt: the fold opens with the notice and two steps |
| `3-installed-in-place` | once installed in this visit: only that is said, the layer stays |
| `4-opened-as-installed-app` | opened as the installed app: only that is said, no button |
| `5-layer-closed-card-on-page` | the layer closed: the install card is on the page, with its own "not now" |
| `6-web-way` (zh) | the second way, unchanged |
| `7-first-item-one-sentence` (zh) | the first item came in from elsewhere: one sentence, the layer gone |
| `8-320px-first-entry`, `9-320px-fold-open` | the same at 320 px |
| `zh-dark-1`, `zh-dark-2` | first entry and the open fold, dark |
