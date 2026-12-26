# web#427: the dark ground's faint fill is read from the token (spec#94), pictures before and after

Emulated, NOT a real device: Playwright 1.65.1's Chromium 159.0.8154.6, headless, on imac. The phone is the
descriptor "Galaxy S24" (360x780, DPR 3, touch, Android UA; this Playwright has no "Galaxy S23", the same choice as
internal-qa#194 c8104249023); the desktop is 1280x860. Every word in the pictures is made up; each build is served
by its own `dev/fake-core.mjs` on this machine. No credential, token or address of a person is in them.

- `before/`        `main` at `aa238c1c34f11f5bf0637ddadb2428eaef2e5eb7` (the layer in `src/styles/app.css` is there)
- `after/`         the pull request's head `478e79e900cc7b1ab1c336322fcadd59c2c466fe` (the layer is gone, the token has 12 %)
- `before-again/`  `main` a second time, served on another port: what differs between `before/` and `before-again/`
                   is the machine, not the change

In each: `today-light.png`, `today-dark.png` (Today with 5 items, the same five as internal-qa#194),
`item-dark.png` and `item-dark-quiet-button.png` (an item's page on the phone, dark; the button is "看过了"),
`desk-chosen-dark.png`, `desk-chosen-dark-card.png`, `desk-chosen-dark-quiet-button.png` (a desktop, dark, one card
open beside the list), and `numbers.json` (what getComputedStyle said, where the cards stand).

`shots-fill.mjs` and `inlock.sh` took them (one turn of the lock, 121 s). `measure-fill.mjs` and `fill-measure.json`
are the measure made for spec#94 before the token was written: the web's layer beside two ways of writing the token.
