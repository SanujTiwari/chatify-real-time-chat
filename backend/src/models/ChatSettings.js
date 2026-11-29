import mongoose from "mongoose";

const chatSettingsSchema = new mongoose.Schema({
  pair: { type: String, required: true, unique: true },
  theme: { type: String, default: "cyan" },
  wallpaper: { type: String, default: "" },
}, { timestamps: true });

export default mongoose.model("ChatSettings", chatSettingsSchema);
