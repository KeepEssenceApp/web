# web#190: the settings' tab bar wraps (pull request web#193)

Made-up data only (the fake core's seed). Taken 2026-12-08 01:14 AEDT on ms with Playwright's own headless Chromium
159.0.8154.6. "before" is `main` `6732be59` (with web#183); "after" is this branch at `89f20727` (the head after it,
`73b05a04`, changes one test file only). Phone pictures are a Pixel 7's (412 px wide, 2.625 device pixels to a CSS
pixel); 320 is the same phone made narrower. The typeface is this machine's (`.SF NS` for English, `PingFang SC` for
Chinese): a real phone's is not the same, so where a line ends can differ there.

- `<language>-<width>-<page>-after.png`, `-before.png`: the top of the phone's screen (down to 300 CSS px).
- `line-x4-…`: what is drawn under the current page's tab (its first 80 CSS px), each device pixel drawn 4 × 4.
- `en-761-notify-computer-…`: a computer's window at 761 px in English, whole.
- `readings-*.json`: every box `measure.mjs` read (both languages; phone 412 and 320; computer 1280, 1099, 900, 800, 761;
  the six pages). `table.py`, `figures.py` print them; `lines-under-current-tab.txt` is `pixels.py`'s output.
- `measure.mjs`, `make-evidence.py`, `pixels.py`: how these were made. None of them is a test: the cases are
  `e2e/web-190.spec.ts` and `tests/tabs-wrap.test.ts`.
