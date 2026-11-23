/* ==========================================================================
   Quran reader — service worker.

   Three jobs, and the boundaries between them are the whole design:

     1. APP SHELL  — the HTML, the JS/CSS bundles, the icons. Cached so a
        second visit paints without a network round trip.
     2. CORPUS     — /quran/corpus.json(.gz), 4.3 MB of immutable Quran text.
        Cache-first forever: it never changes, and re-downloading it on every
        visit is the single most expensive thing this app could do.
     3. OFFLINE    — a navigation with no network is answered from the cached
        shell, so the reader opens and reads from the cached corpus.

   What is deliberately NOT cached: /trpc and /api. Those carry the session
   cookie and the account's preferences. A cached auth response would show a
   signed-out user as signed in (or worse, the reverse) and a cached
   preferences row would silently overwrite newer settings. They are
   network-only, and when the network is gone they fail fast — the reader
   then falls back to localStorage, which is exactly the signed-out path it
   already supports.

   Dev-server internals (/@vite, /@react-refresh, /src, /node_modules) are
   bypassed entirely. Vite serves unhashed module URLs there, so caching them
   would pin a stale module and break HMR — and a service worker that breaks
   the dev loop is worse than no service worker.
   ========================================================================== */

const VERSION = "v2";
const SHELL_CACHE = `quran-shell-${VERSION}`;
const ASSET_CACHE = `quran-assets-${VERSION}`;
const CORPUS_CACHE = `quran-corpus-${VERSION}`;

/* The minimum needed to boot offline. Hashed bundles are discovered at
   runtime instead of listed here — their names change every build, and a
   hardcoded list would 404 on the next deploy and fail the whole install. */
const SHELL_URLS = ["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];

/* The Quran text itself. Pre-cached at install, because on a FIRST visit the
   worker is not controlling yet: the page's own corpus request never reaches
   the fetch handler, so without this an offline reload would have the shell
   and no verses. This is the one file that makes offline reading real. */
const CORPUS_URLS = ["/quran/corpus.json.gz", "/quran/corpus.json"];

/* Never touched by the worker. */
const BYPASS = [
  "/trpc",
  "/api/",
  "/app-storage/",
  "/@vite",
  "/@react-refresh",
  "/@id/",
  "/src/",
  "/node_modules/",
  "/__vite",
];

function isBypassed(url) {
  return BYPASS.some((p) => url.pathname === p || url.pathname.startsWith(p));
}

function isCorpus(url) {
  return url.pathname.startsWith("/quran/");
}

/* ---- install: pre-cache the shell, then take over immediately ----------- */
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      // Individually, so one 404 cannot fail the entire install.
      await Promise.all(
        SHELL_URLS.map(async (u) => {
          try {
            const res = await fetch(u, { cache: "reload" });
            if (res.ok) await cache.put(u, res);
          } catch {
            /* offline during install: the runtime handlers will fill it in */
          }
        }),
      );

      /* The hashed bundles are the part that makes offline actually work.
         On a FIRST visit the worker is not controlling yet, so the page's own
         requests never reach the fetch handler — without this step the shell
         HTML would be cached but its JS would not, and an offline reload would
         paint an empty page. Their names change every build, so they are read
         out of the HTML we just cached rather than hardcoded.

         They go into ASSET_CACHE, not SHELL_CACHE: that is the cache the
         runtime asset handler reads, so a later offline request finds them. */
      try {
        const htmlRes = await cache.match("/");
        if (htmlRes) {
          const html = await htmlRes.clone().text();
          const urls = new Set();
          const re = /(?:src|href)="(\/assets\/[^"]+)"/g;
          let m;
          while ((m = re.exec(html))) urls.add(m[1]);
          const assetCache = await caches.open(ASSET_CACHE);
          await Promise.all(
            [...urls].map(async (u) => {
              try {
                const res = await fetch(u, { cache: "reload" });
                if (res.ok) await assetCache.put(u, res);
              } catch {
                /* ignore */
              }
            }),
          );
        }
      } catch {
        /* ignore: the runtime handler still caches them on the next visit */
      }

      /* The corpus, for the same first-visit reason. Cached separately and
         tolerantly: it is 1–4 MB, and a slow or failed download must not fail
         the install (the runtime handler will fill it in on the next visit). */
      try {
        const corpusCache = await caches.open(CORPUS_CACHE);
        await Promise.all(
          CORPUS_URLS.map(async (u) => {
            try {
              const res = await fetch(u, { cache: "reload" });
              if (res.ok) await corpusCache.put(u, res);
            } catch {
              /* ignore */
            }
          }),
        );
      } catch {
        /* ignore */
      }

      await self.skipWaiting();
    })(),
  );
});

