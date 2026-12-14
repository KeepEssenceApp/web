# web#363: Getting started on a desktop, before and after

Headless Chromium against the fake core, signed in with the manage tier. `before/` is `main` at `7f78804`, `after/` is the fix.
Each folder: 1024x768, 1280x720, 1440x900 x zh, en x top, middle, end (18 pictures) and `readings.txt`
(where the row is, where the page's words begin, which lines of the page have a part under the row).
Made with `KE_SHOTS=<folder> npx playwright test e2e/web-363.spec.ts --project=desktop`.
