import mongoose from "mongoose";

const callRecordSchema = new mongoose.Schema({
  callId: { type: String, required: true, unique: true },
  caller: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  callee: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  callType: { type: String, enum: ["audio", "video"], required: true },
  startedAt: { type: Date, required: true },
  acceptedAt: Date,
  connectedAt: Date,
  endedAt: Date,
  outcome: { type: String, enum: ["ringing", "completed", "missed", "rejected", "cancelled", "busy", "unavailable", "failed", "interrupted"], required: true },
});

export default mongoose.model("CallRecord", callRecordSchema);
