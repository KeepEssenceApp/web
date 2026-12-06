// The page at `/save`, built apart from the app (`save.html`): see `Page.tsx`.
import { render } from "preact";
import "../../design/tokens.css";
import "../styles/app.css";
import "../styles/save-link.css";
import { SaveLinkPage } from "./Page";

render(
  <div class="app">
    <SaveLinkPage />
  </div>,
  document.getElementById("app")!,
);
