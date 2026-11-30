import express from "express";
import {
  getAllContacts,
  getChatPartners,
  getMessagesByUserId,
  sendMessage,
  toggleReaction,
  getChatSettings,
  updateChatSettings,
  deleteMessage,
  getPendingReceipts,
  acknowledgeMessages,
} from "../controllers/message.controller.js";
import { protectRoute } from "../middleware/auth.middleware.js";
import { arcjetProtection } from "../middleware/arcjet.middleware.js";

const router = express.Router();

// the middlewares execute in order - so requests get rate-limited first, then authenticated.
// this is actually more efficient since unauthenticated requests get blocked by rate limiting before hitting the auth middleware.
router.use(arcjetProtection, protectRoute);

router.get("/contacts", getAllContacts);
router.get("/chats", getChatPartners);
router.get("/receipts/pending", getPendingReceipts);
router.post("/receipts", acknowledgeMessages);
router.get("/settings/:id", getChatSettings);
router.put("/settings/:id", updateChatSettings);
router.delete("/message/:id", deleteMessage);
router.get("/:id", getMessagesByUserId);
router.post("/send/:id", sendMessage);
router.post("/react/:id", toggleReaction);

export default router;