/* ---- activate: drop caches from older versions -------------------------- */
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([SHELL_CACHE, ASSET_CACHE, CORPUS_CACHE]);
      const names = await caches.keys();
      await Promise.all(names.map((n) => (keep.has(n) ? null : caches.delete(n))));
      await self.clients.claim();
    })(),
  );
});

/* ---- fetch ------------------------------------------------------------- */
self.addEventListener("fetch", (event) => {
  const req = event.request;

  // Only GETs are cacheable, and only same-origin ones are ours to manage.
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (isBypassed(url)) return; // network-only, untouched

  /* Navigations: network-first so a new deploy is picked up on the next load,
     with the cached shell as the offline answer. */
  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          if (res.ok) {
            const cache = await caches.open(SHELL_CACHE);
            cache.put("/", res.clone());
          }
          return res;
        } catch {
          const cache = await caches.open(SHELL_CACHE);
          const cached = (await cache.match("/")) || (await cache.match("/index.html"));
          if (cached) return cached;
          return new Response(
            "<!doctype html><meta charset=utf-8><title>آف لائن</title>" +
              "<body style=\"font-family:serif;padding:2rem;text-align:center\">" +
              "<h1>آف لائن</h1><p>قرآن کی معلومات محفوظ نہیں ہیں۔ پہلے ایک بار انٹرنیٹ کے ساتھ کھولیں۔</p>",
            { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } },
          );
        }
      })(),
    );
    return;
  }

  /* Corpus: cache-first. Immutable, and the biggest win offline. */
  if (isCorpus(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CORPUS_CACHE);
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      })(),
    );
    return;
  }

  /* Everything else same-origin (hashed bundles, icons, fonts CSS): serve
     from cache at once and refresh in the background. A first visit fills
     the cache; later visits are instant and still pick up changes. */
  event.respondWith(
    (async () => {
      const cache = await caches.open(ASSET_CACHE);
      const hit = await cache.match(req);
      const network = fetch(req)
        .then((res) => {
          if (res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => null);
      if (hit) {
        event.waitUntil(network);
        return hit;
      }
      const res = await network;
      if (res) return res;
      return new Response("", { status: 504, statusText: "offline" });
    })(),
  );
});

/* ---- messages: let the page ask what is cached / force an update -------- */
self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "SKIP_WAITING") self.skipWaiting();
  if (data.type === "CACHE_CORPUS") {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(CORPUS_CACHE);
        for (const u of ["/quran/corpus.json.gz", "/quran/corpus.json"]) {
          try {
            const res = await fetch(u);
            if (res.ok) await cache.put(u, res);
          } catch {
            /* ignore */
          }
        }
      })(),
    );
  }
  if (data.type === "CACHE_ENGLISH") {
    event.waitUntil((async () => {
      const cache = await caches.open(CORPUS_CACHE);
      try {
        const response = await fetch("/quran/english-pickthall.json");
        if (response.ok) await cache.put("/quran/english-pickthall.json", response);
      } catch { /* optional translation; ignore a failed prefetch */ }
    })());
  }
});
