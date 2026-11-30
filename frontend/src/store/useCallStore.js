import { create } from "zustand";
import toast from "react-hot-toast";
import { useAuthStore } from "./useAuthStore";
import { axiosInstance } from "../lib/axios";

/* ── WebRTC helpers (module-scoped: not reactive state) ─────────────── */
const ICE_SERVERS = (() => {
  const servers = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ];
  // Optional TURN relay — required for many mobile/carrier NATs. Configure
  // with VITE_TURN_URL / VITE_TURN_USERNAME / VITE_TURN_CREDENTIAL.
  if (import.meta.env.VITE_TURN_URL) {
    servers.push({
      urls: import.meta.env.VITE_TURN_URL,
      username: import.meta.env.VITE_TURN_USERNAME,
      credential: import.meta.env.VITE_TURN_CREDENTIAL,
    });
  }
  return servers;
})();

const RING_TIMEOUT_MS = 45000;

class CallRelayError extends Error {}

const loadIceServers = async () => {
  try {
    const { data } = await axiosInstance.get("/calls/ice-servers", { timeout: 15000 });
    if (typeof data?.configured !== "boolean" || !Array.isArray(data.iceServers) ||
      (data.configured && data.iceServers.length === 0)) {
      throw new Error("Invalid ICE server response");
    }
    return [...ICE_SERVERS, ...data.iceServers];
  } catch (error) {
    console.error("Could not load call relay configuration:", error.message);
    throw new CallRelayError("Could not load call relay settings. Please try again or contact the administrator.");
  }
};

let peerConnection = null;
let pendingCandidates = [];
let ringTimeout = null;
let boundSocket = null;
let displayStream = null;
let signalQueue = Promise.resolve();
let mediaRequestPending = false;
let videoChangePending = false;
let resumeToken = null;
let reconnectTimeout = null;

