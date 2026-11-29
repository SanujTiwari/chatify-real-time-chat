import { create } from "zustand";
import toast from "react-hot-toast";
import { axiosInstance } from "../lib/axios";
import { API_URL } from "../config/api";

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
let initializing = null;

const publicKeyBytes = (key) => {
  const padded = (key + "=".repeat((4 - key.length % 4) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
};

async function registerDevice() {
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  const registration = await navigator.serviceWorker.ready;
  const { data } = await axiosInstance.get("/push/config");
  registration.active?.postMessage({ type: "PUSH_CONFIG", apiUrl: API_URL, publicKey: data.publicKey });
  const key = publicKeyBytes(data.publicKey);
  let subscription = await registration.pushManager.getSubscription();
  const oldKey = subscription?.options?.applicationServerKey;
  if (subscription && oldKey && (oldKey.byteLength !== key.length ||
    !new Uint8Array(oldKey).every((value, i) => value === key[i]))) {
    await axiosInstance.delete("/push/subscriptions", { data: { endpoint: subscription.endpoint }, timeout: 5000 });
    await subscription.unsubscribe();
    subscription = null;
  }
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  }
  await axiosInstance.post("/push/subscriptions", subscription.toJSON());
  return subscription.endpoint;
}

export async function removeDeviceSubscription() {
  if (!supported()) return;
  const registration = await navigator.serviceWorker.getRegistration("/");
  const subscription = await registration?.pushManager.getSubscription();
  registration?.active?.postMessage({ type: "CLEAR_PUSH_CONFIG" });
  if (!subscription) return;
  let removed = false;
  try {
    await axiosInstance.delete("/push/subscriptions", { data: { endpoint: subscription.endpoint }, timeout: 5000 });
    removed = true;
  } finally {
    const unsubscribed = await subscription.unsubscribe();
    if (!removed && unsubscribed) removed = true;
  }
  if (!removed) throw new Error("Could not remove notification subscription.");
}

export const usePushStore = create((set) => ({
  preferences: null,
  endpoint: null,
  permission: supported() ? Notification.permission : "unsupported",
  loading: false,
  installEvent: null,
  setInstallEvent: (installEvent) => set({ installEvent }),
  install: async () => {
    const event = usePushStore.getState().installEvent;
    if (!event) return;
    try {
      await event.prompt();
      await event.userChoice;
      set({ installEvent: null });
    } catch (error) {
      console.error("Could not install Chatify:", error);
      toast.error("Could not open the installation prompt.");
    }
  },

  initialize: async () => {
    if (initializing) return initializing;
    initializing = (async () => {
      try {
        const { data } = await axiosInstance.get("/push/preferences");
        set({ preferences: data, permission: supported() ? Notification.permission : "unsupported", endpoint: null });
        if (supported() && Notification.permission === "granted") {
          if (data.enabled) {
            set({ endpoint: await registerDevice() });
          } else {
            const registration = await navigator.serviceWorker.getRegistration("/");
            const subscription = await registration?.pushManager.getSubscription();
            set({ endpoint: subscription?.endpoint || null });
          }
        }
      } catch (error) {
        console.error("Could not initialize push notifications:", error.response?.status || error.message);
        toast.error(error.response?.data?.message || "Could not set up notifications.");
      }
    })().finally(() => { initializing = null; });
    return initializing;
  },

  enable: async () => {
    if (!supported()) {
      toast.error("Push is unavailable here. On iPhone, install Chatify to your Home Screen first.");
      return false;
    }
    if (Notification.permission === "denied") {
      toast.error("Notifications are blocked. Allow them in your browser or device settings.");
      set({ permission: "denied" });
      return false;
    }
    set({ loading: true });
    try {
      const permission = await Notification.requestPermission();
      set({ permission });
      if (permission !== "granted") {
        toast.error(permission === "denied" ? "Notifications are blocked in browser settings." : "Notification permission was not granted.");
        return false;
      }
      const endpoint = await registerDevice();
      const { data } = await axiosInstance.put("/push/preferences", { enabled: true });
      set({ endpoint, preferences: data });
      return true;
    } catch (error) {
      console.error("Could not enable push notifications:", error.response?.status || error.message);
      toast.error(error.response?.data?.message || "Could not enable notifications on this device.");
      return false;
    } finally {
      set({ loading: false });
    }
  },

  updatePreferences: async (changes) => {
    set({ loading: true });
    try {
      const { data } = await axiosInstance.put("/push/preferences", changes);
      set({ preferences: data });
      return true;
    } catch (error) {
      console.error("Could not update notification preferences:", error);
      toast.error(error.response?.data?.message || "Could not save notification settings.");
      return false;
    } finally {
      set({ loading: false });
    }
  },

  reset: () => set({ preferences: null, endpoint: null }),
}));
