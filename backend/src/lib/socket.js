import { Server } from "socket.io";
import http from "http";
import express from "express";
import mongoose from "mongoose";
import { socketAuthMiddleware } from "../middleware/socket.auth.middleware.js";
import { corsOriginCallback } from "./cors.js";
import { areFriends } from "../models/Friendship.js";

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  // Same origin policy as the REST API (see lib/cors.js): CLIENT_URL plus
  // explicitly configured origins; localhost/LAN only outside production.
  cors: {
    origin: corsOriginCallback,
    credentials: true,
  },
});

// apply authentication middleware to all socket connections
io.use(socketAuthMiddleware);

const isValidId = (id) => typeof id === "string" && mongoose.isValidObjectId(id);
// callId is generated on the client (crypto.randomUUID); accept either a
// UUID or a Mongo ObjectId so both ID styles validate.
const isValidCallId = (id) =>
  isValidId(id) ||
  (typeof id === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id));

/* ── Presence: one entry per connected DEVICE ───────────────────────────
   userId -> Set<socketId>. A user stays "online" until their LAST device
   disconnects (the old single-socket map showed users offline as soon as
   a second device overwrote / closed the entry).                       */
const userSockets = new Map();

const addSocket = (userId, socketId) => {
  let sockets = userSockets.get(userId);
  if (!sockets) {
    sockets = new Set();
    userSockets.set(userId, sockets);
  }
  const cameOnline = sockets.size === 0;
  sockets.add(socketId);
  return cameOnline;
};

const removeSocket = (userId, socketId) => {
  const sockets = userSockets.get(userId);
  if (!sockets) return false;
  sockets.delete(socketId);
  if (sockets.size === 0) {
    userSockets.delete(userId);
    return true; // fully offline now
  }
  return false; // other devices still connected
};

export const isUserOnline = (userId) => userSockets.has(String(userId));
export const getOnlineUserIds = () => [...userSockets.keys()];

// Broadcast only when somebody's online state actually changed.
const broadcastPresence = () => io.emit("getOnlineUsers", getOnlineUserIds());

/* ── Call bookkeeping ───────────────────────────────────────────────────
   callId   -> { caller, callee }
   userId   -> callId  (either role; one call per user at a time)       */
const activeCalls = new Map();
const userCall = new Map();

const isBusy = (userId) => userCall.has(userId);

const registerCall = (callId, callerId, calleeId, callerSocket) => {
  activeCalls.set(callId, { caller: callerId, callee: calleeId, callerSocket, calleeSocket: null });
  userCall.set(callerId, callId);
  userCall.set(calleeId, callId);
};

const clearCall = (callId) => {
  const call = activeCalls.get(callId);
  if (!call) return null;
  activeCalls.delete(callId);
  if (userCall.get(call.caller) === callId) userCall.delete(call.caller);
  if (userCall.get(call.callee) === callId) userCall.delete(call.callee);
  return call;
};

const isCallParticipant = (callId, userId) => {
  const call = activeCalls.get(callId);
  return !!call && (call.caller === userId || call.callee === userId);
};

