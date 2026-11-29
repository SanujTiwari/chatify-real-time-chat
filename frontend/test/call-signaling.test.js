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
  const [caller, receiver, otherDevice] = sockets;

  const incoming = [nextEvent(receiver, "call:incoming"), nextEvent(otherDevice, "call:incoming")];
  caller.emit("call:invite", { to: bob, callId, callType: "video" });
  await Promise.all(incoming);

  const accepted = nextEvent(caller, "call:accepted");
  const dismissed = nextEvent(otherDevice, "call:answered-elsewhere");
  receiver.emit("call:accept", { to: alice, callId });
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

  const ended = nextEvent(receiver, "call:ended");
  caller.emit("call:end", { to: bob, callId, reason: "hangup" });
  assert.equal((await ended).reason, "hangup");
});
