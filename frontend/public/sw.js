self.addEventListener("message", (event) => {
  if (!["PUSH_CONFIG", "CLEAR_PUSH_CONFIG"].includes(event.data?.type)) return;
  event.waitUntil((async () => {
    const cache = await caches.open("chatify-push-config");
    const key = new Request(new URL("/__push_config__", self.location.origin));
    if (event.data.type === "CLEAR_PUSH_CONFIG") {
      await cache.delete(key);
      return;
    }
    const url = new URL(event.data.apiUrl);
    if (!["https:", "http:"].includes(url.protocol) || (url.protocol === "http:" && url.hostname !== "localhost")) {
      throw new Error("Invalid push API URL");
    }
    await cache.put(key, new Response(JSON.stringify({ apiUrl: url.href.replace(/\/$/, ""), publicKey: event.data.publicKey })));
  })());
});

self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open("chatify-push-config");
    const stored = await cache.match(new Request(new URL("/__push_config__", self.location.origin)));
    if (!stored) throw new Error("Push configuration is unavailable; open Chatify to restore notifications.");
    const { apiUrl, publicKey } = await stored.json();
    const encoded = (publicKey + "=".repeat((4 - publicKey.length % 4) % 4)).replace(/-/g, "+").replace(/_/g, "/");
    const applicationServerKey = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
    const subscription = event.newSubscription || await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
    const response = await fetch(`${apiUrl}/push/subscriptions`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(subscription.toJSON()),
    });
    if (!response.ok) throw new Error(`Could not renew push subscription (${response.status}); open Chatify to retry.`);
  })().catch((error) => console.error("Push subscription renewal failed:", error)));
});

self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    let payload;
    try {
      payload = event.data?.json();
    } catch (error) {
      console.error("Invalid push payload:", error);
    }
    if (!payload || !["message", "call"].includes(payload.type)) {
      await self.registration.showNotification("Chatify", { body: "You have a new notification.", icon: "/icons/icon-192.png" });
      return;
    }
    let icon = "/icons/icon-192.png";
    try {
      if (payload.icon && new URL(payload.icon).protocol === "https:") icon = payload.icon;
    } catch (error) {
      console.warn("Invalid notification image:", error);
    }
    const options = {
      body: payload.body,
      icon,
      badge: "/icons/icon-192.png",
      silent: Boolean(payload.silent),
      tag: payload.type === "call" ? `call-${payload.callId}` : `message-${payload.peerId || payload.messageId}`,
      data: { type: payload.type, peerId: payload.peerId, callId: payload.callId },
    };
    if (payload.type === "call") {
      options.actions = [{ action: "answer", title: "Answer" }, { action: "decline", title: "Decline" }];
      options.requireInteraction = true;
    }
    await self.registration.showNotification(payload.title || "Chatify", options);
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const data = event.notification.data || {};
    const params = new URLSearchParams();
    if (data.type === "message" && /^[a-f0-9]{24}$/i.test(data.peerId || "")) {
      params.set("push", "message");
      params.set("peer", data.peerId);
    } else if (data.type === "call" && /^[a-f0-9-]{24,36}$/i.test(data.callId || "")) {
      params.set("push", "call");
      params.set("call", data.callId);
      if (["answer", "decline"].includes(event.action)) params.set("action", event.action);
    }
    const target = `/?${params}`;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const client = windows.find((item) => new URL(item.url).origin === self.location.origin);
    if (client) {
      client.postMessage({ type: "PUSH_OPEN", target });
      await client.focus();
    } else {
      await self.clients.openWindow(target);
    }
  })());
});
