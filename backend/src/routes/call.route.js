import express from "express";
import { ENV } from "../lib/env.js";
import { protectRoute } from "../middleware/auth.middleware.js";
import { arcjetProtection } from "../middleware/arcjet.middleware.js";
import CallRecord from "../models/CallRecord.js";

const router = express.Router();

router.get("/history", protectRoute, arcjetProtection, async (req, res) => {
  try {
    const records = await CallRecord.find({ $or: [{ caller: req.user._id }, { callee: req.user._id }] })
      .sort({ startedAt: -1 }).populate("caller", "fullName profilePic username")
      .populate("callee", "fullName profilePic username").lean();
    res.set("Cache-Control", "no-store");
    res.json(records.map((record) => ({
      _id: record._id, callType: record.callType, startedAt: record.startedAt,
      connectedAt: record.connectedAt, endedAt: record.endedAt, outcome: record.outcome,
      direction: String(record.caller?._id) === String(req.user._id) ? "outgoing" : "incoming",
      peer: String(record.caller?._id) === String(req.user._id) ? record.callee : record.caller,
    })));
  } catch (error) {
    console.error("Could not load call history:", error);
    res.status(500).json({ message: "Could not load call history." });
  }
});

router.get("/ice-servers", protectRoute, arcjetProtection, async (_req, res) => {
  res.set("Cache-Control", "no-store");
  const appName = ENV.METERED_APP_NAME?.trim();
  const apiKey = ENV.METERED_TURN_API_KEY?.trim();

  if (!appName && !apiKey) return res.json({ configured: false, iceServers: [] });
  if (!appName || !apiKey || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(appName)) {
    console.error("Metered TURN configuration is incomplete or invalid.");
    return res.status(503).json({ message: "Call relay configuration is invalid." });
  }

  const url = new URL(`https://${appName}.metered.live/api/v1/turn/credentials`);
  url.searchParams.set("apiKey", apiKey);
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: "error" });
    if (!response.ok) {
      console.error("Metered TURN credentials request failed with status:", response.status);
      return res.status(502).json({ message: "Could not obtain call relay credentials." });
    }

    const data = await response.json();
    const validServer = (server) => {
      const urls = Array.isArray(server?.urls) ? server.urls : [server?.urls];
      if (!urls.length || !urls.every((item) => typeof item === "string" && /^(stun|stuns|turn|turns):/i.test(item))) return false;
      return !urls.some((item) => /^turns?:/i.test(item)) ||
        (typeof server.username === "string" && server.username.length > 0 &&
          typeof server.credential === "string" && server.credential.length > 0);
    };
    if (!Array.isArray(data) || !data.length || !data.every(validServer) ||
      !data.some((server) => (Array.isArray(server.urls) ? server.urls : [server.urls]).some((item) => /^turns?:/i.test(item)))) {
      console.error("Metered TURN returned an invalid ICE server list.");
      return res.status(502).json({ message: "Call relay returned invalid credentials." });
    }

    const iceServers = data.map(({ urls, username, credential }) => ({
      urls,
      ...(username !== undefined && { username }),
      ...(credential !== undefined && { credential }),
    }));
    return res.json({ configured: true, iceServers });
  } catch (error) {
    console.error("Metered TURN credentials request failed:", error.name);
    return res.status(502).json({ message: "Could not obtain call relay credentials." });
  }
});

export default router;
