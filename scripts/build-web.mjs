// Builds the version for our own server (Railway, later the App Store wrapper):
// web/index.html with everything inside, plus a manifest. The icons in web/ are
// made from the logo by scripts/make-icons.mjs.
import fs from "node:fs";
import { bundle, styles } from "./lib.mjs";

const js = await bundle("public/hosted-entry.js");
// The two theme-color lines and the manifest below colour the phone's own status bar and start screen. The phone reads them
// before any CSS, so a token cannot work there: these are the kit's page colours, light and dark, written out.
const css = styles();
fs.mkdirSync("web", { recursive: true });
fs.writeFileSync("web/index.html", `<!doctype html>
<html lang="nl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)">
<meta name="theme-color" content="#f5f5f7" media="(prefers-color-scheme: light)">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Chef">
<title>Chef</title>
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icon-180.png">
<style>
${css}
</style>
</head>
<body>
<div id="app"></div>
<div id="timer-root"></div>
<div id="sheet-root"></div>
<div id="toast" role="status" aria-live="polite"></div>
<script>
${js}
</script>
<script src="/feedback.js" defer></script>
</body>
</html>
`);
// Feedback button (own script, only shown when logged in) + the screenshot library it loads on first tap.
fs.copyFileSync("public/feedback.js", "web/feedback.js");
try { fs.mkdirSync("web/vendor", { recursive: true }); fs.copyFileSync("node_modules/modern-screenshot/dist/index.js", "web/vendor/modern-screenshot.js"); } catch { console.warn("modern-screenshot ontbreekt: run npm install"); }
fs.writeFileSync("web/manifest.webmanifest", JSON.stringify({
  name: "Chef", short_name: "Chef", description: "Ons receptenboek met een chef die meedenkt.", lang: "nl", start_url: "/", display: "standalone",
  id: "/", scope: "/", background_color: "#000000", theme_color: "#000000", categories: ["food", "lifestyle"],
  icons: [
    { src: "/icon-180.png", sizes: "180x180", type: "image/png" },
    { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
}, null, 2));
// Service worker: opens the app shell even without a connection; data and the chef always go to the server.
fs.writeFileSync("web/sw.js", `const V = "chef-${Date.now().toString(36)}";
const SHELL = ["/", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V && k !== "chef-data").map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/") || u.pathname.startsWith("/auth/") || u.pathname === "/admin") return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(V).then((c) => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request).then((m) => m || caches.match("/"))));
});
`);
console.log(`web/index.html ${(fs.statSync("web/index.html").size / 1024).toFixed(0)} KB`);
