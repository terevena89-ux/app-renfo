// Service worker : copie des fichiers pour marcher hors ligne.
// À CHAQUE NOUVELLE VERSION : changer le numéro ci-dessous.
const CACHE = "renfo-v0.3.3";
const DESSINS = "renfo-dessins";

const FICHIERS = [
  "./", "index.html", "style.css", "app.js", "dessins.js", "champs-mobile.js", "notes-idees.js", "reglages-communs.js", "CHANGELOG.md", "garde-fiche.js", "excel-style.js",
  "manifest.json", "icones/icone.svg", "icones/icone-192.png"
];

// GitHub lets phones keep files 10 min without checking: always ask the server
// ("reload" / "no-cache"), or an old file could be stored under the new version.
self.addEventListener("install", e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      // Caches shared by all my apps (same github.io origin): only delete our own prefix, else the others die offline
      .then(noms => Promise.all(noms.filter(n => n.startsWith("renfo-") && n !== CACHE && n !== DESSINS).map(n => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // ExcelJS: fixed version, cache copy is fine.
  if (url.hostname === "cdnjs.cloudflare.com") {
    e.respondWith(
      caches.match(req).then(copie => copie || fetch(req).then(rep => {
        if (rep.ok) { const clone = rep.clone(); caches.open(DESSINS).then(c => c.put(req, clone)); }   // kept across versions
        return rep;
      }))
    );
    return;
  }

  // Drawings never change (4 MB): cache first, kept across versions, fetched only when shown.
  if (url.origin === location.origin && url.pathname.includes("/dessins/")) {
    e.respondWith(
      caches.open(DESSINS).then(c => c.match(req).then(copie => copie || fetch(req).then(rep => {
        if (rep.ok) c.put(req, rep.clone());
        return rep;
      })))
    );
    return;
  }

  // App files: network first, copy as offline fallback.
  // Weak network: after 3 s serve the copy, otherwise endless loading.
  // (req.url, not req: navigation requests can't be modified)
  if (url.origin === location.origin) {
    const reseau = fetch(req.url, { cache: "no-cache" }).then(rep => {
      if (!url.search && rep.ok) {
        const clone = rep.clone();
        caches.open(CACHE).then(c => c.put(req, clone));
      }
      return rep;
    });
    const copie = () => caches.match(req, { ignoreSearch: true });
    const attente = new Promise(ok => setTimeout(ok, 3000)).then(copie).then(c => c || reseau);
    e.respondWith(Promise.race([reseau, attente]).catch(() => copie().then(c => c || Response.error())));
    e.waitUntil(reseau.catch(() => {}));
  }
});
