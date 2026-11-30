import mongoose from "mongoose";
import cloudinary from "../lib/cloudinary.js";
import { io, getActivePushEndpoints } from "../lib/socket.js";
import { sendPush } from "../lib/push.js";
import Message from "../models/Message.js";
import User from "../models/User.js";
import Friendship, { areFriends, friendPair } from "../models/Friendship.js";
import ChatSettings from "../models/ChatSettings.js";

// Fields of a user document that are safe to send to other clients.
const PUBLIC_USER_FIELDS = "fullName username email profilePic bio createdAt";

const isValidId = (id) => mongoose.isValidObjectId(id);

export const getPendingReceipts = async (req, res) => {
  try {
    const messages = await Message.find({ receiverId: req.user._id, deliveredAt: null }).lean();
    res.json(messages);
  } catch (error) {
    console.error("Could not load pending messages:", error);
    res.status(500).json({ message: "Could not load pending messages." });
  }
};

export const acknowledgeMessages = async (req, res) => {
  const { ids, read } = req.body;
  if (!Array.isArray(ids) || ids.length > 100 || !ids.every(isValidId) || typeof read !== "boolean") {
    return res.status(400).json({ message: "Invalid message receipt." });
  }
  try {
    const now = new Date();
    for (const id of new Set(ids)) {
      const filter = { _id: id, receiverId: req.user._id, [read ? "readAt" : "deliveredAt"]: null };
      const update = read
        ? [{ $set: { deliveredAt: { $ifNull: ["$deliveredAt", now] }, readAt: now } }]
        : { $set: { deliveredAt: now } };
      const message = await Message.findOneAndUpdate(filter, update, { new: true });
      if (!message) continue;
      const receipt = { messageId: String(message._id), deliveredAt: message.deliveredAt, readAt: message.readAt };
      io.to(String(message.senderId)).emit("messageReceipt", receipt);
      io.to(String(message.receiverId)).emit("messageReceipt", receipt);
    }
    res.sendStatus(204);
  } catch (error) {
    console.error("Could not acknowledge messages:", error);
    res.status(500).json({ message: "Could not acknowledge messages." });
  }
};

// Latest visible message per user the logged-in user has exchanged messages with,
// ordered most recent first (Map keeps insertion order).
const getChatPartnerIds = async (loggedInUserId) => {
  const messages = await Message.find({
    $or: [{ senderId: loggedInUserId }, { receiverId: loggedInUserId }],
    hiddenFor: { $ne: loggedInUserId },
  }).select("senderId receiverId text image statusId createdAt").sort({ createdAt: -1 });

  const latest = new Map();
  for (const msg of messages) {
    const mine = msg.senderId.toString() === loggedInUserId.toString();
    const peerId = mine ? msg.receiverId.toString() : msg.senderId.toString();
    if (latest.has(peerId)) continue;
    latest.set(peerId, {
      text: msg.text || "",
      hasImage: !!msg.image,
      isStatusReply: !!msg.statusId,
      fromMe: mine,
      createdAt: msg.createdAt,
    });
  }
  return latest;
};

export const getAllContacts = async (req, res) => {
  try {
    const loggedInUserId = req.user._id;

    const friendships = await Friendship.find({
      status: "accepted",
      $or: [{ requester: loggedInUserId }, { recipient: loggedInUserId }],
    });
    const friendIds = friendships.map((f) =>
      String(f.requester) === String(loggedInUserId) ? f.recipient : f.requester
    );
    const filteredUsers = await User.find({ _id: { $in: friendIds } }).select(
      PUBLIC_USER_FIELDS
    );

    if (process.env.NODE_ENV !== "production") {
      console.log(
        `[contacts] user ${loggedInUserId} -> ${filteredUsers.length} contact(s)`
      );
    }

    res.status(200).json(filteredUsers);
  } catch (error) {
    console.log("Error in getAllContacts:", error);
    res.status(500).json({ message: "Server error" });
  }
};