const generateCallId = () => {
  try {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  } catch {
    /* insecure context — fall through */
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

const stopStream = (stream) => {
  stream?.getTracks?.().forEach((track) => track.stop());
};

// getUserMedia is only available in a secure context (HTTPS or localhost).
// Check that first so the user gets an actionable message instead of the
// browser's generic "mediaDevices is undefined".
const mediaSupport = () => {
  if (typeof window !== "undefined" && window.isSecureContext === false) {
    return { ok: false, reason: "insecure" };
  }
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    return { ok: false, reason: "unsupported" };
  }
  return { ok: true };
};

const mediaSupportMessage = (reason) =>
  reason === "insecure"
    ? "Calls need a secure context. On a phone, open the app over HTTPS (see README: HTTPS for phone calls) instead of http://<LAN-IP>."
    : "This browser does not support audio/video calls.";

// Turn a getUserMedia rejection into a clear, permission-focused message.
const describeMediaError = (err) => {
  switch (err?.name) {
    case "NotAllowedError":
    case "SecurityError":
      return "Microphone/camera permission denied. Allow access in your browser settings, then try again.";
    case "NotFoundError":
    case "OverconstrainedError":
      return "No microphone or camera was found on this device.";
    case "NotReadableError":
      return "Your microphone/camera is already in use by another app.";
    default:
      return "Could not access microphone/camera.";
  }
};

export const useCallStore = create((set, get) => ({
  // call: null | { callId, peerId, peerName, peerPic, callType, status, direction }
  //   status: "ringing" | "incoming" | "connecting" | "active"
  call: null,
  localStream: null,
  remoteStream: null,
  micEnabled: true,
  cameraEnabled: true,
  screenSharing: false,
  screenStream: null,
  facingMode: "user",
  connectionState: "new",
  signalingReconnecting: false,

  receiveIncoming: ({ callId, callType, from, fromName, fromPic }) => {
    const current = get().call;
    if (current) return current.callId === callId;
    set({
      call: {
        callId, peerId: from, peerName: fromName, peerPic: fromPic,
        callType, status: "incoming", direction: "incoming",
      },
      micEnabled: true,
      cameraEnabled: callType === "video",
      connectionState: "new",
    });
    return true;
  },

  /* ── signaling listeners (bound once per socket instance) ───────── */
  initCallListeners: () => {
    const socket = useAuthStore.getState().socket;
    if (!socket || socket === boundSocket) return;
    boundSocket = socket;

    socket.on("disconnect", () => {
      if (boundSocket !== socket || !get().call) return;
      if (get().call.status === "active" && resumeToken) {
        set({ signalingReconnecting: true });
        clearTimeout(reconnectTimeout);
        const callId = get().call.callId;
        reconnectTimeout = setTimeout(() => {
          if (get().call?.callId !== callId || !get().signalingReconnecting) return;
          toast.error("Call could not reconnect. Please call again.");
          get().cleanupCall();
        }, 25000);
        return;
      }
      toast.error("Call disconnected from the server. Please call again.");
      get().cleanupCall();
    });

    socket.on("connect", () => {
      const { call, signalingReconnecting } = get();
      if (boundSocket !== socket || !call || !signalingReconnecting || !resumeToken) return;
      socket.timeout(10000).emit("call:resume", { callId: call.callId, token: resumeToken }, (error, result) => {
        if (boundSocket !== socket || get().call?.callId !== call.callId) return;
        if (error || !result?.ok) {
          toast.error("Call could not reconnect. Please call again.");
          get().cleanupCall();
        }
      });
    });

    socket.on("call:resume-token", ({ callId, token }) => {
      if (get().call?.callId === callId && typeof token === "string") resumeToken = token;
    });

    socket.on("call:reconnecting", ({ callId }) => {
      if (get().call?.callId === callId) set({ signalingReconnecting: true });
    });

    socket.on("call:resumed", ({ callId }) => {
      const { call } = get();
      if (!call || call.callId !== callId) return;
      clearTimeout(reconnectTimeout);
      reconnectTimeout = null;
      set({ signalingReconnecting: false });
      if (call.direction === "outgoing") get().sendOffer({ iceRestart: true });
    });

    socket.on(
      "call:incoming",
      ({ callId, callType, from, fromName, fromPic }) => {
        if (!get().receiveIncoming({ callId, callType, from, fromName, fromPic })) {
          // Already in a call on this device — tell the caller we're busy.
          socket.emit("call:reject", { to: from, callId });
        }
      }
    );

    socket.on("call:accepted", async ({ callId }) => {
      const { call } = get();
      if (!call || call.callId !== callId || call.direction !== "outgoing") return;
      clearTimeout(ringTimeout);
      ringTimeout = null;
      set({ call: { ...call, status: "connecting" } });
      await get().sendOffer();
    });

    socket.on("call:answered-elsewhere", ({ callId }) => {
      if (get().call?.callId !== callId) return;
      toast("Call answered on another device");
      get().cleanupCall();
    });

    socket.on("call:rejected", ({ callId }) => {
      if (get().call?.callId !== callId) return;
      toast.error("Call declined");
      get().cleanupCall();
    });

    socket.on("call:busy", ({ callId }) => {
      if (get().call?.callId !== callId) return;
      toast.error("User is already in a call");
      get().cleanupCall();
    });

    socket.on("call:unavailable", ({ callId }) => {
      if (get().call?.callId !== callId) return;
      toast.error("User is offline");
      get().cleanupCall();
    });

    socket.on("call:error", ({ callId, message }) => {
      if (get().call?.callId !== callId) return;
      toast.error(message || "Could not start the call.");
      get().cleanupCall();
    });
    socket.on("call:history-error", () => toast.error("Could not save call history."));

    socket.on("call:ended", ({ callId, reason }) => {
      if (get().call?.callId !== callId) return;
      if (reason !== "hangup") toast(reason === "disconnected" ? "Call disconnected" : "Call ended");
      get().cleanupCall();
    });

    socket.on("call:signal", ({ callId, from, data }) => {
      const { call } = get();
      if (!call || call.callId !== callId || call.peerId !== from || !peerConnection) return;
      const pc = peerConnection;
      signalQueue = signalQueue.then(async () => {
        if (peerConnection !== pc || get().call?.callId !== callId) return;
        if (data?.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
          if (peerConnection !== pc || get().call?.callId !== callId) return;
          // Flush ICE candidates that arrived before the description
          const candidates = pendingCandidates;
          pendingCandidates = [];
          for (const candidate of candidates) {
            if (peerConnection !== pc || get().call?.callId !== callId) return;
            try {
              await pc.addIceCandidate(new RTCIceCandidate(candidate));
            } catch (err) {
              console.warn("addIceCandidate failed:", err);
            }
          }
          // Callee answers an offer from the caller
          if (data.sdp.type === "offer") {
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            if (peerConnection !== pc || get().call?.callId !== callId) return;
            socket.emit("call:signal", {
              to: from,
              callId,
              data: { sdp: pc.localDescription },
            });
          }
        } else if (data?.candidate) {
          if (pc.remoteDescription?.type) {
            await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
          } else {
            pendingCandidates.push(data.candidate);
          }
        }
      }).catch((err) => {
        console.error("Error handling call signal:", err);
        if (peerConnection === pc && get().call?.callId === callId) {
          toast.error("Could not establish the call. Please try again.");
          get().endCall();
        }
      });
    });
  },

  /* ── caller ─────────────────────────────────────────────────────── */
  startCall: async (callType, peer) => {
    const socket = useAuthStore.getState().socket;
    if (!socket?.connected) return toast.error("Not connected to server");
    if (get().call || mediaRequestPending) return toast.error("You are already starting or in a call");
    const support = mediaSupport();
    if (!support.ok) {
      return toast.error(mediaSupportMessage(support.reason));
    }

    const callId = generateCallId();
    mediaRequestPending = true;
    let localStream;
    try {
      localStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: callType === "video" ? { facingMode: "user" } : false,
      });

      const iceServers = await loadIceServers();
      if (!socket.connected || useAuthStore.getState().socket !== socket || get().call) {
        stopStream(localStream);
        toast.error("Could not start the call. Please try again.");
        return;
      }

      set({
        call: {
          callId,
          peerId: peer._id,
          peerName: peer.fullName,
          peerPic: peer.profilePic,
          callType,
          status: "ringing",
          direction: "outgoing",
        },
        localStream,
        remoteStream: null,
        micEnabled: true,
        cameraEnabled: callType === "video",
        connectionState: "new",
      });

      createPeerConnection(callId, peer._id, set, get, iceServers);
      localStream.getTracks().forEach((track) => peerConnection.addTrack(track, localStream));

      socket.emit("call:invite", { to: peer._id, callId, callType });

      ringTimeout = setTimeout(() => {
        const current = get().call;
        if (current?.callId === callId && current.status === "ringing") {
          socket.emit("call:end", { to: peer._id, callId, reason: "timeout" });
          toast.error("No answer");
          get().cleanupCall();
        }
      }, RING_TIMEOUT_MS);
    } catch (err) {
      console.error("startCall failed:", err);
      stopStream(localStream);
      toast.error(err instanceof CallRelayError ? err.message : describeMediaError(err));
      if (get().call?.callId === callId) get().cleanupCall();
    } finally {
      mediaRequestPending = false;
    }
  },

  /* ── callee ─────────────────────────────────────────────────────── */
  acceptCall: async ({ fromNotification = false } = {}) => {
    const { call } = get();
    const socket = useAuthStore.getState().socket;
    if (!call || call.status !== "incoming" || !socket?.connected || mediaRequestPending) return;
    const support = mediaSupport();
    if (!support.ok) {
      toast.error(mediaSupportMessage(support.reason));
      get().rejectCall();
      return;
    }

    mediaRequestPending = true;
    let localStream;
    try {
      localStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: call.callType === "video" ? { facingMode: "user" } : false,
      });

      const iceServers = await loadIceServers();
      if (get().call?.callId !== call.callId || get().call?.status !== "incoming" ||
        !socket.connected || useAuthStore.getState().socket !== socket) {
        stopStream(localStream);
        return;
      }

      set({
        localStream,
        remoteStream: null,
        micEnabled: true,
        cameraEnabled: call.callType === "video",
        call: { ...call, status: "connecting" },
        connectionState: "new",
      });

      createPeerConnection(call.callId, call.peerId, set, get, iceServers);
      localStream.getTracks().forEach((track) => peerConnection.addTrack(track, localStream));

      socket.emit("call:accept", { to: call.peerId, callId: call.callId });
    } catch (err) {
      console.error("acceptCall failed:", err);
      stopStream(localStream);
      if (get().call?.callId === call.callId) {
        if (fromNotification && !(err instanceof CallRelayError)) {
          toast.error("Tap Accept to start the call, and allow microphone/camera access.");
        } else {
          toast.error(err instanceof CallRelayError ? err.message : describeMediaError(err));
          get().rejectCall();
        }
      }
    } finally {
      mediaRequestPending = false;
    }
  },

  rejectCall: () => {
    const { call } = get();
    const socket = useAuthStore.getState().socket;
    if (call && socket) {
      socket.emit("call:reject", { to: call.peerId, callId: call.callId });
    }
    get().cleanupCall();
  },

  endCall: () => {
    const { call } = get();
    const socket = useAuthStore.getState().socket;
    if (call && socket) {
      socket.emit("call:end", {
        to: call.peerId, callId: call.callId, reason: "hangup",
        ...(!socket.connected && resumeToken && { token: resumeToken }),
      });
    }
    get().cleanupCall();
  },

  sendOffer: async ({ iceRestart = false } = {}) => {
    const { call } = get();
    const socket = useAuthStore.getState().socket;
    if (!call || !peerConnection || !socket) return;
    const pc = peerConnection;
    try {
      const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
      await pc.setLocalDescription(offer);
      if (peerConnection !== pc || get().call?.callId !== call.callId) return;
      socket.emit("call:signal", {
        to: call.peerId,
        callId: call.callId,
        data: { sdp: pc.localDescription },
      });
    } catch (err) {
      console.error("sendOffer failed:", err);
      if (peerConnection === pc && get().call?.callId === call.callId) {
        toast.error("Could not establish the call. Please try again.");
        get().endCall();
      }
    }
  },

  toggleMic: () => {
    const { localStream, micEnabled } = get();
    localStream?.getAudioTracks().forEach((track) => {
      track.enabled = !micEnabled;
    });
    set({ micEnabled: !micEnabled });
  },

  toggleCamera: async () => {
    const { call, localStream, cameraEnabled, screenSharing } = get();
    if (videoChangePending) return;
    const cameraTrack = localStream?.getVideoTracks()[0];
    if (!cameraEnabled && !screenSharing && cameraTrack && peerConnection) {
      const pc = peerConnection;
      const sender = pc.getSenders().find((item) => item.track?.kind === "video");
      if (!sender || sender.track !== cameraTrack) {
        videoChangePending = true;
        try {
          if (!sender) throw new Error("Camera sender not found");
          await sender.replaceTrack(cameraTrack);
          if (peerConnection !== pc || get().call?.callId !== call?.callId) return;
        } catch (error) {
          console.error("Could not restore camera:", error);
          toast.error("Could not restore the camera. Please try again.");
          return;
        } finally {
          videoChangePending = false;
        }
      }
    }
    localStream?.getVideoTracks().forEach((track) => {
      track.enabled = !cameraEnabled;
    });
    set({ cameraEnabled: !cameraEnabled });
  },

  switchCamera: async () => {
    const { call, localStream, facingMode } = get();
    if (!call || call.callType !== "video" || !localStream || !peerConnection || videoChangePending) return;
    const pc = peerConnection;
    const oldTrack = localStream.getVideoTracks()[0];
    if (!oldTrack) return toast.error("No camera is available to switch.");
    videoChangePending = true;
    let stream;
    try {
      const nextMode = facingMode === "user" ? "environment" : "user";
      const currentDevice = oldTrack.getSettings().deviceId;
      const devices = await navigator.mediaDevices.enumerateDevices();
      const otherCamera = devices.find((device) => device.kind === "videoinput" && device.deviceId && device.deviceId !== currentDevice);
      const video = otherCamera
        ? { deviceId: { exact: otherCamera.deviceId } }
        : { facingMode: { exact: nextMode } };
      stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
      const track = stream.getVideoTracks()[0];
      if (!track) throw new Error("No camera track returned");
      if (get().call?.callId !== call.callId || peerConnection !== pc) {
        stopStream(stream);
        return;
      }
      track.enabled = get().cameraEnabled;
      if (!get().screenSharing) {
        const sender = pc.getSenders().find((item) => item.track === oldTrack);
        if (!sender) throw new Error("Camera sender not found");
        await sender.replaceTrack(track);
      }
      if (get().call?.callId !== call.callId || peerConnection !== pc) {
        stopStream(stream);
        return;
      }
      localStream.removeTrack(oldTrack);
      localStream.addTrack(track);
      oldTrack.stop();
      set({ localStream: new MediaStream(localStream.getTracks()), facingMode: track.getSettings().facingMode || nextMode });
    } catch (error) {
      stopStream(stream);
      console.error("Could not switch camera:", error);
      toast.error("Could not switch cameras. Another camera may not be available.");
    } finally {
      videoChangePending = false;
      if (displayStream?.getVideoTracks()[0]?.readyState === "ended") get().stopScreenShare();
    }
  },

  startScreenShare: async () => {
    const { call } = get();
    if (!call || call.callType !== "video" || !peerConnection || videoChangePending || get().screenSharing) return;
    if (!navigator.mediaDevices?.getDisplayMedia) {
      return toast.error("Screen sharing is not supported by this browser. Try a supported desktop or mobile browser over HTTPS.");
    }
    videoChangePending = true;
    const pc = peerConnection;
    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      if (get().call?.callId !== call.callId || peerConnection !== pc) {
        stopStream(stream);
        return;
      }
      const track = stream.getVideoTracks()[0];
      const sender = pc.getSenders().find((item) => item.track?.kind === "video");
      if (!track || !sender) {
        stopStream(stream);
        return toast.error("Could not share the screen in this call.");
      }
      await sender.replaceTrack(track);
      if (get().call?.callId !== call.callId || peerConnection !== pc) {
        stopStream(stream);
        return;
      }
      displayStream = stream;
      track.onended = () => get().stopScreenShare();
      set({ screenSharing: true, screenStream: stream });
    } catch (error) {
      stopStream(stream);
      console.error("Screen sharing failed:", error);
      toast.error("Could not share the screen.");
    } finally {
      videoChangePending = false;
      if (displayStream?.getVideoTracks()[0]?.readyState === "ended") get().stopScreenShare();
    }
  },

  stopScreenShare: async () => {
    if (videoChangePending) return;
    const stream = displayStream;
    if (!stream) return;
    videoChangePending = true;
    displayStream = null;
    const callId = get().call?.callId;
    const screenTrack = stream.getVideoTracks()[0];
    if (screenTrack) screenTrack.onended = null;
    try {
      const sender = peerConnection?.getSenders().find((item) => item.track === screenTrack);
      if (!sender && peerConnection) throw new Error("Screen sender not found");
      if (sender) await sender.replaceTrack(get().localStream?.getVideoTracks()[0] || null);
    } catch (error) {
      console.error("Could not restore camera:", error);
      if (get().call?.callId === callId) {
        get().localStream?.getVideoTracks().forEach((track) => { track.enabled = false; });
        set({ cameraEnabled: false });
        toast.error("Could not restore the camera. Turn it on to try again.");
      }
    } finally {
      stopStream(stream);
      if (get().call?.callId === callId) set({ screenSharing: false, screenStream: null });
      videoChangePending = false;
    }
  },

  cleanupCall: () => {
    clearTimeout(reconnectTimeout);
    reconnectTimeout = null;
    resumeToken = null;
    if (ringTimeout) {
      clearTimeout(ringTimeout);
      ringTimeout = null;
    }
    stopStream(get().localStream);
    stopStream(get().remoteStream);
    if (displayStream) {
      displayStream.getVideoTracks().forEach((track) => { track.onended = null; });
      stopStream(displayStream);
      displayStream = null;
    }
    if (peerConnection) {
      peerConnection.onicecandidate = null;
      peerConnection.ontrack = null;
      peerConnection.onconnectionstatechange = null;
      peerConnection.close();
      peerConnection = null;
    }
    pendingCandidates = [];
    signalQueue = Promise.resolve();
    set({
      call: null,
      localStream: null,
      remoteStream: null,
      micEnabled: true,
      cameraEnabled: true,
      screenSharing: false,
      screenStream: null,
      facingMode: "user",
      connectionState: "new",
      signalingReconnecting: false,
    });
  },
}));

