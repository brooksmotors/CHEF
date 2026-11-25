// Entry of the version that runs on our own server: log in, then start the app.
import { installClaude } from "./js/hosted.js";
(async () => { await installClaude(); await import("./app.js"); })();
