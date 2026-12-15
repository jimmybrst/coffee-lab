const preview = self.location.pathname.startsWith("/coffee-lab-dev/");
const cachePrefix = preview ? "tianny-preview-" : "coffee-lab-pwa-";
const CACHE_NAME = preview ? "tianny-preview-v11-dev" : "coffee-lab-pwa-v8";
const PRECACHE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/styles.css",
  "./js/app.js",
  "./js/glass.js",
  "./js/stock.js",
  "./js/stock-data.js",
  "./js/phone-ledger.js",
  "./css/stock.css",
  "./js/formulas.js",
  "./js/chart.js",
  "./js/storage.js",
  "./assets/apple-touch-icon.png",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(cachePrefix) && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);
  if (url.pathname.startsWith(new URL("./api/", self.location.href).pathname)) return;
  if (url.origin !== self.location.origin || !url.protocol.startsWith("http")) {
    return;
  }

  // 页面导航请求：离线优先回退至预缓存的 ./index.html（兼容带查询参数的 URL）
  if (event.request.mode === "navigate") {
    event.respondWith(
      caches.match(event.request, { ignoreSearch: true }).then((cachedNav) => {
        const fallbackPromise = cachedNav
          ? Promise.resolve(cachedNav)
          : caches.match("./index.html");

        const networkUpdate = fetch(event.request)
          .then((networkResponse) => {
            if (
              networkResponse &&
              networkResponse.status === 200 &&
              networkResponse.type === "basic"
            ) {
              const clone = networkResponse.clone();
              return caches
                .open(CACHE_NAME)
                .then((cache) => cache.put("./index.html", clone))
                .catch(() => {})
                .then(() => networkResponse);
            }
            return networkResponse;
          })
          .catch(() => fallbackPromise);

        if (cachedNav) {
          event.waitUntil(networkUpdate);
          return cachedNav;
        }
        return networkUpdate.then((res) => res || caches.match("./index.html"));
      })
    );
    return;
  }

  // 同源静态资源：Stale-While-Revalidate，确保后台刷新受 waitUntil 保护
  event.respondWith(
    caches.match(event.request).then((exactMatch) => {
      const cacheMatchPromise = exactMatch
        ? Promise.resolve(exactMatch)
        : caches.match(event.request, { ignoreSearch: true });

      return cacheMatchPromise.then((cachedResponse) => {
        const networkPromise = fetch(event.request)
          .then((networkResponse) => {
            if (
              networkResponse &&
              networkResponse.status === 200 &&
              networkResponse.type === "basic"
            ) {
              const clone = networkResponse.clone();
              return caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(event.request, clone))
                .catch(() => {})
                .then(() => networkResponse);
            }
            return networkResponse;
          })
          .catch(() => cachedResponse);

        if (cachedResponse) {
          event.waitUntil(networkPromise);
          return cachedResponse;
        }
        return networkPromise;
      });
    })
  );
});
