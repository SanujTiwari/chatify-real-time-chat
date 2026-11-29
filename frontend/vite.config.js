import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectDir = path.dirname(fileURLToPath(import.meta.url));

// Locally-trusted dev certificate (generated with mkcert — see README).
// WebRTC (getUserMedia) only works in a "secure context": HTTPS, or
// localhost. A phone opening http://<LAN-IP>:5173 is NOT secure, so calls
// are blocked there. Serving the dev server over HTTPS fixes that.
const CERT_DIR = path.join(projectDir, "certs");
const KEY_FILE = path.join(CERT_DIR, "dev-key.pem");
const CERT_FILE = path.join(CERT_DIR, "dev-cert.pem");
const hasCerts = fs.existsSync(KEY_FILE) && fs.existsSync(CERT_FILE);

if (!hasCerts) {
  console.warn(
    "\n[vite] No dev certificate found (frontend/certs/dev-key.pem + dev-cert.pem).\n" +
      "       Serving over HTTP. WebRTC calls will only work on localhost.\n" +
      "       For phone testing, generate a trusted cert — see README \"HTTPS for phone calls\".\n"
  );
}

export default defineConfig(({ mode }) => {
  // loadEnv with "" reads every var from .env files (not just VITE_*), which
  // keeps the proxy target configurable without exposing it to the browser.
  const env = loadEnv(mode, projectDir, "");
  const backendTarget = env.VITE_DEV_BACKEND_URL || "http://localhost:3001";

  return {
    plugins: [react()],
    server: {
      // Expose on the LAN so phones on the same Wi-Fi/hotspot can reach it.
      host: true,
      // HTTPS only when a trusted cert exists; otherwise stay on HTTP.
      ...(hasCerts
        ? {
            https: {
              key: fs.readFileSync(KEY_FILE),
              cert: fs.readFileSync(CERT_FILE),
            },
          }
        : {}),
      // Same-origin proxy: the browser only ever talks to this dev server,
      // which forwards REST + Socket.IO (including WebSocket upgrades) to the
      // backend. This avoids mixed-content blocking and keeps one shared
      // backend for every device (laptop and phone).
      proxy: {
        "/api": { target: backendTarget, changeOrigin: true },
        "/socket.io": { target: backendTarget, changeOrigin: true, ws: true },
      },
    },
  };
});