/* ── peer connection factory ────────────────────────────────────────── */
function createPeerConnection(callId, peerId, set, get, iceServers) {
  if (peerConnection) {
    peerConnection.close();
    peerConnection = null;
  }
  pendingCandidates = [];
  signalQueue = Promise.resolve();

  const socket = useAuthStore.getState().socket;
  const pc = new RTCPeerConnection({ iceServers });
  const remoteStream = new MediaStream();

  pc.onicecandidate = (event) => {
    if (event.candidate && socket) {
      socket.emit("call:signal", {
        to: peerId,
        callId,
        data: { candidate: event.candidate },
      });
    }
  };

  pc.ontrack = (event) => {
    if (peerConnection !== pc) return;
    if (!remoteStream.getTracks().some((track) => track.id === event.track.id)) {
      remoteStream.addTrack(event.track);
    }
    set({ remoteStream });
  };

  pc.onconnectionstatechange = () => {
    if (peerConnection !== pc) return;
    const state = pc.connectionState;
    set({ connectionState: state });
    const { call } = get();
    if (!call) return;
    if (state === "connected") {
      socket?.emit("call:connected", { callId });
      if (ringTimeout) {
        clearTimeout(ringTimeout);
        ringTimeout = null;
      }
      set({ call: { ...call, status: "active", connectedAt: call.connectedAt || Date.now() } });
    } else if (state === "failed" && !get().signalingReconnecting) {
      toast.error("Call connection failed. Check your network or TURN relay configuration.");
      get().endCall();
    }
  };

  peerConnection = pc;
}
