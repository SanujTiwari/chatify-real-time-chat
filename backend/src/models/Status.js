import mongoose from "mongoose";

const statusSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  text: { type: String, trim: true, maxlength: 700, default: "" },
  mediaType: { type: String, enum: ["", "image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm", "video/quicktime"], default: "" },
  media: { type: Buffer, select: false },
  privacy: { type: String, enum: ["contacts", "except", "only"], required: true },
  audience: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  viewers: [{ user: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, viewedAt: Date }],
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
}, { timestamps: true });

export default mongoose.model("Status", statusSchema);
