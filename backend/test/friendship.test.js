import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import router from "../src/routes/friend.route.js";
import { getMessagesByUserId, sendMessage, deleteMessage, updateChatSettings, acknowledgeMessages } from "../src/controllers/message.controller.js";
import Friendship from "../src/models/Friendship.js";
import User from "../src/models/User.js";
import Message from "../src/models/Message.js";
import ChatSettings from "../src/models/ChatSettings.js";
import cloudinary from "../src/lib/cloudinary.js";
import { io } from "../src/lib/socket.js";

const route = (method, path) => router.stack.find((layer) =>
  layer.route?.path === path && layer.route.methods[method]
).route.stack.at(-1).handle;
const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
  sendStatus(code) { this.statusCode = code; return this; },
});

test("receipts are limited to the recipient and cannot downgrade read messages", async (t) => {
  const alice = new mongoose.Types.ObjectId();
  const bob = new mongoose.Types.ObjectId();
  const id = new mongoose.Types.ObjectId();
  const message = { _id: id, senderId: alice, receiverId: bob, deliveredAt: null, readAt: null };
  const events = [];
  t.mock.method(Message, "findOneAndUpdate", async (filter, update) => {
    if (String(filter._id) !== String(id) || String(filter.receiverId) !== String(bob) ||
        (Object.hasOwn(filter, "readAt") && message.readAt) ||
        (Object.hasOwn(filter, "deliveredAt") && message.deliveredAt)) return null;
    if (Array.isArray(update)) {
      message.deliveredAt ||= update[0].$set.readAt;
      message.readAt = update[0].$set.readAt;
    } else message.deliveredAt = update.$set.deliveredAt;
    return { ...message };
  });
  t.mock.method(io, "to", (recipient) => ({ emit(event, data) { events.push({ recipient, event, data }); } }));
  const request = (user, read) => ({ user: { _id: user }, body: { ids: [String(id)], read } });
  await acknowledgeMessages(request(alice, true), response());
  assert.equal(message.readAt, null);
  assert.equal(events.length, 0);
  await acknowledgeMessages(request(bob, true), response());
  assert.ok(message.deliveredAt);
  assert.ok(message.readAt);
  assert.equal(events.length, 2);
  await acknowledgeMessages(request(bob, false), response());
  await acknowledgeMessages(request(bob, true), response());
  assert.equal(events.length, 2);
  assert.equal(events[0].data.readAt, message.readAt);
});

test("exact username or email lookup returns the matching user and relationship status", async (t) => {
  const alice = new mongoose.Types.ObjectId();
  const bob = new mongoose.Types.ObjectId();
  const match = { _id: bob, fullName: "Bob", username: "bob_name" };
  t.mock.method(User, "findOne", (query) => ({
    select: async () => query.$or.some((condition) =>
      condition.username === match.username ||
      condition.email?.test("Bob@example.com")
    ) ? match : null,
  }));
  t.mock.method(Friendship, "findOne", async () => ({ requester: alice, status: "pending" }));
  for (const q of ["BOB_NAME", "bob@example.com"]) {
    const res = response();
    await route("get", "/search")({ user: { _id: alice }, query: { q } }, res);
    assert.equal(res.body.user.fullName, "Bob");
    assert.equal(res.body.status, "sent");
  }
});

test("friend request must be accepted by recipient before messages can be read or sent", async (t) => {
  const alice = new mongoose.Types.ObjectId();
  const bob = new mongoose.Types.ObjectId();
  const requestId = new mongoose.Types.ObjectId();
  let friendship;
  t.mock.method(User, "exists", async () => true);
  t.mock.method(Friendship, "findOne", async () => friendship);
  t.mock.method(Friendship, "create", async (data) => {
    friendship = { ...data, _id: requestId };
    return friendship;
  });
  t.mock.method(Friendship, "exists", async (query) =>
    friendship?.pair === query.pair && friendship.status === query.status
  );
  t.mock.method(Friendship, "findOneAndUpdate", async (query, update) => {
    if (!friendship || String(query.recipient) !== String(friendship.recipient) ||
        String(query._id) !== String(friendship._id) || friendship.status !== query.status) return null;
    Object.assign(friendship, update);
    return friendship;
  });
  t.mock.method(Message, "find", async () => [{ text: "old message" }]);
  t.mock.method(Message.prototype, "save", async function () { return this; });
  t.mock.method(io, "to", () => ({ emit() {} }));

  const sendRequest = route("post", "/request/:id");
  const respond = route("post", "/requests/:id/:action");
  const self = response();
  await sendRequest({ user: { _id: alice }, params: { id: String(alice).toUpperCase() } }, self);
  assert.equal(self.statusCode, 400);
  const requestRes = response();
  await sendRequest({ user: { _id: alice }, params: { id: String(bob) } }, requestRes);
  assert.equal(requestRes.statusCode, 201);

  const blocked = response();
  await getMessagesByUserId({ user: { _id: alice }, params: { id: String(bob) } }, blocked);
  assert.equal(blocked.statusCode, 403);
  const blockedSend = response();
  await sendMessage({ user: { _id: alice }, params: { id: String(bob) }, body: { text: "hello" } }, blockedSend);
  assert.equal(blockedSend.statusCode, 403);

  const wrongUser = response();
  await respond({ user: { _id: alice }, params: { id: String(requestId), action: "accept" } }, wrongUser);
  assert.equal(wrongUser.statusCode, 404);
  const accepted = response();
  await respond({ user: { _id: bob }, params: { id: String(requestId), action: "accept" } }, accepted);
  assert.equal(accepted.statusCode, 200);

  const allowed = response();
  await getMessagesByUserId({ user: { _id: alice }, params: { id: String(bob) } }, allowed);
  assert.equal(allowed.statusCode, 200);
  assert.equal(allowed.body[0].text, "old message");
  const allowedSend = response();
  await sendMessage({ user: { _id: alice }, params: { id: String(bob) }, body: { text: "hello" } }, allowedSend);
  assert.equal(allowedSend.statusCode, 201);
});

