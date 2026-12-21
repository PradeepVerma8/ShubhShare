// Never cache navigation responses, tools, authentication, transfer or gallery data.
const cacheName = "shubh-public-v1";
const assets = new Set(["/static/offline.html", "/static/images/favicon.svg",
    "/static/images/app-192.png", "/static/images/app-512.png", "/static/quickevent/inter.woff2"]);
const publicPages = new Set(["/", "/all-tools", "/guides", "/help", "/about", "/contact",
    "/converter", "/passport", "/scanner", "/qr-generator",
    "/image-converter", "/passport-size-photo-maker", "/qr-code-generator"]);
self.addEventListener("install", event => {
    event.waitUntil(caches.open(cacheName).then(cache => cache.addAll([...assets].map(path =>
        new Request(path, {credentials:"omit",redirect:"error"})))));
});
self.addEventListener("activate", event => {
    event.waitUntil((async () => {
        for (const key of await caches.keys()) {
            if (key.startsWith("shubh-public-") && key !== cacheName) await caches.delete(key);
        }
        await self.clients.claim();
    })());
});
self.addEventListener("fetch", event => {
    const req = event.request;
    const url = new URL(req.url);
    if (req.method !== "GET" || url.origin !== location.origin || url.search ||
        req.headers.has("Authorization") || req.headers.has("Range")) return;
    if (assets.has(url.pathname)) {
        event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(req)) || fetch(req)));
    } else if (req.mode === "navigate" && publicPages.has(url.pathname)) {
        event.respondWith(fetch(req).catch(async () => (await caches.open(cacheName)).match("/static/offline.html")));
    }
});
