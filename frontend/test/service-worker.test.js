import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

test("push notifications open the intended conversation or existing call flow", async () => {
  const handlers = {};
  const shown = [];
  let opened;
  const self = {
    location: { origin: "https://chatify.example" },
    addEventListener(name, handler) { handlers[name] = handler; },
    registration: { showNotification: async (title, options) => shown.push({ title, options }) },
    clients: { matchAll: async () => [], openWindow: async (url) => { opened = url; } },
  };
  const source = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");
  vm.runInNewContext(source, { self, URL, URLSearchParams, console });
  let pending;
  const emit = async (name, data) => {
    handlers[name]({ ...data, waitUntil(promise) { pending = promise; } });
    await pending;
  };
  const peerId = "64a000000000000000000001";
  await emit("push", { data: { json: () => ({ type: "message", title: "Alice", body: "Hi", peerId, messageId: "message-1" }) } });
  assert.equal(shown[0].title, "Alice");
  assert.equal(shown[0].options.tag, `message-${peerId}`);
  await emit("notificationclick", { action: "", notification: { data: shown[0].options.data, close() {} } });
  assert.equal(opened, `/?push=message&peer=${peerId}`);

  const callId = "11111111-1111-4111-8111-111111111111";
  await emit("push", { data: { json: () => ({ type: "call", title: "Incoming Video Call", callId }) } });
  assert.deepEqual(Array.from(shown[1].options.actions, (action) => action.action), ["answer", "decline"]);
  await emit("notificationclick", { action: "decline", notification: { data: shown[1].options.data, close() {} } });
  assert.equal(opened, `/?push=call&call=${callId}&action=decline`);
});

test("subscription renewal registers the browser-provided subscription with credentials", async () => {
  const handlers = {};
  const subscription = { toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/new", keys: {} }) };
  const self = {
    location: { origin: "https://chatify.example" },
    addEventListener(name, handler) { handlers[name] = handler; },
    registration: {},
  };
  const caches = { open: async () => ({ match: async () => new Response(JSON.stringify({
    apiUrl: "https://backend.example/api", publicKey: "AQID",
  })) }) };
  let request;
  const fetch = async (url, options) => { request = { url, options }; return { ok: true }; };
  const source = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");
  vm.runInNewContext(source, { self, caches, fetch, Request, Response, URL, URLSearchParams, Uint8Array, atob, console });
  let pending;
  handlers.pushsubscriptionchange({ newSubscription: subscription, waitUntil(promise) { pending = promise; } });
  await pending;
  assert.equal(request.url, "https://backend.example/api/push/subscriptions");
  assert.equal(request.options.credentials, "include");
  assert.equal(JSON.parse(request.options.body).endpoint, subscription.toJSON().endpoint);
});
