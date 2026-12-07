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

// A read the browser has not answered after two seconds is a read that failed: no push waits longer for one.
function soon(read) {
  let timer;
  const late = new Promise((_, fail) => (timer = setTimeout(fail, 2000)));
  return Promise.race([read, late]).finally(() => clearTimeout(timer));
}

// Chrome's family and Firefox let a push pass without a notification. Apple's push service takes the subscription
// back when a push shows nothing, so every other browser shows one for each push: one that does not name itself
// as one of the two, or whose subscription is with Apple.
async function mustShow() {
  try {
    const has = (name) => self.navigator.userAgent.includes(name);
    if (!(has("Chrome/") || has("Chromium/") || (has("Gecko/") && has("Firefox/")))) return true;
  } catch {
    return true;
  }
  try {
    const sub = await soon(self.registration.pushManager.getSubscription());
    return new URL(sub.endpoint).hostname.endsWith("push.apple.com");
  } catch {
    return false;
  }
}

function payload(event) {
  try {
    return event.data.json();
  } catch {
    return { message: event.data ? event.data.text() : "" };
  }
}

// The kinds the core sends. Of each, one notification at most stays where the system keeps them.
const KINDS = ["analysis", "unreadable", "deep_read"];

// Puts away the notifications of this kind that are still there and says how many there were: the new one stands
// for them. They are told by the kind this worker wrote into each, not by `tag` (Safari does not go by `tag`).
// A list that cannot be read, or a notification that will not close, changes nothing: the push is shown all the same.
async function putAway(kind) {
  let kept = 0;
  try {
    if (!KINDS.includes(kind)) return 0;
    for (const n of await soon(self.registration.getNotifications())) {
      if (!n.data || n.data.kind !== kind) continue;
      kept++;
      try {
        n.close();
      } catch {
        /* it stays */
      }
    }
  } catch {
    /* as if none were there */
  }
  return kept;
}

// What a push shows. Without a sentence: the title alone, and a press opens Today.
// `kept`: how many of its kind were still there. Then the sentence the push carries for all of them (`all`), when it
// carries one, is shown in place of its own: under no heading line, and a press opens Today.
function card(data, kept) {
  const kind = KINDS.includes(data.kind) ? data.kind : undefined;
  // Today. For what could not be read, the page brings that part of its list into view.
  const today = kind === "unreadable" ? "/?part=unreadable" : "/";
  const all = kept && data.all && typeof data.all.body === "string" && data.all.body.trim() ? data.all.body : "";
  const body = all || data.message || data.body || "";
  const own = typeof data.url === "string" && data.url.startsWith("/") ? data.url : data.item_id ? `/item/${encodeURIComponent(data.item_id)}` : today;
  // The title line is the heading line the core sends, when it sends one. For several items it sends none; a core from before never does.
  const title = !all && typeof data.title === "string" && data.title.trim() ? data.title : "KeepEssence";
  const url = !body ? "/" : all ? today : own;
  return [title, { body, icon: "/icons/icon-512.png", tag: kind ? `ke-${kind}` : "ke-ready", renotify: true, data: { url, kind } }];
}

// "Open in front" means visible and focused. A tab of a browser that is itself in the
// background can still report visible; it is not in front of the user.
async function refreshFront() {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const visible = windows.filter((w) => w.visibilityState === "visible" && w.focused);
  for (const w of visible) w.postMessage({ type: "refresh" });
  return visible.length > 0;
}

async function onPush(event) {
  if (await mustShow()) {
    // The notification first: nothing in the push, and nothing that fails after it, leaves it out.
    let shown = card({}, 0);
    try {
      const data = payload(event);
      shown = card(data, await putAway(data.kind));
    } catch {
      /* the title alone */
    }
    try {
      await self.registration.showNotification(...shown);
    } finally {
      await refreshFront().catch(() => {});
    }
    return;
  }
  const data = payload(event);
  const own = card(data, 0);
  // The reading interface is open: nothing pops up, the analysis just appears in Today.
  if (await refreshFront()) return;
  if (!own[1].body) return;
  await self.registration.showNotification(...card(data, await putAway(data.kind)));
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
