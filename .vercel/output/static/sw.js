const STATIC_CACHE = "quantyra-static-v3";
const PRODUCT_CACHE = "quantyra-public-products-v1";
const CACHE_PREFIX = "quantyra-";
const PRECACHE_URLS = ["/images/quantyra-logo.png", "/images/world-map-bg.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith(CACHE_PREFIX) && key !== STATIC_CACHE && key !== PRODUCT_CACHE,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname === "/api/public/product-image") {
    const cachePromise = caches.open(PRODUCT_CACHE);
    const networkPromise = fetch(request);
    const updatePromise = Promise.all([cachePromise, networkPromise]).then(([cache, response]) => {
      if (response.ok) {
        return cache.put(request, response.clone());
      }
    });
    event.waitUntil(
      updatePromise.catch((error) => {
        console.warn(
          "Product image refresh failed; an available cached image remains usable.",
          error,
        );
      }),
    );
    event.respondWith(
      cachePromise.then(async (cache) => {
        return (await cache.match(request)) ?? (await networkPromise);
      }),
    );
    return;
  }

  const isHtml = request.destination === "document" || request.headers.get("accept")?.includes("text/html");
  const isApi = url.pathname === "/api" || url.pathname.startsWith("/api/");
  const isHashedAsset = url.pathname.startsWith("/assets/");

  if (isHtml || isApi) {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response.ok) {
            const cache = await caches.open(STATIC_CACHE);
            await cache.put(request, response.clone());
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          return cached ?? new Response("Offline", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          });
        }),
    );
    return;
  }

  if (!isHashedAsset) return;

  event.respondWith(
    caches.open(STATIC_CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    }),
  );
});
