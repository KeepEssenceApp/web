// Small on purpose: notifications and the share target. No API response is ever cached.
const SHARE_CACHE = "ke-share";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// Share target: the system share sheet POSTs here. Text goes on in the address; files wait
// in a cache for the page, which holds the credential and does the saving.
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method === "POST" && url.origin === self.location.origin && url.pathname === "/share") {
    event.respondWith(takeShare(event.request));
  }
});

async function takeShare(request) {
  const q = new URLSearchParams();
  try {
    const form = await request.formData();
    // The words first: a file that cannot be kept must not take them down with it.
    for (const name of ["title", "text", "url"]) {
      const value = form.get(name);
      if (typeof value === "string" && value) q.set(name, value.slice(0, 4000));
    }
    let kept = 0;
    let lost = 0;
    let cache = null;
    try {
      cache = await caches.open(SHARE_CACHE);
      for (const key of await cache.keys()) await cache.delete(key);
    } catch {
      cache = null;
    }
    for (const file of form.getAll("files")) {
      // An empty file field of a form (no name, no bytes) is not a file that was shared.
      if (file instanceof File && !file.size && !file.name) continue;
      try {
        // A named part with nothing in it, or one that is not a file: it was meant to come and did not.
        if (!cache || !(file instanceof File) || !file.size) throw new Error("lost");
        const headers = { "Content-Type": file.type || "application/octet-stream", "X-Name": encodeURIComponent(file.name || "") };
        await cache.put(`/__share/${kept}`, new Response(file, { headers }));
        kept++;
      } catch {
        lost++;
      }
    }
    if (kept) q.set("files", String(kept));
    // The page says so: a share must not end on "saved" alone when a file of it was lost here.
    if (lost) q.set("lost", String(lost));
  } catch {
    /* an empty share still lands on the page, which says so */
  }
  return Response.redirect(`/share?${q}`, 303);
}

// One sentence, written by the core. Pressing it opens the item, or Today.
self.addEventListener("push", (event) => event.waitUntil(onPush(event)));

async function onPush(event) {
  let data = {};
  try {
    data = event.data.json();
  } catch {
    data = { message: event.data ? event.data.text() : "" };
  }
  const body = data.message || data.body || "";
  const url = typeof data.url === "string" && data.url.startsWith("/") ? data.url : data.item_id ? `/item/${encodeURIComponent(data.item_id)}` : "/";
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  // "Open in front" means visible and focused. A tab of a browser that is itself in the
  // background can still report visible; it is not in front of the user.
  const visible = windows.filter((w) => w.visibilityState === "visible" && w.focused);
  // The reading interface is open: nothing pops up, the analysis just appears in Today.
  if (visible.length) {
    for (const w of visible) w.postMessage({ type: "refresh" });
    return;
  }
  if (!body) return;
  // The title line is the item's own title when the core sends one. For several items it sends none; a core from before never does.
  const title = typeof data.title === "string" && data.title.trim() ? data.title : "KeepEssence";
  await self.registration.showNotification(title, { body, icon: "/icons/icon-512.png", tag: "ke-ready", data: { url } });
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (windows.length) {
        await windows[0].focus();
        windows[0].postMessage({ type: "open", url });
      } else {
        await self.clients.openWindow(url);
      }
    })(),
  );
});
