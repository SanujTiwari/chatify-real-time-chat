import { ENV } from "./env.js";

// Single source of truth for browser origins allowed to make credentialed
// requests (REST via the `cors` package, and Socket.IO).
//
// Allowed:
//   - no Origin header (server-to-server, curl, native clients)
//   - CLIENT_URL (the production frontend)
//   - every origin listed in ALLOWED_ORIGINS (comma-separated env var)
//   - in non-production only: localhost / 127.0.0.1 / [::1] (any port) and
//     private LAN addresses (10.x, 192.168.x, 172.16-31.x) so a phone on the
//     same network can test the dev server.
//
// The previous blanket `*.vercel.app` / `*localhost*` wildcards are gone —
// they allowed any third-party site to send credentialed requests.

const stripTrailingSlash = (url) => (url?.endsWith("/") ? url.slice(0, -1) : url);

export const CLIENT_ORIGIN = stripTrailingSlash(ENV.CLIENT_URL);

export const ALLOWED_ORIGINS = (ENV.ALLOWED_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean)
  .map(stripTrailingSlash);

const parseUrl = (origin) => {
  try {
    return new URL(origin);
  } catch {
    return null;
  }
};

const isLoopback = (hostname) =>
  hostname === "localhost" ||
  hostname === "127.0.0.1" ||
  hostname === "::1" ||
  hostname === "[::1]";

const isPrivateLan = (hostname) => {
  const match = hostname.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return false;
  const a = Number(match[1]);
  const b = Number(match[2]);
  if (a > 255 || b > 255) return false;
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
};

export function isOriginAllowed(origin) {
  if (!origin) return true;

  const normalized = stripTrailingSlash(origin);
  if (!normalized) return true;

  if (CLIENT_ORIGIN && normalized === CLIENT_ORIGIN) return true;
  if (ALLOWED_ORIGINS.includes(normalized)) return true;

  if (ENV.NODE_ENV !== "production") {
    const url = parseUrl(normalized);
    if (url && (isLoopback(url.hostname) || isPrivateLan(url.hostname))) return true;
  }

  return false;
}

// Shared callback shape for both `cors` and Socket.IO.
export function corsOriginCallback(origin, callback) {
  if (isOriginAllowed(origin)) {
    callback(null, true);
    return;
  }
  console.error("CORS blocked for origin:", origin);
  callback(new Error("Not allowed by CORS"));
}
