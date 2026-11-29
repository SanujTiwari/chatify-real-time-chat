import assert from "node:assert/strict";
import test from "node:test";
import webPush from "web-push";
import { ENV } from "../src/lib/env.js";
import { sendPush, validPushEndpoint } from "../src/lib/push.js";
import PushSubscription from "../src/models/PushSubscription.js";
import NotificationPreference from "../src/models/NotificationPreference.js";
import router from "../src/routes/push.route.js";

const user = "64a000000000000000000001";
const endpoint = "https://fcm.googleapis.com/fcm/send/example";
const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});
const route = (method, path) => router.stack.find((layer) =>
  layer.route?.path === path && layer.route.methods[method]
).route.stack.at(-1).handle;

test("push API requires authentication", async () => {
  const res = response();
  let nextCalled = false;
  await router.stack[0].handle({ cookies: {} }, res, () => { nextCalled = true; });
  assert.equal(res.statusCode, 401);
  assert.equal(nextCalled, false);
});

test("subscription validation rejects unsafe endpoints and enforces ownership", async (t) => {
  for (const value of ["http://fcm.googleapis.com/x", "https://127.0.0.1/x", "https://fcm.googleapis.com.attacker.test/x", "https://fcm.googleapis.com:444/x"]) {
    assert.equal(validPushEndpoint(value), false);
  }
  assert.equal(validPushEndpoint(endpoint), true);
  t.mock.method(PushSubscription, "findOne", async () => ({ user: "64a000000000000000000002" }));
  const keys = { p256dh: Buffer.alloc(65, 1).toString("base64url"), auth: Buffer.alloc(16, 1).toString("base64url") };
  const res = response();
  await route("post", "/subscriptions")({ user: { _id: user }, body: { endpoint, keys } }, res);
  assert.equal(res.statusCode, 409);
  const invalid = response();
  await route("post", "/subscriptions")({ user: { _id: user }, body: { endpoint: "https://127.0.0.1/", keys } }, invalid);
  assert.equal(invalid.statusCode, 400);
});

test("valid subscriptions are saved for the authenticated user and removed only by that user", async (t) => {
  const keys = { p256dh: Buffer.alloc(65, 1).toString("base64url"), auth: Buffer.alloc(16, 1).toString("base64url") };
  t.mock.method(PushSubscription, "findOne", async () => null);
  t.mock.method(PushSubscription, "countDocuments", async () => 0);
  let saved;
  t.mock.method(PushSubscription, "findOneAndUpdate", async (query, update) => { saved = { query, update }; });
  let deleted;
  t.mock.method(PushSubscription, "deleteOne", async (query) => { deleted = query; });
  const res = response();
  await route("post", "/subscriptions")({ user: { _id: user }, body: { endpoint, keys, user: "another-user" } }, res);
  assert.equal(res.statusCode, 201);
  assert.deepEqual(saved.query, { endpoint, user });
  assert.deepEqual(saved.update, { $set: { keys } });
  await route("delete", "/subscriptions")({ user: { _id: user }, body: { endpoint } }, response());
  assert.deepEqual(deleted, { endpoint, user });
});

test("push respects preferences and active devices, and removes expired subscriptions", async (t) => {
  const original = [ENV.VAPID_PUBLIC_KEY, ENV.VAPID_PRIVATE_KEY, ENV.VAPID_SUBJECT];
  t.after(() => { [ENV.VAPID_PUBLIC_KEY, ENV.VAPID_PRIVATE_KEY, ENV.VAPID_SUBJECT] = original; });
  ENV.VAPID_PUBLIC_KEY = "test-public";
  ENV.VAPID_PRIVATE_KEY = "test-private";
  ENV.VAPID_SUBJECT = "mailto:test@example.test";
  let preferences = { enabled: true, messages: true, voiceCalls: true, videoCalls: true, sound: false, privacy: true };
  t.mock.method(NotificationPreference, "findOne", () => ({ lean: async () => preferences }));
  const subscriptions = [
    { _id: "active", endpoint, keys: {} },
    { _id: "live", endpoint: "https://fcm.googleapis.com/fcm/send/live", keys: {} },
    { _id: "live2", endpoint: "https://fcm.googleapis.com/fcm/send/live2", keys: {} },
    { _id: "expired", endpoint: "https://fcm.googleapis.com/fcm/send/expired", keys: {} },
  ];
  t.mock.method(PushSubscription, "find", () => ({ lean: async () => subscriptions }));
  const removed = [];
  t.mock.method(PushSubscription, "deleteOne", async (query) => removed.push(query));
  const sent = [];
  t.mock.method(webPush, "sendNotification", async (subscription, payload, options) => {
    if (subscription.endpoint.endsWith("/expired")) throw Object.assign(new Error("expired"), { statusCode: 410 });
    sent.push({ endpoint: subscription.endpoint, payload: JSON.parse(payload), options });
  });
  const payload = { type: "message", title: "Alice", body: "secret", icon: "https://example.test/a.png", peerId: user };
  await sendPush({ user, type: "messages", payload, excludeEndpoints: new Set([endpoint]) });
  assert.equal(sent.length, 2);
  assert.equal(sent[0].payload.title, "Chatify");
  assert.equal(sent[0].payload.body, "New message");
  assert.equal(sent[0].payload.icon, "");
  assert.equal(sent[0].payload.silent, true);
  assert.equal(sent[0].options.topic, `m${user}`);
  assert.deepEqual(removed, [{ _id: "expired", user }]);
  preferences = { ...preferences, enabled: false };
  await sendPush({ user, type: "messages", payload });
  assert.equal(sent.length, 2);
});
