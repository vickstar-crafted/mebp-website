/* MEBP invoice desk: keeps the desk page working when the internet is down.
   It only handles the desk page and its own files. It never touches any
   other page, and it never stores anything private (all work is kept by the
   page itself, on this computer). */
const VERSION = "mebp-desk-v1";
const DESK_URL = "/clerk/desk";
const CORE = [
  DESK_URL,
  "/clerk-desk.webmanifest",
  "/clerk-desk-192.png",
  "/clerk-desk-512.png",
  "/mebp-logo%20wide.jpeg",
  "/mebp-logo.jpeg",
];
const CORE_PATHS = new Set(CORE.map((u) => new URL(u, self.location.origin).pathname));

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(VERSION);
      await Promise.all(
        CORE.map(async (url) => {
          try {
            const res = await fetch(url, { cache: "reload" });
            if (res.ok && !res.redirected) await cache.put(url, res);
          } catch (e) {
            /* offline during install: the page tries again when it opens */
          }
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((n) => n.startsWith("mebp-desk-") && n !== VERSION)
          .map((n) => caches.delete(n))
      );
      await self.clients.claim();
    })()
  );
});

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      }
    );
  });
}

// The desk page: the newest copy when the internet works, otherwise the saved one.
async function deskPage() {
  const cache = await caches.open(VERSION);
  try {
    const res = await withTimeout(fetch(DESK_URL, { cache: "no-cache", credentials: "same-origin" }), 4000);
    if (res.ok && !res.redirected) {
      await cache.put(DESK_URL, res.clone());
      return res;
    }
  } catch (e) {
    /* offline or slow: use the saved copy */
  }
  const saved = await cache.match(DESK_URL);
  if (saved) return saved;
  return new Response(
    "The invoice desk is not saved on this computer yet. Connect to the internet and open it once.",
    { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }
  );
}

// The page's own files never change once built, so the saved copy is used first.
async function savedFirst(request) {
  const cache = await caches.open(VERSION);
  const saved = await cache.match(request);
  if (saved) return saved;
  const res = await fetch(request);
  if (res.ok) await cache.put(request, res.clone());
  return res;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate" && (url.pathname === DESK_URL || url.pathname === DESK_URL + "/")) {
    event.respondWith(deskPage());
    return;
  }
  if (url.pathname.startsWith("/_next/static/") || CORE_PATHS.has(url.pathname)) {
    event.respondWith(savedFirst(request));
  }
});

// The page lists the files it uses, and they are saved for offline use.
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "CACHE_URLS" || !Array.isArray(data.urls)) return;
  const source = event.source;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(VERSION);
      let failed = 0;
      for (const raw of data.urls.slice(0, 300)) {
        try {
          const u = new URL(String(raw), self.location.origin);
          if (u.origin !== self.location.origin) continue;
          if (!u.pathname.startsWith("/_next/static/") && !CORE_PATHS.has(u.pathname)) continue;
          if (await cache.match(u.href)) continue;
          const res = await fetch(u.href);
          if (res.ok) await cache.put(u.href, res);
          else failed++;
        } catch (e) {
          failed++;
        }
      }
      const page = await cache.match(DESK_URL);
      if (source && source.postMessage) {
        source.postMessage({ type: "CACHED", failed, hasPage: !!page });
      }
    })()
  );
});
