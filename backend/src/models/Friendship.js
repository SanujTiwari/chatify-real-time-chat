import mongoose from "mongoose";

const friendshipSchema = new mongoose.Schema({
  pair: { type: String, required: true, unique: true },
  requester: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  status: { type: String, enum: ["pending", "accepted", "declined"], required: true },
  unread: { type: Boolean, default: true },
}, { timestamps: true });

export const friendPair = (a, b) => [String(a).toLowerCase(), String(b).toLowerCase()].sort().join(":");
export const areFriends = async (a, b) =>
  Boolean(await Friendship.exists({ pair: friendPair(a, b), status: "accepted" }));

const Friendship = mongoose.model("Friendship", friendshipSchema);
export default Friendship;