test("message deletion is limited to participants and only the sender can delete for everyone", async (t) => {
  const alice = new mongoose.Types.ObjectId();
  const bob = new mongoose.Types.ObjectId();
  const outsider = new mongoose.Types.ObjectId();
  const id = new mongoose.Types.ObjectId();
  const message = { _id: id, senderId: alice, receiverId: bob };
  let hidden = false;
  let deleted = false;
  const events = [];
  t.mock.method(Message, "findById", async () => message);
  t.mock.method(Friendship, "exists", async () => true);
  t.mock.method(Message, "updateOne", async (query, update) => {
    hidden = query._id === String(id) && String(update.$addToSet.hiddenFor) === String(bob);
    return { matchedCount: 1 };
  });
  t.mock.method(Message, "deleteOne", async (query) => {
    deleted = query._id === String(id) && String(query.senderId) === String(alice);
    return { deletedCount: 1 };
  });
  t.mock.method(io, "to", (recipient) => ({ emit(event, data) { events.push({ recipient, event, data }); } }));

  const mine = response();
  await deleteMessage({ user: { _id: bob }, params: { id: String(id) }, body: { scope: "me" } }, mine);
  assert.equal(mine.statusCode, 200);
  assert.equal(hidden, true);
  assert.equal(deleted, false);
  assert.deepEqual(events.map((event) => event.recipient), [String(bob)]);

  for (const actor of [bob, outsider]) {
    const forbidden = response();
    await deleteMessage({ user: { _id: actor }, params: { id: String(id) }, body: { scope: "everyone" } }, forbidden);
    assert.equal(forbidden.statusCode, 403);
    assert.equal(deleted, false);
  }
  events.length = 0;
  const everyone = response();
  await deleteMessage({ user: { _id: alice }, params: { id: String(id) }, body: { scope: "everyone" } }, everyone);
  assert.equal(everyone.statusCode, 200);
  assert.equal(deleted, true);
  assert.deepEqual(events.map((event) => event.recipient).sort(), [String(alice), String(bob)].sort());
  assert.ok(events.every((event) => event.event === "messageDeleted" && event.data.messageId === String(id)));
});

test("shared wallpaper requires friendship and is published to both participants", async (t) => {
  const alice = new mongoose.Types.ObjectId();
  const bob = new mongoose.Types.ObjectId();
  let friends = false;
  const recipients = [];
  t.mock.method(Friendship, "exists", async () => friends);
  t.mock.method(cloudinary.uploader, "upload", async () => ({ secure_url: "https://example.test/wallpaper.png" }));
  t.mock.method(ChatSettings, "findOneAndUpdate", async (_query, update) => ({
    theme: "cyan", wallpaper: update.$set.wallpaper,
  }));
  t.mock.method(io, "to", (id) => ({ emit(event) { recipients.push({ id, event }); } }));

  const req = { user: { _id: alice }, params: { id: String(bob) }, body: { wallpaper: "data:image/png;base64,AAAA" } };
  const blocked = response();
  await updateChatSettings(req, blocked);
  assert.equal(blocked.statusCode, 403);
  assert.equal(recipients.length, 0);

  friends = true;
  const allowed = response();
  await updateChatSettings(req, allowed);
  assert.equal(allowed.body.wallpaper, "https://example.test/wallpaper.png");
  assert.deepEqual(recipients.map((item) => item.id).sort(), [String(alice), String(bob)].sort());
});
