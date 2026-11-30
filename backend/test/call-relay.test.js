import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";
import router from "../src/routes/call.route.js";
import { ENV } from "../src/lib/env.js";
import User from "../src/models/User.js";
import CallRecord from "../src/models/CallRecord.js";

test("authenticated call relay configuration validates Metered responses without exposing its API key", async (t) => {
  const saved = { app: ENV.METERED_APP_NAME, key: ENV.METERED_TURN_API_KEY, jwt: ENV.JWT_SECRET };
  ENV.JWT_SECRET = "test-jwt-secret";
  t.after(() => {
    ENV.METERED_APP_NAME = saved.app;
    ENV.METERED_TURN_API_KEY = saved.key;
    ENV.JWT_SECRET = saved.jwt;
  });

  t.mock.method(User, "findById", (id) => ({ select: async () => ({ _id: id }) }));
  const app = express();
  app.use(cookieParser());
  const handlers = router.stack.find((layer) => layer.route?.path === "/ice-servers").route.stack;
  app.get("/api/calls/ice-servers", handlers[0].handle, handlers.at(-1).handle);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const request = globalThis.fetch;
  const endpoint = `http://127.0.0.1:${server.address().port}/api/calls/ice-servers`;
  const token = jwt.sign({ userId: "64a000000000000000000001" }, ENV.JWT_SECRET);
  const get = () => request(endpoint, { headers: { Cookie: `jwt=${token}` } });

  assert.equal((await request(endpoint)).status, 401);
  ENV.METERED_APP_NAME = "";
  ENV.METERED_TURN_API_KEY = "";
  const disabled = await get();
  assert.equal(disabled.headers.get("cache-control"), "no-store");
  assert.deepEqual(await disabled.json(), { configured: false, iceServers: [] });

  ENV.METERED_APP_NAME = "example";
  assert.equal((await get()).status, 503);
  ENV.METERED_TURN_API_KEY = "test-api-key";
  let upstream;
  t.mock.method(globalThis, "fetch", async (url) => {
    upstream = url;
    return { ok: true, json: async () => [
      { urls: "stun:relay.example.test:80" },
      { urls: ["turn:relay.example.test:80", "turns:relay.example.test:443"], username: "user", credential: "turn-password" },
    ] };
  });
  const success = await get();
  const body = await success.json();
  assert.equal(success.status, 200);
  assert.equal(upstream.hostname, "example.metered.live");
  assert.equal(upstream.searchParams.get("apiKey"), "test-api-key");
  assert.equal(body.configured, true);
  assert.equal(body.iceServers.length, 2);
  assert.ok(!JSON.stringify(body).includes("test-api-key"));

  globalThis.fetch.mock.mockImplementation(async () => ({
    ok: true, json: async () => [{ urls: "turn:relay.example.test:80" }],
  }));
  assert.equal((await get()).status, 502);
  globalThis.fetch.mock.mockImplementation(async () => ({ ok: false, status: 401 }));
  assert.equal((await get()).status, 502);
});

test("call history only queries the authenticated participant's calls", async (t) => {
  const saved = ENV.JWT_SECRET;
  ENV.JWT_SECRET = "history-test-secret";
  t.after(() => { ENV.JWT_SECRET = saved; });
  const alice = "64a000000000000000000001";
  const bob = "64a000000000000000000002";
  t.mock.method(User, "findById", (id) => ({ select: async () => ({ _id: id }) }));
  let filter;
  t.mock.method(CallRecord, "find", (query) => {
    filter = query;
    return {
      sort() { return this; }, populate() { return this; },
      lean: async () => [{ _id: "record", caller: { _id: bob, fullName: "Bob" },
        callee: { _id: alice, fullName: "Alice" }, callType: "video", outcome: "missed", startedAt: new Date() }],
    };
  });
  const app = express();
  app.use(cookieParser());
  const handlers = router.stack.find((layer) => layer.route?.path === "/history").route.stack;
  app.get("/history", handlers[0].handle, handlers.at(-1).handle);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}/history`;
  assert.equal((await fetch(url)).status, 401);
  const token = jwt.sign({ userId: alice }, ENV.JWT_SECRET);
  const res = await fetch(url, { headers: { Cookie: `jwt=${token}` } });
  const result = await res.json();
  assert.deepEqual(filter, { $or: [{ caller: alice }, { callee: alice }] });
  assert.equal(result[0].direction, "incoming");
  assert.equal(result[0].peer.fullName, "Bob");
  assert.equal(res.headers.get("cache-control"), "no-store");
});
