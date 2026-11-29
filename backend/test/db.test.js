import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";

process.env.NODE_ENV = "production";
process.env.MONGO_URI = "mongodb+srv://example.invalid/test";
const { connectDB } = await import("../src/lib/db.js");

test("SRV DNS failures are reported without claiming an IP allowlist issue", async (t) => {
  const error = Object.assign(new Error("querySrv ENOTFOUND"), {
    code: "ENOTFOUND",
    syscall: "querySrv",
  });
  const messages = [];
  t.mock.method(mongoose, "connect", async () => { throw error; });
  t.mock.method(console, "error", (...args) => messages.push(args.join(" ")));
  t.mock.method(process, "exit", () => { throw new Error("exit"); });

  await assert.rejects(connectDB(), /exit/);
  assert.ok(messages.some((message) => message.includes("SRV hostname could not be resolved")));
  assert.ok(messages.some((message) => message.includes("refusing to start")));
  assert.ok(!messages.some((message) => message.includes("likely not whitelisted")));
});
