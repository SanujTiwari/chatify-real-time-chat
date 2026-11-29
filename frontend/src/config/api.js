// Backend base URL resolution.
//
//   1. VITE_BACKEND_URL — explicit override. Point the frontend at a backend
//      on a DIFFERENT origin. That backend must be served over HTTPS too,
//      otherwise the browser blocks the request as mixed content.
//   2. Otherwise: same origin. In development the Vite dev server proxies
//      /api and /socket.io to the backend (see vite.config.js); in production
//      the API is expected on the same origin (or behind a rewrite). This is
//      what lets the laptop and the phone share one backend over HTTPS with
//      no CORS or mixed-content problems.
const explicitBaseUrl = (import.meta.env.VITE_BACKEND_URL || "").replace(/\/+$/, "");

export const BASE_URL =
  explicitBaseUrl || (typeof window !== "undefined" ? window.location.origin : "");

export const API_URL = `${BASE_URL}/api`;
