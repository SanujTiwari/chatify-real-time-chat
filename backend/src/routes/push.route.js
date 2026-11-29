import express from "express";
import PushSubscription from "../models/PushSubscription.js";
import NotificationPreference from "../models/NotificationPreference.js";
import { protectRoute } from "../middleware/auth.middleware.js";
import { arcjetProtection } from "../middleware/arcjet.middleware.js";
import { defaultPreferences, notificationPreferences, pushConfigured, validPushEndpoint } from "../lib/push.js";
import { ENV } from "../lib/env.js";

const router = express.Router();
router.use(protectRoute, arcjetProtection);

router.get("/config", (_req, res) => {
  res.set("Cache-Control", "no-store");
  if (!pushConfigured()) return res.status(503).json({ message: "Push notifications are not configured on the server." });
  return res.json({ publicKey: ENV.VAPID_PUBLIC_KEY });
});

router.get("/preferences", async (req, res) => {
  try {
    res.json(await notificationPreferences(req.user._id));
  } catch (error) {
    console.error("Could not load notification preferences:", error);
    res.status(500).json({ message: "Could not load notification preferences." });
  }
});

router.put("/preferences", async (req, res) => {
  const entries = Object.entries(req.body || {});
  if (!entries.length || entries.some(([key, value]) => !Object.hasOwn(defaultPreferences, key) || typeof value !== "boolean")) {
    return res.status(400).json({ message: "Invalid notification preferences." });
  }
  try {
    const preferences = await NotificationPreference.findOneAndUpdate(
      { user: req.user._id }, { $set: Object.fromEntries(entries) },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return res.json(Object.fromEntries(Object.keys(defaultPreferences).map((key) => [key, preferences[key]])));
  } catch (error) {
    console.error("Could not update notification preferences:", error);
    return res.status(500).json({ message: "Could not update notification preferences." });
  }
});

router.post("/subscriptions", async (req, res) => {
  const { endpoint, keys } = req.body || {};
  const validKey = (value, length) =>
    typeof value === "string" && /^[A-Za-z0-9_-]+$/.test(value) && Buffer.from(value, "base64url").length === length;
  if (!validPushEndpoint(endpoint) || !validKey(keys?.p256dh, 65) || !validKey(keys?.auth, 16)) {
    return res.status(400).json({ message: "Invalid push subscription." });
  }
  try {
    const existing = await PushSubscription.findOne({ endpoint });
    if (existing && String(existing.user) !== String(req.user._id)) {
      return res.status(409).json({ message: "This browser is registered to another account. Sign out of that account first." });
    }
    if (!existing && await PushSubscription.countDocuments({ user: req.user._id }) >= 20) {
      return res.status(429).json({ message: "Too many registered devices." });
    }
    await PushSubscription.findOneAndUpdate(
      { endpoint, user: req.user._id }, { $set: { keys } },
      { upsert: true, setDefaultsOnInsert: true }
    );
    return res.status(201).json({ message: "Device registered." });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "This browser is registered to another account." });
    console.error("Could not save push subscription:", error.code || error.name);
    return res.status(500).json({ message: "Could not register this device." });
  }
});

router.delete("/subscriptions", async (req, res) => {
  const { endpoint } = req.body || {};
  if (!validPushEndpoint(endpoint)) return res.status(400).json({ message: "Invalid push subscription." });
  try {
    await PushSubscription.deleteOne({ endpoint, user: req.user._id });
    return res.json({ message: "Device removed." });
  } catch (error) {
    console.error("Could not remove push subscription:", error.code || error.name);
    return res.status(500).json({ message: "Could not remove this device." });
  }
});

export default router;
