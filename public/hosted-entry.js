// Entry of the version that runs on our own server: log in, then start the app.
import { installClaude } from "./js/hosted.js";
if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
(async () => { await installClaude(); await import("./app.js"); })();
