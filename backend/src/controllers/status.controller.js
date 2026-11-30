import mongoose from "mongoose";
import Status from "../models/Status.js";
import User from "../models/User.js";
import Message from "../models/Message.js";
import Friendship, { areFriends } from "../models/Friendship.js";
import { getActivePushEndpoints, io } from "../lib/socket.js";
import { sendPush } from "../lib/push.js";

const DAY = 24 * 60 * 60 * 1000;
const MAX_MEDIA_BYTES = 8 * 1024 * 1024;
const mediaTypes = new Set(["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm", "video/quicktime"]);
const validId = (id) => typeof id === "string" && mongoose.isValidObjectId(id);

const friendsOf = async (id) => {
  const friends = await Friendship.find({ status: "accepted", $or: [{ requester: id }, { recipient: id }] }).lean();
  return friends.map((friend) => String(friend.requester) === String(id) ? String(friend.recipient) : String(friend.requester));
};

const permitted = (status, userId, friendIds) => {
  if (String(status.owner?._id || status.owner) === userId) return true;
  if (!friendIds.includes(String(status.owner?._id || status.owner))) return false;
  const listed = status.audience.some((id) => String(id) === userId);
  return status.privacy === "contacts" || (status.privacy === "except" ? !listed : listed);
};

const findAccessible = async (id, userId, withMedia = false) => {
  if (!validId(id)) return null;
  let query = Status.findOne({ _id: id, expiresAt: { $gt: new Date() } });
  if (withMedia) query = query.select("+media");
  const status = await query.lean();
  if (!status || !permitted(status, userId, await friendsOf(userId))) return null;
  return status;
};

export const getPrivacy = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select("statusPrivacy").lean();
    if (!user) return res.status(404).json({ message: "User not found." });
    res.json({ mode: user.statusPrivacy?.mode || "contacts", users: user.statusPrivacy?.users || [] });
  } catch (error) {
    console.error("Could not load status privacy:", error);
    res.status(500).json({ message: "Could not load status privacy." });
  }
};

export const updatePrivacy = async (req, res) => {
  const { mode, users } = req.body;
  if (!["contacts", "except", "only"].includes(mode) || !Array.isArray(users) ||
      users.length > 1000 || !users.every(validId)) {
    return res.status(400).json({ message: "Invalid status privacy settings." });
  }
  try {
    const friendIds = new Set(await friendsOf(req.user._id));
    const unique = [...new Set(users)];
    if (unique.some((id) => !friendIds.has(id))) {
      return res.status(400).json({ message: "Status privacy can only include your contacts." });
    }
    const privacy = { mode, users: mode === "contacts" ? [] : unique };
    await User.updateOne({ _id: req.user._id }, { $set: { statusPrivacy: privacy } });
    res.json(privacy);
  } catch (error) {
    console.error("Could not update status privacy:", error);
    res.status(500).json({ message: "Could not update status privacy." });
  }
};

export const createStatus = async (req, res) => {
  const { text = "", mediaType = "", media = "" } = req.body;
  if (typeof text !== "string" || text.trim().length > 700 || typeof media !== "string" ||
      typeof mediaType !== "string" || (!text.trim() && !media) ||
      (media && (!mediaTypes.has(mediaType) || !/^[A-Za-z0-9+/]*={0,2}$/.test(media))) ||
      (!media && mediaType)) {
    return res.status(400).json({ message: "Choose text or a supported photo or video." });
  }
  if (media.length > Math.ceil(MAX_MEDIA_BYTES / 3) * 4) return res.status(413).json({ message: "Media must be 8 MB or less." });
  const bytes = media ? Buffer.from(media, "base64") : undefined;
  if (media && (!bytes.length || bytes.length > MAX_MEDIA_BYTES)) return res.status(400).json({ message: "Invalid media." });
  try {
    const user = await User.findById(req.user._id).select("statusPrivacy").lean();
    if (!user) return res.status(404).json({ message: "User not found." });
    const friends = await friendsOf(req.user._id);
    const status = await Status.create({
      owner: req.user._id, text: text.trim(), mediaType, media: bytes,
      privacy: user.statusPrivacy?.mode || "contacts",
      audience: user.statusPrivacy?.users || [],
      expiresAt: new Date(Date.now() + DAY),
    });
    for (const id of friends.filter((id) => permitted(status, id, [String(req.user._id)]))) {
      io.to(id).emit("statusChanged");
    }
    io.to(String(req.user._id)).emit("statusChanged");
    res.status(201).json({ _id: status._id });
  } catch (error) {
    console.error("Could not create status:", error);
    res.status(500).json({ message: "Could not create status." });
  }
};

