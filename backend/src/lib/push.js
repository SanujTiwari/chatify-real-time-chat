import webPush from "web-push";
import { ENV } from "./env.js";
import PushSubscription from "../models/PushSubscription.js";
import NotificationPreference from "../models/NotificationPreference.js";

export const defaultPreferences = {
  enabled: true, messages: true, voiceCalls: true, videoCalls: true, sound: true, privacy: false,
};

export function pushConfigured() {
  return Boolean(ENV.VAPID_PUBLIC_KEY && ENV.VAPID_PRIVATE_KEY && ENV.VAPID_SUBJECT);
}

export function validPushEndpoint(endpoint) {
  if (typeof endpoint !== "string" || endpoint.length > 2048) return false;
  try {
    const url = new URL(endpoint);
    const host = url.hostname.toLowerCase();
    const allowed = ["fcm.googleapis.com", "updates.push.services.mozilla.com", "push.apple.com", "notify.windows.com"]
      .some((domain) => host === domain || host.endsWith(`.${domain}`));
    return url.protocol === "https:" && !url.username && !url.password && !url.port && allowed;
  } catch {
    return false;
  }
}

export async function notificationPreferences(user) {
  const saved = await NotificationPreference.findOne({ user }).lean();
  return Object.fromEntries(Object.keys(defaultPreferences).map((key) => [key, saved?.[key] ?? defaultPreferences[key]]));
}

export async function hasPushRecipient(user, type) {
  if (!pushConfigured()) return false;
  const preferences = await notificationPreferences(user);
  return preferences.enabled && preferences[type] && Boolean(await PushSubscription.exists({ user }));
}

export async function sendPush({ user, type, payload, excludeEndpoints = new Set() }) {
  if (!pushConfigured()) return;
  const preferences = await notificationPreferences(user);
  if (!preferences.enabled || !preferences[type]) return;
  const subscriptions = await PushSubscription.find({ user }).lean();
  const content = {
    ...payload,
    title: preferences.privacy ? "Chatify" : payload.title,
    body: preferences.privacy ? (type === "messages" ? "New message" : "Incoming call") : payload.body,
    icon: preferences.privacy ? "" : payload.icon,
    silent: !preferences.sound,
  };
  await Promise.all(subscriptions.filter((subscription) => !excludeEndpoints.has(subscription.endpoint)).map(async (subscription) => {
    try {
      await webPush.sendNotification(
        { endpoint: subscription.endpoint, keys: subscription.keys },
        JSON.stringify(content),
        {
          TTL: type === "messages" ? 86400 : 40,
          urgency: "high",
          ...(type === "messages" && /^[a-f0-9]{24}$/i.test(payload.peerId || "")
            ? { topic: `m${payload.peerId}` } : {}),
          vapidDetails: { subject: ENV.VAPID_SUBJECT, publicKey: ENV.VAPID_PUBLIC_KEY, privateKey: ENV.VAPID_PRIVATE_KEY },
        }
      );
    } catch (error) {
      if (error.statusCode === 404 || error.statusCode === 410) {
        await PushSubscription.deleteOne({ _id: subscription._id, user });
      } else {
        console.error("Web push delivery failed:", error.statusCode || error.code || error.name);
      }
    }
  }));
}
