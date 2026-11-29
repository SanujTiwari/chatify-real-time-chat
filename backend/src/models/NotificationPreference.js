import mongoose from "mongoose";

const notificationPreferenceSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
  enabled: { type: Boolean, default: true },
  messages: { type: Boolean, default: true },
  voiceCalls: { type: Boolean, default: true },
  videoCalls: { type: Boolean, default: true },
  sound: { type: Boolean, default: true },
  privacy: { type: Boolean, default: false },
}, { timestamps: true });

export default mongoose.model("NotificationPreference", notificationPreferenceSchema);
