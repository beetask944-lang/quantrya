const STATIC_CACHE = "quantyra-static-v2";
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

  const isStaticAsset =
    ["image", "font", "style", "script"].includes(request.destination) ||
    /\.(?:avif|css|eot|gif|ico|jpe?g|js|otf|png|svg|ttf|webp|woff2?)$/i.test(url.pathname);
  if (!isStaticAsset) return;

  event.respondWith(
    caches.open(STATIC_CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) {
        event.waitUntil(
          fetch(request)
            .then((response) => {
              if (response.ok) return cache.put(request, response.clone());
            })
            .catch(() => undefined),
        );
        return cached;
      }
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    }),
  );
});