export const getMessagesByUserId = async (req, res) => {
  try {
    const myId = req.user._id;
    const { id: userToChatId } = req.params;

    if (!isValidId(userToChatId)) {
      return res.status(400).json({ message: "Invalid user id." });
    }
    if (!await areFriends(myId, userToChatId)) {
      return res.status(403).json({ message: "Accept a friend request before chatting." });
    }

    const messages = await Message.find({
      $or: [
        { senderId: myId, receiverId: userToChatId },
        { senderId: userToChatId, receiverId: myId },
      ],
      hiddenFor: { $ne: myId },
    });

    res.status(200).json(messages);
  } catch (error) {
    console.log("Error in getMessages controller: ", error.message);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const getChatSettings = async (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) return res.status(400).json({ message: "Invalid user id." });
  try {
    if (!await areFriends(req.user._id, id)) return res.status(403).json({ message: "Only friends can access chat settings." });
    const settings = await ChatSettings.findOne({ pair: friendPair(req.user._id, id) });
    res.json({ theme: settings?.theme || "cyan", wallpaper: settings?.wallpaper || "" });
  } catch (error) {
    console.error("Could not load chat settings:", error);
    res.status(500).json({ message: "Could not load chat settings." });
  }
};

export const updateChatSettings = async (req, res) => {
  const { id } = req.params;
  const { theme, wallpaper } = req.body;
  if (!isValidId(id)) return res.status(400).json({ message: "Invalid user id." });
  if (theme === undefined && wallpaper === undefined) return res.status(400).json({ message: "Nothing to update." });
  if (theme !== undefined && !["cyan", "rose", "violet", "emerald", "amber", "sky"].includes(theme)) {
    return res.status(400).json({ message: "Invalid theme." });
  }
  if (wallpaper !== undefined && (typeof wallpaper !== "string" ||
      (wallpaper !== "" && !/^data:image\/(png|jpeg|webp);base64,/.test(wallpaper)))) {
    return res.status(400).json({ message: "Choose a PNG, JPEG or WebP wallpaper." });
  }
  try {
    if (!await areFriends(req.user._id, id)) return res.status(403).json({ message: "Only friends can change chat settings." });
    const update = {};
    if (theme !== undefined) update.theme = theme;
    if (wallpaper !== undefined) {
      update.wallpaper = wallpaper ? (await cloudinary.uploader.upload(wallpaper, { resource_type: "image" })).secure_url : "";
    }
    const settings = await ChatSettings.findOneAndUpdate(
      { pair: friendPair(req.user._id, id) }, { $set: update },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    const payload = { peerId: String(req.user._id), theme: settings.theme, wallpaper: settings.wallpaper };
    io.to(String(id)).emit("chatSettings", payload);
    io.to(String(req.user._id)).emit("chatSettings", { ...payload, peerId: id });
    res.json({ theme: settings.theme, wallpaper: settings.wallpaper });
  } catch (error) {
    console.error("Could not update chat settings:", error);
    res.status(500).json({ message: "Could not update chat settings." });
  }
};

export const deleteMessage = async (req, res) => {
  const { id } = req.params;
  const { scope } = req.body;
  if (!isValidId(id) || !["me", "everyone"].includes(scope)) {
    return res.status(400).json({ message: "Invalid message or deletion scope." });
  }
  try {
    const message = await Message.findById(id);
    if (!message) return res.status(404).json({ message: "Message not found." });
    const userId = String(req.user._id);
    const senderId = String(message.senderId);
    const receiverId = String(message.receiverId);
    if (![senderId, receiverId].includes(userId) || !await areFriends(senderId, receiverId)) {
      return res.status(403).json({ message: "Not authorized to delete this message." });
    }
    if (scope === "everyone" && userId !== senderId) {
      return res.status(403).json({ message: "Only the sender can delete for everyone." });
    }
    const result = scope === "everyone"
      ? await Message.deleteOne({ _id: id, senderId: req.user._id })
      : await Message.updateOne({ _id: id }, { $addToSet: { hiddenFor: req.user._id } });
    if (!(scope === "everyone" ? result.deletedCount : result.matchedCount)) {
      return res.status(404).json({ message: "Message not found." });
    }
    const payload = { messageId: String(message._id) };
    io.to(userId).emit("messageDeleted", payload);
    if (scope === "everyone") io.to(receiverId).emit("messageDeleted", payload);
    res.json({ message: "Message deleted." });
  } catch (error) {
    console.error("Could not delete message:", error);
    res.status(500).json({ message: "Could not delete message." });
  }
};

export const sendMessage = async (req, res) => {
  try {
    const { text, image } = req.body;
    const { id: receiverId } = req.params;
    const senderId = req.user._id;

    if (!isValidId(receiverId)) {
      return res.status(400).json({ message: "Invalid receiver id." });
    }
    if (!text && !image) {
      return res.status(400).json({ message: "Text or image is required." });
    }
    if (senderId.equals(receiverId)) {
      return res.status(400).json({ message: "Cannot send messages to yourself." });
    }
    if (!await areFriends(senderId, receiverId)) {
      return res.status(403).json({ message: "Accept a friend request before chatting." });
    }
    const receiverExists = await User.exists({ _id: receiverId });
    if (!receiverExists) {
      return res.status(404).json({ message: "Receiver not found." });
    }

    let imageUrl;
    if (image) {
      // upload base64 image to cloudinary
      const uploadResponse = await cloudinary.uploader.upload(image);
      imageUrl = uploadResponse.secure_url;
    }

    const newMessage = new Message({
      senderId,
      receiverId,
      text,
      image: imageUrl,
    });

    await newMessage.save();

    // Deliver to EVERY device of the receiver… and of the sender too, so a
    // person's other tabs/devices stay in sync (the sending device itself
    // ignores the echo because it already shows the message).
    io.to(String(receiverId)).emit("newMessage", newMessage);
    io.to(String(senderId)).emit("newMessage", newMessage);

    sendPush({
      user: receiverId,
      type: "messages",
      excludeEndpoints: getActivePushEndpoints(receiverId, senderId),
      payload: {
        type: "message",
        messageId: String(newMessage._id),
        peerId: String(senderId),
        title: req.user.fullName,
        body: text ? String(text).slice(0, 140) : "Sent a photo",
        icon: req.user.profilePic || "",
      },
    }).catch((error) => console.error("Could not send message notification:", error.code || error.name));

    res.status(201).json(newMessage);
  } catch (error) {
    console.log("Error in sendMessage controller: ", error.message);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const getChatPartners = async (req, res) => {
  try {
    const loggedInUserId = req.user._id;

    const latestByPartner = await getChatPartnerIds(loggedInUserId);
    if (latestByPartner.size === 0) return res.status(200).json([]);

    const friendships = await Friendship.find({
      status: "accepted",
      $or: [{ requester: loggedInUserId }, { recipient: loggedInUserId }],
    });
    const friendIds = new Set(friendships.map((f) =>
      String(f.requester) === String(loggedInUserId) ? String(f.recipient) : String(f.requester)
    ));
    const allowedIds = [...latestByPartner.keys()].filter((id) => friendIds.has(id));
    const users = await User.find({ _id: { $in: allowedIds } }).select(PUBLIC_USER_FIELDS);
    const byId = new Map(users.map((user) => [String(user._id), user]));
    const chatPartners = allowedIds
      .filter((id) => byId.has(id))
      .map((id) => ({ ...byId.get(id).toObject(), lastMessage: latestByPartner.get(id) }));

    if (process.env.NODE_ENV !== "production") {
      console.log(
        `[chats] user ${loggedInUserId} -> ${chatPartners.length} conversation partner(s)`
      );
    }

    res.status(200).json(chatPartners);
  } catch (error) {
    console.error("Error in getChatPartners: ", error.message);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const toggleReaction = async (req, res) => {
  try {
    const { id: messageId } = req.params;
    const { emoji } = req.body;
    const userId = req.user._id;

    if (!isValidId(messageId)) {
      return res.status(400).json({ message: "Invalid message id." });
    }
    if (!emoji) {
      return res.status(400).json({ message: "Emoji is required." });
    }

    const message = await Message.findById(messageId);
    if (!message) {
      return res.status(404).json({ message: "Message not found." });
    }
    if (![String(message.senderId), String(message.receiverId)].includes(String(userId)) ||
        !await areFriends(message.senderId, message.receiverId)) {
      return res.status(403).json({ message: "Not authorized to react to this message." });
    }

    // Find if this user already reacted to the message
    const existingReactionIndex = message.reactions.findIndex(
      (r) => r.userId.toString() === userId.toString()
    );

    if (existingReactionIndex > -1) {
      const existingReaction = message.reactions[existingReactionIndex];
      if (existingReaction.emoji === emoji) {
        // Toggle off if they clicked the exact same emoji
        message.reactions.splice(existingReactionIndex, 1);
      } else {
        // Update to new emoji if they clicked a different one
        message.reactions[existingReactionIndex].emoji = emoji;
      }
    } else {
      // Add new reaction
      message.reactions.push({ userId, emoji });
    }

    await message.save();

    // Broadcast the reaction to every device of both participants
    const responseData = { messageId, reactions: message.reactions };

    io.to(String(message.senderId)).emit("messageReaction", responseData);
    io.to(String(message.receiverId)).emit("messageReaction", responseData);

    res.status(200).json(message.reactions);
  } catch (error) {
    console.error("Error in toggleReaction controller: ", error.message);
    res.status(500).json({ error: "Internal server error" });
  }
};