io.on("connection", (socket) => {
  console.log("A user connected", socket.user.fullName);

  const userId = socket.userId;

  // Room per user: every device of that user receives events addressed
  // to them (messages, typing, reactions, call signaling).
  socket.join(userId);

  const cameOnline = addSocket(userId, socket.id);
  // Always send the current list to the socket that just connected…
  socket.emit("getOnlineUsers", getOnlineUserIds());
  // …and broadcast only if this connection changed overall presence.
  if (cameOnline) broadcastPresence();

  /* ── chat events ─────────────────────────────────────────────────── */
  socket.on("typing", async ({ receiverId } = {}) => {
    if (!isValidId(receiverId) || receiverId === userId) return;
    try {
      if (await areFriends(userId, receiverId)) io.to(receiverId).emit("typing", { senderId: userId });
    } catch (error) {
      console.error("Could not check friendship for typing:", error);
    }
  });

  socket.on("stopTyping", async ({ receiverId } = {}) => {
    if (!isValidId(receiverId) || receiverId === userId) return;
    try {
      if (await areFriends(userId, receiverId)) io.to(receiverId).emit("stopTyping", { senderId: userId });
    } catch (error) {
      console.error("Could not check friendship for typing:", error);
    }
  });

  /* ── call signaling ──────────────────────────────────────────────────
     Control channel:  call:invite / call:incoming / call:accept(al) /
     call:reject(ed) / call:end(ed) / call:busy / call:unavailable
     Media channel:    call:signal  (SDP offer/answer + ICE candidates) */
  socket.on("call:invite", async ({ to, callId, callType } = {}) => {
    if (!isValidId(to) || !isValidCallId(callId) || to === userId) return;
    if (callType !== "audio" && callType !== "video") return;
    try {
      if (!await areFriends(userId, to)) {
        return socket.emit("call:unavailable", { callId, to });
      }
    } catch (error) {
      console.error("Could not check friendship for call:", error);
      return socket.emit("call:unavailable", { callId, to });
    }
    if (!socket.connected) return;

    if (isBusy(userId) || isBusy(to)) {
      return socket.emit("call:busy", { callId, to });
    }
    if (!isUserOnline(to)) {
      return socket.emit("call:unavailable", { callId, to });
    }

    registerCall(callId, userId, to, socket.id);
    io.to(to).emit("call:incoming", {
      callId,
      callType,
      from: userId,
      fromName: socket.user.fullName,
      fromPic: socket.user.profilePic || "",
    });
  });

  socket.on("call:accept", ({ to, callId } = {}) => {
    if (!isValidId(to) || !isValidCallId(callId)) return;
    const call = activeCalls.get(callId);
    // Only the callee may accept, and only for their own live call.
    if (!call || call.callee !== userId || call.caller !== to) return;
    if (call.calleeSocket) {
      if (call.calleeSocket !== socket.id) socket.emit("call:answered-elsewhere", { callId });
      return;
    }
    call.calleeSocket = socket.id;
    socket.to(userId).emit("call:answered-elsewhere", { callId });
    io.to(call.callerSocket).emit("call:accepted", { callId, from: userId });
  });

  socket.on("call:reject", ({ to, callId } = {}) => {
    if (!isValidId(to) || !isValidCallId(callId)) return;
    const call = activeCalls.get(callId);
    if (!call || call.callee !== userId || call.caller !== to || call.calleeSocket) return;
    clearCall(callId);
    io.to(call.callerSocket).emit("call:rejected", { callId, from: userId });
    socket.to(userId).emit("call:ended", { callId, from: userId, reason: "declined" });
  });

  socket.on("call:end", ({ to, callId, reason } = {}) => {
    if (!isValidId(to) || !isValidCallId(callId)) return;
    const call = activeCalls.get(callId);
    if (!call || !isCallParticipant(callId, userId)) return;
    if (socket.id !== (call.caller === userId ? call.callerSocket : call.calleeSocket)) return;
    const other = call.caller === userId ? call.callee : call.caller;
    if (other === to) {
      clearCall(callId);
      io.to(to).emit("call:ended", {
        callId,
        from: userId,
        reason: typeof reason === "string" ? reason.slice(0, 40) : "ended",
      });
    }
  });

  socket.on("call:signal", ({ to, callId, data } = {}) => {
    if (!isValidId(to) || !isValidCallId(callId) || !data || typeof data !== "object") return;
    // Only participants of a live call may exchange SDP/ICE for it.
    if (!isCallParticipant(callId, userId)) return;
    const call = activeCalls.get(callId);
    const isCaller = call.caller === userId;
    if (to !== (isCaller ? call.callee : call.caller)) return;
    if (socket.id !== (isCaller ? call.callerSocket : call.calleeSocket)) return;
    const targetSocket = isCaller ? call.calleeSocket : call.callerSocket;
    if (targetSocket) io.to(targetSocket).emit("call:signal", { callId, from: userId, data });
  });

  /* ── disconnect ──────────────────────────────────────────────────── */
  socket.on("disconnect", () => {
    console.log("A user disconnected", socket.user.fullName);

    const wentOffline = removeSocket(userId, socket.id);
    if (wentOffline) broadcastPresence();

    const callId = userCall.get(userId);
    const call = activeCalls.get(callId);
    if (call && (socket.id === call.callerSocket || socket.id === call.calleeSocket ||
      (wentOffline && call.callee === userId && !call.calleeSocket))) {
      clearCall(callId);
      const other = call.caller === userId ? call.callee : call.caller;
      io.to(other).emit("call:ended", { callId, from: userId, reason: "disconnected" });
      socket.to(userId).emit("call:ended", { callId, from: userId, reason: "disconnected" });
    }
    // socket rooms are removed automatically on disconnect
  });
});

export { io, app, server };