export const listStatuses = async (req, res) => {
  try {
    const userId = String(req.user._id);
    const friends = await friendsOf(userId);
    const statuses = await Status.find({ owner: { $in: [userId, ...friends] }, expiresAt: { $gt: new Date() } })
      .sort({ createdAt: -1 }).populate("owner", "fullName username profilePic")
      .populate("viewers.user", "fullName username profilePic").lean();
    res.set("Cache-Control", "no-store");
    res.json(statuses.filter((status) => status.owner && permitted(status, userId, friends)).map((status) => ({
      _id: status._id, owner: status.owner, text: status.text, mediaType: status.mediaType,
      createdAt: status.createdAt, expiresAt: status.expiresAt,
      viewed: status.viewers.some((viewer) => String(viewer.user?._id || viewer.user) === userId),
      ...(String(status.owner._id) === userId && { viewers: status.viewers.filter((viewer) => viewer.user) }),
    })));
  } catch (error) {
    console.error("Could not load statuses:", error);
    res.status(500).json({ message: "Could not load statuses." });
  }
};

export const getStatusMedia = async (req, res) => {
  try {
    const status = await findAccessible(req.params.id, String(req.user._id), true);
    if (!status?.media || !status.mediaType) return res.status(404).json({ message: "Status media not found." });
    const bytes = Buffer.isBuffer(status.media) ? status.media : status.media.buffer;
    res.set({ "Cache-Control": "private, no-store", "Content-Type": status.mediaType,
      "X-Content-Type-Options": "nosniff", "Accept-Ranges": "bytes" });
    if (req.headers.range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      if (!match || (!match[1] && !match[2])) return res.status(416).set("Content-Range", `bytes */${bytes.length}`).end();
      const start = match[1] ? Number(match[1]) : Math.max(0, bytes.length - Number(match[2]));
      const end = match[1] && match[2] ? Math.min(Number(match[2]), bytes.length - 1) : bytes.length - 1;
      if (start >= bytes.length || start > end) return res.status(416).set("Content-Range", `bytes */${bytes.length}`).end();
      return res.status(206).set("Content-Range", `bytes ${start}-${end}/${bytes.length}`).send(bytes.subarray(start, end + 1));
    }
    res.send(bytes);
  } catch (error) {
    console.error("Could not load status media:", error);
    res.status(500).json({ message: "Could not load status media." });
  }
};

export const viewStatus = async (req, res) => {
  try {
    const userId = String(req.user._id);
    const status = await findAccessible(req.params.id, userId);
    if (!status) return res.status(404).json({ message: "Status not found or expired." });
    if (String(status.owner) !== userId) {
      const result = await Status.updateOne({ _id: status._id, expiresAt: { $gt: new Date() }, "viewers.user": { $ne: req.user._id } },
        { $push: { viewers: { user: req.user._id, viewedAt: new Date() } } });
      if (result.modifiedCount) {
        io.to(String(status.owner)).emit("statusChanged");
        io.to(userId).emit("statusChanged");
      }
    }
    res.sendStatus(204);
  } catch (error) {
    console.error("Could not record status view:", error);
    res.status(500).json({ message: "Could not record status view." });
  }
};

export const deleteStatus = async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: "Invalid status." });
  try {
    const status = await Status.findOne({ _id: req.params.id, owner: req.user._id }).lean();
    if (!status) return res.status(404).json({ message: "Status not found." });
    const friends = await friendsOf(req.user._id);
    await Status.deleteOne({ _id: req.params.id, owner: req.user._id });
    for (const id of friends.filter((id) => permitted(status, id, [String(req.user._id)]))) {
      io.to(id).emit("statusChanged");
    }
    io.to(String(req.user._id)).emit("statusChanged");
    res.sendStatus(204);
  } catch (error) {
    console.error("Could not delete status:", error);
    res.status(500).json({ message: "Could not delete status." });
  }
};

export const replyToStatus = async (req, res) => {
  const { text, reaction } = req.body;
  if (typeof text !== "string" || !text.trim() || text.trim().length > 500 || typeof reaction !== "boolean" ||
      (reaction && !["👍", "❤️", "😂", "😮", "😢", "🙏"].includes(text))) {
    return res.status(400).json({ message: "Invalid status reply." });
  }
  try {
    const userId = String(req.user._id);
    const status = await findAccessible(req.params.id, userId);
    if (!status || String(status.owner) === userId || !await areFriends(userId, status.owner)) {
      return res.status(404).json({ message: "Status not found or expired." });
    }
    const message = await Message.create({
      senderId: req.user._id, receiverId: status.owner,
      text: `${reaction ? "Reacted to your status" : "Replied to your status"}: ${text.trim()}`,
      statusId: status._id, statusExpiresAt: status.expiresAt,
    });
    io.to(String(status.owner)).emit("newMessage", message);
    io.to(userId).emit("newMessage", message);
    sendPush({
      user: status.owner, type: "messages", excludeEndpoints: getActivePushEndpoints(status.owner, userId),
      payload: { type: "message", messageId: String(message._id), peerId: userId, title: req.user.fullName,
        body: message.text.slice(0, 140), icon: req.user.profilePic || "" },
    }).catch((error) => console.error("Could not send status reply notification:", error.code || error.name));
    res.status(201).json(message);
  } catch (error) {
    console.error("Could not reply to status:", error);
    res.status(500).json({ message: "Could not reply to status." });
  }
};
