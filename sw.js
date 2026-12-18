// Conserver la portée historique pour remplacer les caches des installations existantes.
const prefix = "elan-" + self.registration.scope + "-";
const cacheName = prefix + "central-v10";
const files = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./styles.css",
  "./app.js",
  "./central.js",
  "./rules.js",
  "./activation.js",
  "./catalogue.js",
  "./epc.js",
  "./qr-codec.js",
  "./exports.js",
  "./imports.js",
  "./icon-192.png",
  "./icon-512.png",
  "./images/profiteroles.svg",
  "./images/porte-cles.svg",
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
        files.map((path) => new Request(path, { cache: "reload", redirect: "error", credentials: "omit" })),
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
  // Les anciennes pages encore ouvertes ne reconnaissent pas le refus 423.
  // Les basculer vers le nouveau contrôle d'accès uniquement en cas de bannissement.
  if(req.method==="POST" && req.url==="https://desktop-qeh8p23.taila43899.ts.net/sync" &&
      req.headers.get("Accept")!=="application/json"){
    const result=fetch(req);
    event.respondWith(result);
    event.waitUntil(result.then(async response=>{
      if(response.status!==423 || !event.clientId)return;
      const page=await self.clients.get(event.clientId);
      if(page?.url.startsWith(self.registration.scope))await page.navigate(page.url);
    }).catch(()=>{}));
    return;
  }
  if (req.method !== "GET" || !req.url.startsWith(self.registration.scope))
    return;
  const url = new URL(req.url);
  if (url.search || !files.some(path => new URL(path, self.registration.scope).href === req.url)) return;
  event.respondWith(
    caches
      .open(cacheName)
      .then(
        async (cache) =>
          (await cache.match(req)) || fetch(req),
      ),
  );
});
