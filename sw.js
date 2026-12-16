const prefix = "elan-" + self.registration.scope + "-";
const cacheName = prefix + "v5";
const files = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./styles.css",
  "./app.js",
  "./catalogue.js",
  "./epc.js",
  "./qr-codec.js",
  "./exports.js",
  "./imports.js",
  "./icon-192.png",
  "./icon-512.png",
  ...[
    "crepe",
    "pancake",
    "pop",
    "tiramisu",
    "brownies",
    "cookies",
    "bonbons",
    "tarte",
    "roll",
    "cake",
    "baghrir",
    "gaufre",
    "burger",
    "croque",
    "feuillete",
    "chips",
    "bissap",
    "eau",
    "capri",
    "oasis",
    "the",
    "chocolat",
  ].map((id) => "./images/" + id + ".webp"),
];
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll(
        files.map((path) => new Request(path, { cache: "reload" })),
      );
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== cacheName)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || !req.url.startsWith(self.registration.scope))
    return;
  event.respondWith(
    caches
      .open(cacheName)
      .then(
        async (cache) =>
          (await cache.match(req, { ignoreSearch: true })) || fetch(req),
      ),
  );
});
