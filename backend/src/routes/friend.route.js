import express from "express";
import mongoose from "mongoose";
import User from "../models/User.js";
import Friendship, { friendPair } from "../models/Friendship.js";
import { protectRoute } from "../middleware/auth.middleware.js";
import { arcjetProtection } from "../middleware/arcjet.middleware.js";
import { io } from "../lib/socket.js";

const router = express.Router();
router.use(arcjetProtection, protectRoute);

router.get("/search", async (req, res) => {
  const query = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
  if (!query || query.length > 254) return res.status(400).json({ message: "Enter a username or email." });
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  try {
    const user = await User.findOne({
      _id: { $ne: req.user._id },
      $or: [{ username: query }, { email: new RegExp(`^${escaped}$`, "i") }],
    }).select("fullName username profilePic");
    if (!user) return res.json(null);
    const friendship = await Friendship.findOne({ pair: friendPair(req.user._id, user._id) });
    const status = friendship?.status === "pending"
      ? (String(friendship.requester) === String(req.user._id) ? "sent" : "received")
      : friendship?.status === "accepted" ? "friends" : "none";
    res.json({ user, status });
  } catch (error) {
    console.error("Friend search failed:", error);
    res.status(500).json({ message: "Could not search users." });
  }
});

router.post("/request/:id", async (req, res) => {
  const id = req.params.id;
  if (!mongoose.isValidObjectId(id) || new mongoose.Types.ObjectId(id).equals(req.user._id)) {
    return res.status(400).json({ message: "Invalid user." });
  }
  try {
    if (!await User.exists({ _id: id })) return res.status(404).json({ message: "User not found." });
    const pair = friendPair(req.user._id, id);
    const existing = await Friendship.findOne({ pair });
    if (existing && existing.status !== "declined") {
      return res.status(409).json({ message: "A request or friendship already exists." });
    }
    if (existing) {
      const updated = await Friendship.findOneAndUpdate(
        { _id: existing._id, status: "declined" },
        { requester: req.user._id, recipient: id, status: "pending", unread: true },
        { new: true }
      );
      if (!updated) return res.status(409).json({ message: "A request or friendship already exists." });
    } else {
      await Friendship.create({ pair, requester: req.user._id, recipient: id, status: "pending", unread: true });
    }
    io.to(id).emit("friend:changed");
    res.status(201).json({ message: "Friend request sent." });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "A request or friendship already exists." });
    console.error("Friend request failed:", error);
    res.status(500).json({ message: "Could not send friend request." });
  }
});

router.get("/requests", async (req, res) => {
  try {
    const requests = await Friendship.find({ recipient: req.user._id, status: "pending" })
      .populate("requester", "fullName username profilePic")
      .sort({ updatedAt: -1 });
    res.json(requests);
  } catch (error) {
    console.error("Loading requests failed:", error);
    res.status(500).json({ message: "Could not load friend requests." });
  }
});

router.post("/requests/seen", async (req, res) => {
  const { ids } = req.body;
  if (!Array.isArray(ids) || ids.some((id) => !mongoose.isValidObjectId(id))) {
    return res.status(400).json({ message: "Invalid notification IDs." });
  }
  try {
    await Friendship.updateMany({ _id: { $in: ids }, recipient: req.user._id, status: "pending", unread: true }, { unread: false });
    io.to(String(req.user._id)).emit("friend:changed");
    res.json({ message: "Notifications marked as seen." });
  } catch (error) {
    console.error("Marking requests seen failed:", error);
    res.status(500).json({ message: "Could not mark notifications as seen." });
  }
});

router.post("/requests/:id/:action", async (req, res) => {
  const { id, action } = req.params;
  if (!mongoose.isValidObjectId(id) || !["accept", "decline"].includes(action)) {
    return res.status(400).json({ message: "Invalid request." });
  }
  try {
    const friendship = await Friendship.findOneAndUpdate(
      { _id: id, recipient: req.user._id, status: "pending" },
      { status: action === "accept" ? "accepted" : "declined", unread: false },
      { new: true }
    );
    if (!friendship) return res.status(404).json({ message: "Request not found." });
    io.to(String(friendship.requester)).emit("friend:changed");
    io.to(String(friendship.recipient)).emit("friend:changed");
    res.json({ message: `Friend request ${friendship.status}.` });
  } catch (error) {
    console.error("Responding to request failed:", error);
    res.status(500).json({ message: "Could not update friend request." });
  }
});

export default router;
