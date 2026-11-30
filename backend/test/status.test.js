import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import { createStatus, getStatusMedia, listStatuses, replyToStatus, updatePrivacy, viewStatus } from "../src/controllers/status.controller.js";
import Status from "../src/models/Status.js";
import User from "../src/models/User.js";
import Message from "../src/models/Message.js";
import Friendship from "../src/models/Friendship.js";
import { io } from "../src/lib/socket.js";

const alice = new mongoose.Types.ObjectId();
const bob = new mongoose.Types.ObjectId();
const outsider = new mongoose.Types.ObjectId();
const id = new mongoose.Types.ObjectId();
const response = () => ({
  statusCode: 200, headers: {},
  status(code) { this.statusCode = code; return this; },
  set(key, value) { Object.assign(this.headers, typeof key === "string" ? { [key]: value } : key); return this; },
  json(body) { this.body = body; return this; },
  send(body) { this.body = body; return this; },
  end() { return this; },
  sendStatus(code) { this.statusCode = code; return this; },
});
const req = (user, body = {}, extra = {}) => ({ user: { _id: user, fullName: "User" }, body, params: { id: String(id) }, headers: {}, ...extra });
const friendship = (query) => [String(alice), String(bob)].includes(String(query.$or[0].requester))
  ? [{ requester: alice, recipient: bob, status: "accepted" }] : [];

test("status privacy accepts only contacts and snapshots settings for 24 hours", async (t) => {
  t.mock.method(Friendship, "find", (query) => ({ lean: async () => friendship(query) }));
  let savedPrivacy;
  t.mock.method(User, "updateOne", async (_query, update) => { savedPrivacy = update.$set.statusPrivacy; });
  t.mock.method(User, "findById", () => ({ select: () => ({ lean: async () => ({ statusPrivacy: savedPrivacy }) }) }));
  t.mock.method(io, "to", () => ({ emit() {} }));

  const invalid = response();
  await updatePrivacy(req(alice, { mode: "only", users: [String(outsider)] }), invalid);
  assert.equal(invalid.statusCode, 400);
  const privacy = response();
  await updatePrivacy(req(alice, { mode: "only", users: [String(bob), String(bob)] }), privacy);
  assert.deepEqual(savedPrivacy, { mode: "only", users: [String(bob)] });
  let created;
  t.mock.method(Status, "create", async (data) => { created = data; return { ...data, _id: id }; });
  const before = Date.now();
  const result = response();
  await createStatus(req(alice, { text: "hello" }), result);
  assert.equal(result.statusCode, 201);
  assert.equal(created.privacy, "only");
  assert.deepEqual(created.audience, [String(bob)]);
  assert.ok(created.expiresAt.getTime() >= before + 86400000);
  assert.ok(created.expiresAt.getTime() <= Date.now() + 86400000);
  const invalidMedia = response();
  await createStatus(req(alice, { media: "AAAA", mediaType: "text/html" }), invalidMedia);
  assert.equal(invalidMedia.statusCode, 400);
});

test("status listing enforces audience and exposes viewer identities only to the owner", async (t) => {
  t.mock.method(Friendship, "find", (query) => ({ lean: async () => friendship(query) }));
  const records = [
    { _id: id, owner: { _id: bob, fullName: "Bob" }, privacy: "contacts", audience: [],
      viewers: [{ user: { _id: alice, fullName: "Alice" }, viewedAt: new Date() }], expiresAt: new Date(Date.now() + 10000) },
    { _id: new mongoose.Types.ObjectId(), owner: { _id: bob, fullName: "Bob" }, privacy: "except", audience: [alice], viewers: [], expiresAt: new Date(Date.now() + 10000) },
    { _id: new mongoose.Types.ObjectId(), owner: { _id: bob, fullName: "Bob" }, privacy: "only", audience: [outsider], viewers: [], expiresAt: new Date(Date.now() + 10000) },
    { _id: new mongoose.Types.ObjectId(), owner: { _id: bob, fullName: "Bob" }, privacy: "only", audience: [alice], viewers: [], expiresAt: new Date(Date.now() + 10000) },
    { _id: new mongoose.Types.ObjectId(), owner: { _id: alice, fullName: "Alice" }, privacy: "only", audience: [], viewers: [{ user: { _id: bob, fullName: "Bob" } }], expiresAt: new Date(Date.now() + 10000) },
  ];
  t.mock.method(Status, "find", () => ({
    sort() { return this; }, populate() { return this; }, lean: async () => records,
  }));
  const res = response();
  await listStatuses(req(alice), res);
  assert.equal(res.body.length, 3);
  const friendStatus = res.body.find((status) => String(status.owner._id) === String(bob));
  assert.equal(friendStatus.viewed, true);
  assert.equal("viewers" in friendStatus, false);
  assert.equal("audience" in friendStatus, false);
  assert.equal(res.body.find((status) => String(status.owner._id) === String(alice)).viewers[0].user.fullName, "Bob");
});

