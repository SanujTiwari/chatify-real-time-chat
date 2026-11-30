import { Server } from "socket.io";
import http from "http";
import express from "express";
import mongoose from "mongoose";
import { socketAuthMiddleware } from "../middleware/socket.auth.middleware.js";
import { corsOriginCallback } from "./cors.js";
import { areFriends } from "../models/Friendship.js";
import { hasPushRecipient, sendPush, validPushEndpoint } from "./push.js";
import CallRecord from "../models/CallRecord.js";
import { randomBytes, timingSafeEqual } from "node:crypto";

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
const pushViews = new Map();

export const getActivePushEndpoints = (userId, peerId) => {
  const endpoints = new Set();
  for (const socketId of userSockets.get(String(userId)) || []) {
    const view = pushViews.get(socketId);
    if (view?.visible && view.endpoint && (!peerId || view.peerId === String(peerId))) endpoints.add(view.endpoint);
  }
  return endpoints;
};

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
const CALL_RECONNECT_MS = 20000;

const isBusy = (userId) => userCall.has(userId);

const historyError = (call, error) => {
  console.error("Could not save call history:", error);
  io.to(call.caller).emit("call:history-error");
  io.to(call.callee).emit("call:history-error");
};

const historyChanged = (call) => {
  io.to(call.caller).emit("call:history");
  io.to(call.callee).emit("call:history");
};

const updateHistory = (callId, call, fields) => {
  call.historyQueue = (call.historyQueue || call.saved).then(async (saved) => {
    if (saved === false) return false;
    await CallRecord.updateOne({ callId }, { $set: fields });
    historyChanged(call);
    return true;
  }).catch((error) => { historyError(call, error); return true; });
};

const recordAttempt = (callId, caller, callee, callType, outcome) => {
  const call = { caller, callee };
  const now = new Date();
  CallRecord.create({ callId, caller, callee, callType, outcome, startedAt: now, endedAt: now })
    .then(() => historyChanged(call)).catch((error) => historyError(call, error));
};

const registerCall = (callId, callerId, calleeId, callerSocket, incoming) => {
  const timeout = setTimeout(() => {
    const call = clearCall(callId, "missed");
    if (!call) return;
    io.to(call.caller).emit("call:ended", { callId, reason: "timeout" });
    io.to(call.callee).emit("call:ended", { callId, reason: "timeout" });
  }, 45000);
  timeout.unref();
  const startedAt = new Date();
  const call = {
    caller: callerId, callee: calleeId, callerSocket, calleeSocket: null, incoming, timeout, startedAt,
    callerResumeToken: randomBytes(32).toString("hex"),
    calleeResumeToken: randomBytes(32).toString("hex"),
    reconnectTimers: {},
  };
  call.saved = CallRecord.create({
    callId, caller: callerId, callee: calleeId, callType: incoming.callType, startedAt, outcome: "ringing",
  }).then(() => { historyChanged(call); return true; }).catch((error) => { historyError(call, error); return false; });
  activeCalls.set(callId, call);
  userCall.set(callerId, callId);
  userCall.set(calleeId, callId);
};

const clearCall = (callId, outcome = "failed") => {
  const call = activeCalls.get(callId);
  if (!call) return null;
  clearTimeout(call.timeout);
  Object.values(call.reconnectTimers).forEach(clearTimeout);
  activeCalls.delete(callId);
  if (userCall.get(call.caller) === callId) userCall.delete(call.caller);
  if (userCall.get(call.callee) === callId) userCall.delete(call.callee);
  updateHistory(callId, call, { outcome: call.connectedAt ? "completed" : outcome,
    endedAt: new Date(), ...(call.acceptedAt && { acceptedAt: call.acceptedAt }),
    ...(call.connectedAt && { connectedAt: call.connectedAt }) });
  return call;
};

const isCallParticipant = (callId, userId) => {
  const call = activeCalls.get(callId);
  return !!call && (call.caller === userId || call.callee === userId);
};

const validResumeToken = (token, expected) =>
  typeof token === "string" && /^[0-9a-f]{64}$/.test(token) &&
  timingSafeEqual(Buffer.from(token, "hex"), Buffer.from(expected, "hex"));

