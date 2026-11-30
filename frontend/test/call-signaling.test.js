import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { once } from "node:events";
import process from "node:process";
import test from "node:test";
import { io as connect } from "socket.io-client";

process.env.JWT_SECRET = "call-signaling-test-secret";
const backendRequire = createRequire(new URL("../../backend/package.json", import.meta.url));
const jwt = backendRequire("jsonwebtoken");
const { default: User } = await import("../../backend/src/models/User.js");
const { default: Friendship } = await import("../../backend/src/models/Friendship.js");
const { default: CallRecord } = await import("../../backend/src/models/CallRecord.js");
const { default: PushSubscription } = await import("../../backend/src/models/PushSubscription.js");
const { default: NotificationPreference } = await import("../../backend/src/models/NotificationPreference.js");
const { ENV } = await import("../../backend/src/lib/env.js");
const webPush = backendRequire("web-push");
const { io, server } = await import("../../backend/src/lib/socket.js");

const alice = "64a000000000000000000001";
const bob = "64a000000000000000000002";
const callId = "11111111-1111-4111-8111-111111111111";

function nextEvent(socket, event) {
  return Promise.race([
    once(socket, event).then(([data]) => data),
    new Promise((_, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), 3000);
      timer.unref();
    }),
  ]);
}

test("accepted calls use one device and ignore other devices' signaling", async (t) => {
  const history = new Map();
  t.mock.method(CallRecord, "create", async (record) => { history.set(record.callId, { ...record }); });
  t.mock.method(CallRecord, "updateOne", async ({ callId: id }, update) => {
    Object.assign(history.get(id), update.$set);
    return { matchedCount: 1 };
  });
  t.mock.method(User, "findById", (id) => ({
    select: async () => ({ _id: id, fullName: id === alice ? "Alice" : "Bob" }),
  }));
  t.mock.method(Friendship, "exists", async () => true);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = `http://127.0.0.1:${server.address().port}`;
  const sockets = [alice, bob, bob].map((id) => connect(url, {
    extraHeaders: { Cookie: `jwt=${jwt.sign({ userId: id }, process.env.JWT_SECRET)}` },
    forceNew: true,
    reconnection: false,
  }));
  t.after(() => {
    sockets.forEach((socket) => socket.disconnect());
    io.close();
  });
  await Promise.all(sockets.map((socket) => nextEvent(socket, "connect")));
  let [caller, receiver, otherDevice] = sockets;

  const incoming = [nextEvent(receiver, "call:incoming"), nextEvent(otherDevice, "call:incoming")];
  const callerTokenEvent = nextEvent(caller, "call:resume-token");
  caller.emit("call:invite", { to: bob, callId, callType: "video" });
  const callerToken = (await callerTokenEvent).token;
  await Promise.all(incoming);

  const accepted = nextEvent(caller, "call:accepted");
  const dismissed = nextEvent(otherDevice, "call:answered-elsewhere");
  const receiverTokenEvent = nextEvent(receiver, "call:resume-token");
  receiver.emit("call:accept", { to: alice, callId });
  const receiverToken = (await receiverTokenEvent).token;
  await Promise.all([accepted, dismissed]);

  let leakedSignals = 0;
  const callerSignals = [];
  otherDevice.on("call:signal", () => { leakedSignals += 1; });
  caller.on("call:signal", (data) => callerSignals.push(data));
  otherDevice.emit("call:reject", { to: alice, callId });
  otherDevice.emit("call:signal", { to: alice, callId, data: { candidate: "wrong-device" } });
  const signal = nextEvent(receiver, "call:signal");
  caller.emit("call:signal", { to: bob, callId, data: { candidate: "correct-device" } });
  assert.equal((await signal).data.candidate, "correct-device");
  const reply = nextEvent(caller, "call:signal");
  receiver.emit("call:signal", { to: alice, callId, data: { sdp: { type: "answer" } } });
  assert.equal((await reply).data.sdp.type, "answer");
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(leakedSignals, 0);
  assert.deepEqual(callerSignals.map((item) => item.data), [{ sdp: { type: "answer" } }]);

  caller.emit("call:connected", { callId });
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.deepEqual(await otherDevice.timeout(3000).emitWithAck("call:resume", { callId, token: receiverToken }), { ok: false });
  const reconnecting = nextEvent(receiver, "call:reconnecting");
  caller.io.engine.close();
  await reconnecting;
  assert.deepEqual(await otherDevice.timeout(3000).emitWithAck("call:resume", { callId, token: callerToken }), { ok: false });
  const reconnected = connect(url, {
    extraHeaders: { Cookie: `jwt=${jwt.sign({ userId: alice }, process.env.JWT_SECRET)}` },
    forceNew: true,
    reconnection: false,
  });
  sockets.push(reconnected);
  await nextEvent(reconnected, "connect");
  assert.deepEqual(await reconnected.timeout(3000).emitWithAck("call:resume", { callId, token: "0".repeat(64) }), { ok: false });
  const resumedCaller = nextEvent(reconnected, "call:resumed");
  const resumedReceiver = nextEvent(receiver, "call:resumed");
  assert.deepEqual(await reconnected.timeout(3000).emitWithAck("call:resume", { callId, token: callerToken }), { ok: true });
  await Promise.all([resumedCaller, resumedReceiver]);
  caller = reconnected;
  const afterReconnect = nextEvent(receiver, "call:signal");
  caller.emit("call:signal", { to: bob, callId, data: { candidate: "after-reconnect" } });
  assert.equal((await afterReconnect).data.candidate, "after-reconnect");

  const secondDrop = nextEvent(receiver, "call:reconnecting");
  caller.io.engine.close();
  await secondDrop;
  receiver.io.engine.close();
  await new Promise((resolve) => setTimeout(resolve, 50));
  const callerAgain = connect(url, {
    extraHeaders: { Cookie: `jwt=${jwt.sign({ userId: alice }, process.env.JWT_SECRET)}` },
    forceNew: true, reconnection: false,
  });
  const receiverAgain = connect(url, {
    extraHeaders: { Cookie: `jwt=${jwt.sign({ userId: bob }, process.env.JWT_SECRET)}` },
    forceNew: true, reconnection: false,
  });
  sockets.push(callerAgain, receiverAgain);
  await Promise.all([nextEvent(callerAgain, "connect"), nextEvent(receiverAgain, "connect")]);
  assert.deepEqual(await callerAgain.timeout(3000).emitWithAck("call:resume", { callId, token: callerToken }), { ok: true });
  assert.deepEqual(await callerAgain.timeout(3000).emitWithAck("call:resume", { callId, token: callerToken }), { ok: true });
  const bothResumed = [nextEvent(callerAgain, "call:resumed"), nextEvent(receiverAgain, "call:resumed")];
  assert.deepEqual(await receiverAgain.timeout(3000).emitWithAck("call:resume", { callId, token: receiverToken }), { ok: true });
  await Promise.all(bothResumed);
  caller = callerAgain;
  receiver = receiverAgain;

  const lastDrop = nextEvent(receiver, "call:reconnecting");
  caller.io.engine.close();
  await lastDrop;
  const hungUpOffline = connect(url, {
    extraHeaders: { Cookie: `jwt=${jwt.sign({ userId: alice }, process.env.JWT_SECRET)}` },
    forceNew: true, reconnection: false,
  });
  sockets.push(hungUpOffline);
  await nextEvent(hungUpOffline, "connect");
  hungUpOffline.emit("call:end", { to: bob, callId, reason: "hangup", token: "0".repeat(64) });
  assert.deepEqual(await hungUpOffline.timeout(3000).emitWithAck("call:resume", { callId, token: "0".repeat(64) }), { ok: false });
  const ended = nextEvent(receiver, "call:ended");
  hungUpOffline.emit("call:end", { to: bob, callId, reason: "hangup", token: callerToken });
  assert.equal((await ended).reason, "hangup");
  caller = hungUpOffline;
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(history.get(callId).outcome, "completed");
  assert.ok(history.get(callId).connectedAt);
  assert.ok(history.get(callId).endedAt);

  const rejectedId = "33333333-3333-4333-8333-333333333333";
  const incomingRejected = nextEvent(receiver, "call:incoming");
  caller.emit("call:invite", { to: bob, callId: rejectedId, callType: "audio" });
  await incomingRejected;
  const rejected = nextEvent(caller, "call:rejected");
  receiver.emit("call:reject", { to: alice, callId: rejectedId });
  await rejected;
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(history.get(rejectedId).outcome, "rejected");

  const cancelledId = "44444444-4444-4444-8444-444444444444";
  const incomingCancelled = nextEvent(receiver, "call:incoming");
  caller.emit("call:invite", { to: bob, callId: cancelledId, callType: "audio" });
  await incomingCancelled;
  const cancelled = nextEvent(receiver, "call:ended");
  caller.emit("call:end", { to: bob, callId: cancelledId, reason: "hangup" });
  await cancelled;
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(history.get(cancelledId).outcome, "cancelled");

  const offline = nextEvent(caller, "getOnlineUsers");
  receiver.disconnect();
  otherDevice.disconnect();
  await offline;
  const oldVapid = [ENV.VAPID_PUBLIC_KEY, ENV.VAPID_PRIVATE_KEY, ENV.VAPID_SUBJECT];
  t.after(() => { [ENV.VAPID_PUBLIC_KEY, ENV.VAPID_PRIVATE_KEY, ENV.VAPID_SUBJECT] = oldVapid; });
  ENV.VAPID_PUBLIC_KEY = "";
  ENV.VAPID_PRIVATE_KEY = "";
  ENV.VAPID_SUBJECT = "";
  const unavailableId = "55555555-5555-4555-8555-555555555555";
  const unavailable = nextEvent(caller, "call:unavailable");
  caller.emit("call:invite", { to: bob, callId: unavailableId, callType: "audio" });
  await unavailable;
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(history.get(unavailableId).outcome, "unavailable");
  ENV.VAPID_PUBLIC_KEY = "test-public";
  ENV.VAPID_PRIVATE_KEY = "test-private";
  ENV.VAPID_SUBJECT = "mailto:test@example.test";
  t.mock.method(NotificationPreference, "findOne", () => ({ lean: async () => ({ enabled: true, voiceCalls: true }) }));
  t.mock.method(PushSubscription, "exists", async () => true);
  t.mock.method(PushSubscription, "find", () => ({ lean: async () => [{ endpoint: "https://fcm.googleapis.com/fcm/send/test", keys: {} }] }));
  let pushDelivered;
  const pushed = new Promise((resolve) => { pushDelivered = resolve; });
  t.mock.method(webPush, "sendNotification", async (_subscription, payload) => pushDelivered(JSON.parse(payload)));
  const offlineCall = "22222222-2222-4222-8222-222222222222";
  caller.emit("call:invite", { to: bob, callId: offlineCall, callType: "audio" });
  assert.equal((await pushed).callId, offlineCall);
  assert.equal(await caller.timeout(3000).emitWithAck("call:pending", { callId: offlineCall }), null);

  const reopened = connect(url, {
    extraHeaders: { Cookie: `jwt=${jwt.sign({ userId: bob }, process.env.JWT_SECRET)}` },
    forceNew: true,
    reconnection: false,
  });
  sockets.push(reopened);
  const ringingOnReturn = nextEvent(reopened, "call:incoming");
  await nextEvent(reopened, "connect");
  assert.equal((await ringingOnReturn).callId, offlineCall);
  const pending = await reopened.timeout(3000).emitWithAck("call:pending", { callId: offlineCall });
  assert.equal(pending.from, alice);
  assert.equal(pending.callType, "audio");
  const acceptedAfterPush = nextEvent(caller, "call:accepted");
  reopened.emit("call:accept", { to: alice, callId: offlineCall });
  assert.equal((await acceptedAfterPush).callId, offlineCall);
  const endedAfterPush = nextEvent(reopened, "call:ended");
  caller.emit("call:end", { to: bob, callId: offlineCall, reason: "hangup" });
  assert.equal((await endedAfterPush).reason, "hangup");
});
