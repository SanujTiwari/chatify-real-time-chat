import { create } from "zustand";
import { axiosInstance } from "../lib/axios";
import toast from "react-hot-toast";
import { io } from "socket.io-client";
import { BASE_URL } from "../config/api";
import { removeDeviceSubscription, usePushStore } from "./usePushStore";

export const useAuthStore = create((set, get) => ({
  authUser: null,
  isCheckingAuth: true,
  isSigningUp: false,
  isLoggingIn: false,
  isVerifyingOTP: false,
  isResendingOTP: false,
  socket: null,
  onlineUsers: [],

  checkAuth: async () => {
    // Force timeout after 60 seconds (for Render cold starts)
    const timeout = setTimeout(() => {
      console.warn("Auth check timed out. Proceeding as unauthenticated.");
      set({ isCheckingAuth: false, authUser: null });
    }, 60000);

    try {
      const res = await axiosInstance.get("/auth/check");
      set({ authUser: res.data });
      get().connectSocket();
    } catch (error) {
      // A 401 simply means the visitor is not logged in, which is a normal
      // state - not an error worth logging.
      if (error.response?.status !== 401) {
        console.error("Error in authCheck:", error);
      }
      set({ authUser: null });
    } finally {
      clearTimeout(timeout);
      set({ isCheckingAuth: false });
    }
  },

  signup: async (data, navigate) => {
    set({ isSigningUp: true });
    try {
      await axiosInstance.post("/auth/signup", data);
      toast.success("OTP sent to your email!");
      navigate("/verify-otp", { state: { email: data.email } });
    } catch (error) {
      const errorMsg = error.response?.data?.message || error.message || "Signup failed";
      toast.error(errorMsg);
      const { code, email } = error.response?.data || {};
      if ((code === "OTP_DELIVERY_FAILED" || code === "EMAIL_NOT_VERIFIED") && email) {
        navigate("/verify-otp", { state: { email, deliveryFailed: true } });
      }
      console.error("Signup failed details:", error);
    } finally {
      set({ isSigningUp: false });
    }
  },

  login: async (data) => {
    set({ isLoggingIn: true });
    try {
      const res = await axiosInstance.post("/auth/login", data);
      set({ authUser: res.data });
      toast.success("Logged in successfully");
      get().connectSocket();
    } catch (error) {
      const errorMsg = error.response?.data?.message || error.message || "Login failed";
      toast.error(errorMsg);
    } finally {
      set({ isLoggingIn: false });
    }
  },

  googleLogin: async (credential) => {
    set({ isLoggingIn: true });
    try {
      const res = await axiosInstance.post("/auth/google-login", { credential });
      set({ authUser: res.data });
      toast.success("Logged in successfully with Google");
      get().connectSocket();
    } catch (error) {
      toast.error(error.response?.data?.message || "Google login failed");
    } finally {
      set({ isLoggingIn: false });
    }
  },

  logout: async () => {
    try {
      try {
        await removeDeviceSubscription();
      } catch (error) {
        console.error("Could not remove notification subscription during logout:", error);
        toast.error("Could not fully remove this device's notification subscription.");
      }
      await axiosInstance.post("/auth/logout");
      usePushStore.getState().reset();
      set({ authUser: null });
      toast.success("Logged out successfully");
      get().disconnectSocket();
    } catch (error) {
      toast.error("Error logging out");
      console.log("Logout error:", error);
    }
  },

  updateProfile: async (data) => {
    try {
      const res = await axiosInstance.put("/auth/update-profile", data);
      set({ authUser: res.data });
      toast.success("Profile updated successfully");
      return true;
    } catch (error) {
      console.log("Error in update profile:", error);
      toast.error(error.response?.data?.message || "Could not update profile");
      return false;
    }
  },

  verifyOTP: async (data) => {
    set({ isVerifyingOTP: true });
    try {
      const res = await axiosInstance.post("/auth/verify-otp", data);
      set({ authUser: res.data });
      toast.success("Email verified successfully!");
      get().connectSocket();
      return true;
    } catch (error) {
      toast.error(error.response?.data?.message || "Verification failed");
      return false;
    } finally {
      set({ isVerifyingOTP: false });
    }
  },

  resendOTP: async (email) => {
    set({ isResendingOTP: true });
    try {
      await axiosInstance.post("/auth/resend-otp", { email });
      toast.success("OTP resent successfully!");
      return true;
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to resend OTP");
      return false;
    } finally {
      set({ isResendingOTP: false });
    }
  },

  requestLoginOTP: async (email, navigate) => {
    set({ isResendingOTP: true });
    try {
      await axiosInstance.post("/auth/request-login-otp", { email });
      toast.success("Login OTP sent to your email!");
      if (navigate) navigate("/verify-otp", { state: { email, mode: "login" } });
      return true;
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to send login OTP");
      return false;
    } finally {
      set({ isResendingOTP: false });
    }
  },

  connectSocket: () => {
    const { authUser, socket: existing } = get();
    if (!authUser) return;

    // Reuse the existing socket instance. Socket.IO reconnects on its own;
    // if it was explicitly disconnected (e.g. after a network drop) nudge it.
    if (existing) {
      if (!existing.connected) existing.connect();
      return;
    }

    const socket = io(BASE_URL, {
      withCredentials: true, // this ensures cookies are sent with the connection
      // Explicit reconnection policy: keep trying with backoff forever, so a
      // phone waking from background or switching Wi-Fi -> data recovers.
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
      timeout: 20000,
    });

    socket.on("connect", () => {
      console.info("Socket connected:", socket.id);
    });

    socket.on("connect_error", (err) => {
      // Usually an expired/missing cookie or CORS problem — logged (not
      // toasted) because Socket.IO retries automatically and toasting on
      // every attempt would spam the user.
      console.warn("Socket connection error:", err?.message || err);
    });

    socket.on("disconnect", (reason) => {
      console.info("Socket disconnected:", reason);
    });

    // listen for online users event
    socket.on("getOnlineUsers", (userIds) => {
      set({ onlineUsers: userIds });
    });

    set({ socket });
  },

  disconnectSocket: () => {
    const socket = get().socket;
    if (!socket) return;
    // Drop every listener (chat + presence) so a later login starts clean,
    // then actually close the connection.
    socket.removeAllListeners();
    socket.disconnect();
    set({ socket: null, onlineUsers: [] });
  },
}));
