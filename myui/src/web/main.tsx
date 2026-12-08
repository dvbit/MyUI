import { render } from "solid-js/web";
import { App } from "./App";
import { lang } from "./i18n";
import { startLive } from "./store";
import "./styles.css";

document.documentElement.lang = lang();

// The household's style (theme.css in the add-on config folder) loads last, so its tokens win.
const theme = document.createElement("link");
theme.rel = "stylesheet";
theme.href = new URL("theme.css", document.baseURI).href;
document.head.append(theme);

startLive();
render(() => <App />, document.getElementById("root")!);
