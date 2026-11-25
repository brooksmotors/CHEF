// Offline support. The network always wins when there is one; the cache is the
// fallback, so recipes and the shopping list can be read in a shop without signal.
const SHELL = "rb-shell-v2";
const DATA = "rb-data";
const PHOTOS = "rb-photos";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(["/", "/app.css", "/app.js", "/icon.svg", ...["core", "ui", "shell", "motion", "timers", "ingredients", "views/list", "views/recipe", "views/cook", "views/chef", "views/shopping"].map((m) => `/js/${m}.js`)])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => ![SHELL, DATA, PHOTOS].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function networkFirst(req, cacheName, fallbackUrl) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(fallbackUrl || req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(fallbackUrl || req);
    if (hit) return hit;
    throw err;
  }
}

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname === "/api/events" || url.pathname === "/health") return;
  // Photos never change (named by content): cache first.
  if (url.pathname.startsWith("/photos/")) return e.respondWith(cacheFirst(req, PHOTOS));
  // What you need to read offline: who you are, the book, the list.
  if (/^\/api\/(me|recipes|shopping|chat)$/.test(url.pathname) || /^\/api\/recipes\/\d+$/.test(url.pathname)) return e.respondWith(networkFirst(req, DATA));
  if (url.pathname.startsWith("/api/")) return;
  if (req.mode === "navigate") return e.respondWith(networkFirst(req, SHELL, "/"));
  e.respondWith(networkFirst(req, SHELL));
});
