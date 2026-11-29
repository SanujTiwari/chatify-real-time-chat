import assert from "node:assert/strict";
import test from "node:test";

process.env.JWT_SECRET = "test-secret";
process.env.GMAIL_USER = "test@example.com";
process.env.GMAIL_APP_PASSWORD = "abcdefghijklmnop";

const { signup, login, googleLogin, verifyOTP, resendOTP, requestLoginOTP } = await import("../src/controllers/auth.controller.js");
const { default: User } = await import("../src/models/User.js");
const { transporter } = await import("../src/lib/gmail.js");
const { OAuth2Client } = await import("google-auth-library");
const { default: bcrypt } = await import("bcryptjs");

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    cookie() {},
  };
}

test("signup reports delivery failure and lets an unverified account retry", async (t) => {
  const findOne = User.findOne;
  const save = User.prototype.save;
  const sendMail = transporter.sendMail;
  t.after(() => {
    User.findOne = findOne;
    User.prototype.save = save;
    transporter.sendMail = sendMail;
  });

  User.findOne = async () => null;
  User.prototype.save = async function () { return this; };
  transporter.sendMail = async () => { throw new Error("SMTP unavailable"); };

  const res = response();
  await signup({ body: { fullName: "Test User", email: "test@example.com", password: "password" } }, res);
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.code, "OTP_DELIVERY_FAILED");
  assert.equal(res.body.email, "test@example.com");

  User.findOne = async () => ({ email: "test@example.com", isVerified: false });
  const retry = response();
  await signup({ body: { fullName: "Test User", email: "test@example.com", password: "password" } }, retry);
  assert.equal(retry.statusCode, 409);
  assert.equal(retry.body.code, "EMAIL_NOT_VERIFIED");
});

test("OTP requests surface mail delivery failures and succeed when mail is accepted", async (t) => {
  const findOne = User.findOne;
  const sendMail = transporter.sendMail;
  t.after(() => { User.findOne = findOne; transporter.sendMail = sendMail; });
  const user = { email: "test@example.com", isVerified: false, save: async () => {} };
  User.findOne = async () => user;
  transporter.sendMail = async () => { throw new Error("SMTP unavailable"); };

  for (const handler of [resendOTP, requestLoginOTP]) {
    const res = response();
    await handler({ body: { email: user.email } }, res);
    assert.equal(res.statusCode, 503);
    assert.match(res.body.message, /Could not send/);
  }

  transporter.sendMail = async () => ({ messageId: "test-message" });
  user.isVerified = true;
  const res = response();
  await requestLoginOTP({ body: { email: user.email } }, res);
  assert.equal(res.statusCode, 200);
  assert.match(user.otp, /^\d{6}$/);
});

test("OTP verification requires a code and an unexpired stored challenge", async (t) => {
  const findOne = User.findOne;
  const sendMail = transporter.sendMail;
  t.after(() => { User.findOne = findOne; transporter.sendMail = sendMail; });
  const user = {
    _id: "test-user",
    email: "test@example.com",
    fullName: "Test User",
    otp: undefined,
    otpExpires: undefined,
    save: async () => {},
  };
  User.findOne = async () => user;

  for (const otp of [undefined, "", "12345"]) {
    const res = response();
    await verifyOTP({ body: { email: user.email, otp } }, res);
    assert.equal(res.statusCode, 400);
  }

  user.otp = "123456";
  const missingExpiry = response();
  await verifyOTP({ body: { email: user.email, otp: user.otp } }, missingExpiry);
  assert.equal(missingExpiry.statusCode, 400);
  assert.equal(missingExpiry.body.message, "OTP expired");

  user.otpExpires = new Date(Date.now() - 1000);
  const expired = response();
  await verifyOTP({ body: { email: user.email, otp: user.otp } }, expired);
  assert.equal(expired.statusCode, 400);

  user.otpExpires = new Date(Date.now() + 60_000);
  transporter.sendMail = async () => ({ messageId: "test-message" });
  const valid = response();
  await verifyOTP({ body: { email: user.email, otp: user.otp } }, valid);
  assert.equal(valid.statusCode, 200);
  assert.equal(user.isVerified, true);
  assert.equal(user.otp, undefined);
});

test("password and Google login do not send OTP emails", async (t) => {
  const password = await bcrypt.hash("password", 4);
  const user = { _id: "test-user", email: "test@example.com", fullName: "Test", password, googleId: "google-id", isVerified: true };
  let existing = user;
  t.mock.method(User, "findOne", async () => existing);
  t.mock.method(User.prototype, "save", async function () { return this; });
  t.mock.method(OAuth2Client.prototype, "verifyIdToken", async () => ({
    getPayload: () => ({ sub: "google-id", email: user.email, name: user.fullName }),
  }));
  let emailsSent = 0;
  t.mock.method(transporter, "sendMail", async () => { emailsSent++; return { messageId: "test" }; });

  const passwordRes = response();
  await login({ body: { email: user.email, password: "password" } }, passwordRes);
  assert.equal(passwordRes.statusCode, 200);

  const googleRes = response();
  await googleLogin({ body: { credential: "valid-token" } }, googleRes);
  assert.equal(googleRes.statusCode, 200);

  existing = null;
  const newGoogleRes = response();
  await googleLogin({ body: { credential: "valid-token" } }, newGoogleRes);
  assert.equal(newGoogleRes.statusCode, 200);
  assert.equal(emailsSent, 0);
});

test("OTP login does not resend a welcome email for an already verified account", async (t) => {
  const user = {
    _id: "test-user", email: "test@example.com", fullName: "Test", isVerified: true,
    otp: "123456", otpExpires: new Date(Date.now() + 60_000), save: async () => {},
  };
  t.mock.method(User, "findOne", async () => user);
  let emailsSent = 0;
  t.mock.method(transporter, "sendMail", async () => { emailsSent++; return { messageId: "test" }; });
  const res = response();
  await verifyOTP({ body: { email: user.email, otp: "123456" } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(emailsSent, 0);
});
