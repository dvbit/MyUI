import { render } from "solid-js/web";
import { App } from "./App";
import { lang } from "./i18n";
import { startLive } from "./store";
import "./styles.css";

document.documentElement.lang = lang();
startLive();
render(() => <App />, document.getElementById("root")!);
