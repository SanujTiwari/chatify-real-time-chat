import express from "express";
import { protectRoute } from "../middleware/auth.middleware.js";
import { arcjetProtection } from "../middleware/arcjet.middleware.js";
import { createStatus, deleteStatus, getPrivacy, getStatusMedia, listStatuses, replyToStatus, updatePrivacy, viewStatus } from "../controllers/status.controller.js";

const router = express.Router();
router.use(arcjetProtection, protectRoute);
router.get("/", listStatuses);
router.post("/", createStatus);
router.get("/privacy", getPrivacy);
router.put("/privacy", updatePrivacy);
router.get("/:id/media", getStatusMedia);
router.post("/:id/view", viewStatus);
router.post("/:id/reply", replyToStatus);
router.delete("/:id", deleteStatus);
export default router;