const notifyIncomingCall = (call) => {
  const { incoming, callee } = call;
  return sendPush({
    user: callee,
    type: incoming.callType === "video" ? "videoCalls" : "voiceCalls",
    excludeEndpoints: getActivePushEndpoints(callee),
    payload: {
      type: "call", callId: incoming.callId, callType: incoming.callType,
      title: incoming.callType === "video" ? "Incoming Video Call" : "Incoming Voice Call",
      body: `${incoming.fromName} is calling`,
      icon: incoming.fromPic,
    },
  }).catch((error) => console.error("Could not send call notification:", error.code || error.name));
};

io.on("connection", (socket) => {
  console.log("A user connected", socket.user.fullName);

  const userId = socket.userId;

  // Room per user: every device of that user receives events addressed
  // to them (messages, typing, reactions, call signaling).
  socket.join(userId);

  // A call that rang while this user's socket was down is shown as soon as they are back.
  const pendingCall = activeCalls.get(userCall.get(userId));
  if (pendingCall?.callee === userId && !pendingCall.calleeSocket) socket.emit("call:incoming", pendingCall.incoming);

  const cameOnline = addSocket(userId, socket.id);
  // Always send the current list to the socket that just connected…
  socket.emit("getOnlineUsers", getOnlineUserIds());
  // …and broadcast only if this connection changed overall presence.
  if (cameOnline) broadcastPresence();

  socket.on("push:visibility", ({ endpoint, visible, peerId } = {}) => {
    if (!validPushEndpoint(endpoint) || typeof visible !== "boolean" ||
      (peerId != null && !isValidId(peerId))) {
      pushViews.delete(socket.id);
      return;
    }
    pushViews.set(socket.id, { endpoint, visible, peerId: peerId || null });
  });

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

    if (activeCalls.has(callId)) return socket.emit("call:busy", { callId, to });
    if (isBusy(userId) || isBusy(to)) {
      recordAttempt(callId, userId, to, callType, "busy");
      return socket.emit("call:busy", { callId, to });
    }
    const online = isUserOnline(to);
    if (!online) {
      try {
        if (!await hasPushRecipient(to, callType === "video" ? "videoCalls" : "voiceCalls")) {
          recordAttempt(callId, userId, to, callType, "unavailable");
          return socket.emit("call:unavailable", { callId, to });
        }
      } catch (error) {
        console.error("Could not check call notification recipients:", error);
        return socket.emit("call:unavailable", { callId, to });
      }
    }
    if (!socket.connected) return;
    if (activeCalls.has(callId)) return socket.emit("call:busy", { callId, to });
    if (isBusy(userId) || isBusy(to)) {
      recordAttempt(callId, userId, to, callType, "busy");
      return socket.emit("call:busy", { callId, to });
    }

    const incoming = {
      callId,
      callType,
      from: userId,
      fromName: socket.user.fullName,
      fromPic: socket.user.profilePic || "",
    };
    registerCall(callId, userId, to, socket.id, incoming);
    const saved = await activeCalls.get(callId).saved;
    if (!saved) {
      clearCall(callId);
      return socket.emit("call:error", { callId, message: "Could not save call history. Please try again." });
    }
    if (!activeCalls.has(callId)) return;
    socket.emit("call:resume-token", { callId, token: activeCalls.get(callId).callerResumeToken });
    io.to(to).emit("call:incoming", incoming);
    notifyIncomingCall(activeCalls.get(callId));
  });

  socket.on("call:pending", ({ callId } = {}, acknowledge) => {
    if (typeof acknowledge !== "function" || !isValidCallId(callId)) return;
    const call = activeCalls.get(callId);
    acknowledge(call && call.callee === userId && !call.calleeSocket ? call.incoming : null);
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
    socket.emit("call:resume-token", { callId, token: call.calleeResumeToken });
    call.acceptedAt = new Date();
    updateHistory(callId, call, { acceptedAt: call.acceptedAt });
    clearTimeout(call.timeout);
    call.timeout = null;
    socket.to(userId).emit("call:answered-elsewhere", { callId });
    io.to(call.callerSocket).emit("call:accepted", { callId, from: userId });
  });

  socket.on("call:reject", ({ to, callId } = {}) => {
    if (!isValidId(to) || !isValidCallId(callId)) return;
    const call = activeCalls.get(callId);
    if (!call || call.callee !== userId || call.caller !== to || call.calleeSocket) return;
    clearCall(callId, "rejected");
    io.to(call.callerSocket).emit("call:rejected", { callId, from: userId });
    socket.to(userId).emit("call:ended", { callId, from: userId, reason: "declined" });
  });

  socket.on("call:end", ({ to, callId, reason, token } = {}) => {
    if (!isValidId(to) || !isValidCallId(callId)) return;
    const call = activeCalls.get(callId);
    if (!call || !isCallParticipant(callId, userId)) return;
    const role = call.caller === userId ? "caller" : "callee";
    const owner = call[`${role}Socket`];
    if (socket.id !== owner && (owner || !call.connectedAt || !validResumeToken(token, call[`${role}ResumeToken`]))) return;
    const other = call.caller === userId ? call.callee : call.caller;
    if (other === to) {
      clearCall(callId, call.calleeSocket ? "failed" : reason === "timeout" ? "missed" : "cancelled");
      io.to(to).emit("call:ended", {
        callId,
        from: userId,
        reason: typeof reason === "string" ? reason.slice(0, 40) : "ended",
      });
    }
  });

  socket.on("call:connected", ({ callId } = {}) => {
    const call = activeCalls.get(callId);
    if (!call || !call.calleeSocket ||
        socket.id !== (call.caller === userId ? call.callerSocket : call.callee === userId ? call.calleeSocket : null)) return;
    if (!call.connectedAt) {
      call.connectedAt = new Date();
      updateHistory(callId, call, { connectedAt: call.connectedAt });
    }
  });

  socket.on("call:resume", ({ callId, token } = {}, acknowledge) => {
    if (typeof acknowledge !== "function") return;
    const call = isValidCallId(callId) && activeCalls.get(callId);
    const role = call?.caller === userId ? "caller" : call?.callee === userId ? "callee" : null;
    if (!role || !call.connectedAt || !validResumeToken(token, call[`${role}ResumeToken`])) {
      return acknowledge({ ok: false });
    }
    const socketKey = `${role}Socket`;
    if (call[socketKey] && call[socketKey] !== socket.id) return acknowledge({ ok: false });
    if (call[socketKey] === socket.id) return acknowledge({ ok: true });
    clearTimeout(call.reconnectTimers[role]);
    delete call.reconnectTimers[role];
    call[socketKey] = socket.id;
    acknowledge({ ok: true });
    if (call.callerSocket && call.calleeSocket) {
      io.to(call.callerSocket).emit("call:resumed", { callId });
      io.to(call.calleeSocket).emit("call:resumed", { callId });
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
  socket.on("disconnect", (reason) => {
    console.log("A user disconnected", socket.user.fullName);

    const wentOffline = removeSocket(userId, socket.id);
    pushViews.delete(socket.id);
    if (wentOffline) broadcastPresence();

    const callId = userCall.get(userId);
    const call = activeCalls.get(callId);
    if (call && (socket.id === call.callerSocket || socket.id === call.calleeSocket)) {
      if (call.connectedAt && reason !== "client namespace disconnect" && reason !== "server namespace disconnect") {
        const role = call.caller === userId ? "caller" : "callee";
        call[`${role}Socket`] = null;
        const peerSocket = role === "caller" ? call.calleeSocket : call.callerSocket;
        if (peerSocket) io.to(peerSocket).emit("call:reconnecting", { callId });
        const timer = setTimeout(() => {
          if (activeCalls.get(callId) !== call || call[`${role}Socket`]) return;
          clearCall(callId, "failed");
          io.to(call.caller).emit("call:ended", { callId, reason: "disconnected" });
          io.to(call.callee).emit("call:ended", { callId, reason: "disconnected" });
        }, CALL_RECONNECT_MS);
        timer.unref();
        call.reconnectTimers[role] = timer;
        return;
      }
      clearCall(callId, call.calleeSocket ? "failed" : "missed");
      const other = call.caller === userId ? call.callee : call.caller;
      io.to(other).emit("call:ended", { callId, from: userId, reason: "disconnected" });
      socket.to(userId).emit("call:ended", { callId, from: userId, reason: "disconnected" });
    } else if (call && wentOffline && call.callee === userId && !call.calleeSocket) {
      notifyIncomingCall(call);
    }
    // socket rooms are removed automatically on disconnect
  });
});

export { io, app, server };
