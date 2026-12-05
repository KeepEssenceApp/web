# web#140, the revision after KE QA's return (2026-12-05, 13:40Z to 14:22Z)

Evidence only, not part of the app. Browser cases (Playwright, Chromium, desktop 1280 px and phone width) against the
repository's stand-in core on this Mac; every item is made up. Local paths in the logs are written `<web>` (the
worktree of the pull request) and `<run>` (a folder outside the repository).

- `before-f5054f61-qa-cases.log`: KE QA's two cases (pull request comment 7438729914; in `e2e/web-137.spec.ts` their
  titles carry `QA on web#140`) against a build of `f5054f61`, the head QA returned: 4 of 4 fail.
  - Case 1, phone: 0 cards where 3 are expected. Case 1, desktop: the numbers of the column beside the list are not on
    the page (the column shows its error).
  - Case 2, both widths: the item saved while the page was behind another app is not on the list.
- `after-web-137-spec.log`: the whole of `e2e/web-137.spec.ts` against a build of `0c8757b1`: 14 of 14 pass.
- `after-full-suite.log`: the whole suite against that build: 1,454 passed, 186 skipped (cases that skip themselves at
  the width they are not written for), 0 failed, 28.3 min, one worker.
- `run-spec.sh`: how they were run. The "before" build is a copy of `dist/` and `dev/fake-core.mjs` made at `f5054f61`.

Not shown by this: a real iPhone, the page kept on the phone's main screen, a real core, production. The simulator run
in the folder above this one was made on `f5054f61` and was not repeated on `0c8757b1`.
