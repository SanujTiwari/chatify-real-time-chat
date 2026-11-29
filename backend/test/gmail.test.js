import assert from "node:assert/strict";
import test from "node:test";

test("Gmail app passwords are sent without formatting spaces", async () => {
  process.env.GMAIL_USER = "test@example.com";
  process.env.GMAIL_APP_PASSWORD = "abcd efgh ijkl mnop";

  const { transporter } = await import("../src/lib/gmail.js");
  assert.equal(transporter.options.auth.user, "test@example.com");
  assert.equal(transporter.options.auth.pass, "abcdefghijklmnop");
});
