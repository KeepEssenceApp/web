import { render } from "preact";
import "../design/tokens.css";
import "./styles/app.css";
import { App } from "./App";
import { askAtStart } from "./install-entry";
import { go } from "./router";
import { watchNarrowPresses } from "./narrow-title";
import { watchSecondPresses } from "./second-press";
import { refresh, watchSession } from "./session";

// Before anything is drawn: what the site published about the iPhone shortcut, on a phone that has the card on Today.
askAtStart();
watchSession();
watchNarrowPresses();
watchSecondPresses();
render(<App />, document.getElementById("app")!);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  // A notification arrived while the page is open, or one was pressed.
  navigator.serviceWorker.addEventListener("message", (ev) => {
    if (ev.data?.type === "refresh") refresh.set((n) => n + 1);
    if (ev.data?.type === "open" && typeof ev.data.url === "string" && ev.data.url.startsWith("/")) go(ev.data.url);
  });
}
