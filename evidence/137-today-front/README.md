# web#137: simulator run of 2026-12-05 (12:51Z to 12:56Z)

Evidence only, not part of the app. iPhone 12 Pro simulator, iOS 27.0, Safari, a simulator made for this run and deleted
after it. The app is the build of `f5054f61` behind the repository's stand-in core on this Mac; every item is made up.

- `steps.log`: what was done and when, with the number of requests for Today's list the stand-in core had had.
- `events.log`: what Safari reported to a page when it went behind Settings and came back, twice.
- `b1-today-open.png`: Today, two analyses, nothing waiting ("0 条在等").
- `b2-today-back.png`: back from Settings after a link was saved by another device of the account: "1 条在等", not loaded again.
- `c1-nothing-waiting.png`: that item analysed, nothing waiting again.
- `c3-back-core-unreachable-9s.png`: back from Settings with the stand-in core stopped, nine seconds on: the list as it was, no error.
- `run-sim.sh`, `run-events.sh`, `log-server.mjs`: how it was run.

Not shown by this: a real iPhone, and the page kept on the phone's main screen.