test("media and views enforce friendship, audience and expiry, including byte ranges", async (t) => {
  let record = { _id: id, owner: alice, privacy: "except", audience: [], viewers: [],
    media: Buffer.from("123456"), mediaType: "video/mp4", expiresAt: new Date(Date.now() + 10000) };
  t.mock.method(Friendship, "find", (query) => ({ lean: async () => friendship(query) }));
  t.mock.method(Status, "findOne", (query) => ({
    select() { return this; },
    lean: async () => record && String(query._id) === String(record._id) && record.expiresAt > query.expiresAt.$gt ? record : null,
  }));
  t.mock.method(Status, "updateOne", async () => {
    if (record.viewers.length) return { modifiedCount: 0 };
    record.viewers.push({ user: bob, viewedAt: new Date() });
    return { modifiedCount: 1 };
  });
  const events = [];
  t.mock.method(io, "to", (recipient) => ({ emit(event) { events.push([recipient, event]); } }));
  const denied = response();
  await getStatusMedia(req(outsider), denied);
  assert.equal(denied.statusCode, 404);
  record.audience = [bob];
  const excluded = response();
  await getStatusMedia(req(bob), excluded);
  assert.equal(excluded.statusCode, 404);
  record.audience = [];
  const range = response();
  await getStatusMedia(req(bob, {}, { headers: { range: "bytes=1-3" } }), range);
  assert.equal(range.statusCode, 206);
  assert.equal(range.body.toString(), "234");
  record.media = new mongoose.mongo.BSON.Binary(Buffer.from("123456"));
  const bsonRange = response();
  await getStatusMedia(req(bob, {}, { headers: { range: "bytes=-2" } }), bsonRange);
  assert.equal(bsonRange.body.toString(), "56");
  const invalidRange = response();
  await getStatusMedia(req(bob, {}, { headers: { range: "bytes=9-10" } }), invalidRange);
  assert.equal(invalidRange.statusCode, 416);
  await viewStatus(req(bob), response());
  await viewStatus(req(bob), response());
  assert.equal(events.length, 2);
  record.expiresAt = new Date(Date.now() - 1);
  const expired = response();
  await viewStatus(req(bob), expired);
  assert.equal(expired.statusCode, 404);
});

test("status reactions and replies can only be sent by allowed contacts", async (t) => {
  const status = { _id: id, owner: alice, privacy: "only", audience: [bob], viewers: [], expiresAt: new Date(Date.now() + 10000) };
  t.mock.method(Friendship, "find", (query) => ({ lean: async () => friendship(query) }));
  t.mock.method(Friendship, "exists", async () => true);
  t.mock.method(Status, "findOne", () => ({ lean: async () => status }));
  let created;
  t.mock.method(Message, "create", async (data) => { created = { ...data, _id: id }; return created; });
  const events = [];
  t.mock.method(io, "to", (recipient) => ({ emit(event) { events.push([recipient, event]); } }));
  const denied = response();
  await replyToStatus(req(outsider, { text: "hello", reaction: false }), denied);
  assert.equal(denied.statusCode, 404);
  const allowed = response();
  await replyToStatus(req(bob, { text: "👍", reaction: true }), allowed);
  assert.equal(allowed.statusCode, 201);
  assert.equal(created.text, "Reacted to your status: 👍");
  assert.equal(String(created.statusId), String(id));
  assert.deepEqual(events.map((event) => event[1]), ["newMessage", "newMessage"]);
});
