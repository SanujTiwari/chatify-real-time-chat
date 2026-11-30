# Chatify — Frontend (React + Vite)

Real-time chat with voice/video calling. WebRTC (`getUserMedia`) only works in a
**secure context** — `https://…` or `localhost`. A phone opening
`http://<LAN-IP>:5173` is not secure, so calls are blocked there. This README
covers the local HTTPS workflow that makes calls work between a laptop and a
phone on the same Wi-Fi/hotspot.

## Architecture in development

```
 phone  ─┐
         ├─►  https://<LAN-IP>:5173  (Vite dev server, HTTPS)
 laptop ─┘            │  proxies /api and /socket.io
                      ▼
              http://localhost:3001  (backend — one shared instance)
```

Both devices talk to the **same Vite server**, which proxies REST + Socket.IO
(including WebSocket upgrades) to the **same backend**. The browser therefore
only sees one origin: the Vite HTTPS origin. This avoids mixed-content
blocking, CORS surprises, and having to run the backend over HTTPS.

No proxy/target/env change is needed in production — the proxy is dev-only.

## Prerequisites

- Node.js 18+
- [mkcert](https://github.com/FiloSottile/mkcert) for a locally trusted cert
- Phone and laptop on the same Wi-Fi network / hotspot

## 1. Install mkcert (Windows)

```powershell
winget install FiloSottile.mkcert
# or: choco install mkcert
# or: scoop install mkcert
```

Install the local CA into the Windows trust store (do this once):

```powershell
mkcert -install
```

## 2. Find your LAN IP

```powershell
ipconfig | findstr /i "IPv4"
```

Example output: `IPv4 Address. . . . . . . . . . . . : 10.90.223.235`
Use that address below (the examples use `10.90.223.235` — replace it with yours).

## 3. Generate a trusted dev certificate

From the `frontend` folder (`D:\projects\chatify\frontend`):

```powershell
New-Item -ItemType Directory -Force -Path certs | Out-Null
mkcert -key-file certs/dev-key.pem -cert-file certs/dev-cert.pem localhost 127.0.0.1 ::1 10.90.223.235
```

- `mkcert` signs with the CA you installed in step 1, so the browser trusts it —
  no "self-signed, still untrusted" warnings.
- Include **every** hostname/IP you will browse from. If your LAN IP changes,
  regenerate the cert with the new IP.
- `vite.config.js` reads `certs/dev-key.pem` + `certs/dev-cert.pem`
  automatically. `certs/` is git-ignored. If the files are missing, Vite falls
  back to HTTP (calls then only work on `localhost`).

## 4. Trust the certificate on Android

The phone must trust mkcert's root CA (the same one installed on Windows).

1. Find the CA folder on Windows:

   ```powershell
   mkcert -CAROOT
   ```

   e.g. `C:\Users\<you>\AppData\Local\mkcert`. Inside is `rootCA.pem`.

2. Copy `rootCA.pem` to the phone (USB, email to yourself, Google Drive, etc.).
   If the phone insists on `.crt`, rename `rootCA.pem` → `rootCA.crt`.

3. Install it as a user CA certificate (menu names vary by OEM):

   - **Pixel / stock Android:** Settings → Security → More security settings →
     Encryption & credentials → Install a certificate → **CA certificate** →
     Install anyway → choose `rootCA`.
   - **Samsung:** Settings → Biometrics and security → Other security settings →
     Install from device storage → **CA certificate** → Install anyway.

4. Verify: open `https://10.90.223.235:5173` in Chrome on the phone. The padlock
   should show a valid certificate (no warning).

> Note: Android 7+ does not trust user CAs for *all apps*, but Chrome (and other
> browsers) do trust them for web browsing, which is all Chatify needs.

## 5. Allow the dev server through the Windows firewall

The first time Vite/Node binds to the LAN, Windows may prompt.
Allow **Node.js** on **Private networks** (or add an inbound rule for TCP 5173).

## 6. Run it

Terminal 1 — backend (from `backend`):

```powershell
npm install
npm run dev          # http://localhost:3001
```

Terminal 2 — frontend (from `frontend`):

```powershell
npm install
npm run dev          # prints https://localhost:5173/ and https://10.90.223.235:5173/
```

## 7. Test a call between laptop and phone

1. Log in as **account A** on the laptop (`https://localhost:5173`) and as
   **account B** on the phone (`https://10.90.223.235:5173`).
   - Both are served by the same Vite/backend, so presence and contacts work
     across devices.
2. On the laptop, open B's chat and click the **phone** or **video** icon.
3. On the phone, the incoming-call screen appears → **Accept** → allow the
   microphone/camera permission prompt.
4. Talk; toggle mic/camera from the call overlay.

Diagnostics: on the desktop, open `chrome://webrtc-internals` and look for an
active `RTCPeerConnection` with iceConnectionState `connected`/`completed`.

### If the phone still says the connection is not secure

- The cert is missing the exact IP/hostname you browsed to → regenerate with it
  included, then fully close and reopen the browser tab.
- The CA was not installed on the phone → repeat step 4.
- You are browsing `http://…` instead of `https://…`.

## Environment variables

Copy `.env.example` → `.env` and adjust (never commit `.env`).

| Variable               | Where    | Purpose                                                              |
| ---------------------- | -------- | -------------------------------------------------------------------- |
| `VITE_GOOGLE_CLIENT_ID`| frontend | Google OAuth client id (same as backend).                            |
| `VITE_BACKEND_URL`     | frontend | Optional. Set only to use a backend on a **different** origin (that backend must be HTTPS). Leave empty for same-origin (recommended). |
| `VITE_DEV_BACKEND_URL` | frontend | Dev-only proxy target used by `vite.config.js`. Default `http://localhost:3001`. |
| `VITE_TURN_URL` / `VITE_TURN_USERNAME` / `VITE_TURN_CREDENTIAL` | frontend | Optional TURN relay for strict/carrier NATs. |
| `METERED_APP_NAME` / `METERED_TURN_API_KEY` | backend | Optional Metered Open Relay application name and TURN REST API key. |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | backend | Web Push application keys and contact URI. |

Backend (`backend/.env`): `CLIENT_URL` plus optional `ALLOWED_ORIGINS`
(comma-separated). In development the backend already allows `localhost` and
private LAN origins over both http and https, so the HTTPS phone origin needs no
extra config. Production does **not** auto-allow LAN, so list your real origin
there.

For separate Vercel and Render deployments, set `CLIENT_URL` on Render to the
exact Vercel origin (for example `https://chatify-real-time-chat.vercel.app`).
Set `ALLOWED_ORIGINS` only for additional trusted origins, then redeploy the
backend. REST and Socket.IO both use this allowlist. If `/api/friends/search`
returns 404, verify that Render deployed the same Git commit as the frontend
and that `VITE_BACKEND_URL` points to that backend. An unauthenticated request
to the current route should be rejected, not return 404.

If Render logs `querySrv ENOTFOUND`, its MongoDB SRV hostname could not be
resolved. Check that the Render `MONGO_URI` uses the current connection string
from the intended Atlas cluster and that the cluster and DNS are available.
This error alone does not establish an Atlas IP allowlist problem. Never enable
an in-memory fallback as a production fix; it does not persist data.

### Google OAuth

In [Google Cloud Console](https://console.cloud.google.com/auth/clients), select
the web application OAuth client matching `VITE_GOOGLE_CLIENT_ID`. Add the
exact browser origin, including scheme and port, under **Authorized JavaScript
origins**. For this HTTPS setup, add `https://localhost:5173`; `http` and
`https` are different origins. If you also use HTTP locally, add
`http://localhost` and `http://localhost:5173`. Save and allow time for the
change to propagate. The backend `GOOGLE_CLIENT_ID` must match.
If the browser shows `origin_mismatch`, add the exact origin in its address
bar to the OAuth client actually used by the frontend. CORS settings do not
register an origin with Google. Restart Vite and the backend after changing
their `.env` files.

For phone testing, use a Google-supported HTTPS hostname rather than assuming a
private LAN IP can be registered as an OAuth origin.

### OTP email

The backend sends OTPs using Gmail SMTP, not Resend. Enable 2-Step Verification
on the sending Google account and create an [app password](https://myaccount.google.com/apppasswords).
Set `GMAIL_USER` to that account and `GMAIL_APP_PASSWORD` to its app password in
`backend/.env`, then restart the backend. A `535` / `EAUTH` error means Gmail
rejected the credentials; generate a new app password if necessary. Never
commit or share it.
If an OTP cannot be sent, check the backend terminal for the SMTP error.
Signup keeps the unverified account so the verification page can retry
delivery; signing up again with that email also opens the retry page.

### Friends, chats, and calls

- Set a unique username in Profile. In Contacts, search an exact username or
  email and send a friend request. The recipient can accept or decline it
  using the notification bell; its unread badge clears when opened.
- Only accepted friends can message or call. Existing conversations remain
  stored, but are hidden until the two people become friends.
- Chat themes and uploaded wallpapers are shared with both participants.
  Wallpapers use the backend's Cloudinary configuration.
- Use a message's three-dot menu on desktop or long-press it on a phone.
  Delete for me hides that message only for your account. The sender can
  permanently delete their own message for everyone.
- Incoming calls ring while the app is open. Browser autoplay rules can block
  the ringtone. Screen sharing requires a supported browser and a video call;
  audio-output selection depends on browser/device support and permissions.
  Use the call's three-dot menu to open chat, switch cameras, or share your
  screen. Your own preview is always mirrored; this does not flip video sent to
  the other person. Tap anywhere to close the menu, and tap the video to hide or
  show the call controls. Bluetooth
  earbuds can be selected where the browser supports audio-output selection;
  otherwise select them in the device's sound settings.
- Established calls can reconnect after a brief signaling interruption. The
  call ends if a participant cannot reconnect within 20 seconds. A functioning
  network path and, on restrictive networks, a TURN relay are still required.

## STUN / TURN

Calls use public STUN by default. STUN alone cannot connect all devices,
especially on mobile data or restrictive networks. For a Metered relay:

1. Create a [Metered Open Relay](https://www.metered.ca/tools/openrelay/)
   account and obtain its TURN REST API key and application hostname. Check the
   provider's current quota and pricing before using it.
2. In Render's backend environment, set `METERED_APP_NAME` to the application
   name only (the part before `.metered.live`), and `METERED_TURN_API_KEY` to
   the TURN REST API key. Do not include a URL, protocol, or path in the name.
   Never commit or share the API key or put it in a `VITE_*` variable.
3. Deploy both backend and frontend. Each authenticated caller and recipient
   obtains the provider's ICE server list from `/api/calls/ice-servers` when
   starting or accepting a call. The API key remains on the backend; the TURN
   credentials returned by the provider are necessarily visible to the client.
   Manage their lifetime, usage limits and rotation in the provider account.
4. Test a call between two different networks. TURN/TLS or TCP may be needed
   where UDP is blocked; Metered's returned list supplies its available URLs.

An alternative static relay can still be set with `VITE_TURN_URL`,
`VITE_TURN_USERNAME`, and `VITE_TURN_CREDENTIAL` in the frontend deployment.
Vite embeds these values in the public bundle: use restricted credentials and
never put a private server secret there. Without a working relay, a call can
remain connecting or fail despite successful signaling. Both users must allow
microphone/camera access, and if playback is blocked, tap **Enable audio**.

## Web Push and installation

For local development, set these same three VAPID values in the ignored
`backend/.env` file and restart the backend. Use a valid `mailto:` contact or
an HTTPS URL you control for `VAPID_SUBJECT`. Keep the key pair stable; do not
commit it or share the private key.

1. Generate a VAPID key pair once on a trusted machine: `cd backend` then
   `npx web-push generate-vapid-keys`. Never share or commit the private key,
   or put it in a `VITE_*` variable. Keep the same keys across deployments.
2. Set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` in Render's
   backend environment. The subject is a contact URI, for example
   `mailto:admin@example.com`. Keep all existing MongoDB, CORS, JWT and TURN
   settings, and deploy the backend.
3. On Vercel, keep `VITE_BACKEND_URL` pointing to the HTTPS Render backend
   when hosting frontend and backend separately. No VAPID environment variable
   is needed on Vercel: authenticated clients fetch the public key from the
   backend. Deploy the frontend. Check that `/sw.js`,
   `/manifest.webmanifest`, and `/icons/icon-192.png` are served from the
   frontend origin over HTTPS, rather than returning the SPA HTML.
4. Sign in, choose **Enable notifications**, and accept the browser prompt.
   Manage account-wide switches, previews, and sound in Profile. Logging out
   removes the current browser's subscription; other registered devices remain.
   If VAPID keys change, users need to reopen Chatify to re-register.
5. On two separate devices signed in as friends, enable notifications on the
   recipient. Send a message while the recipient is on another website, with
   the Chatify tab closed, and while the browser is minimized; click it to open
   the conversation. Try voice and video calls while the recipient is away;
   click the notification and accept the existing incoming-call screen. Test
   privacy, category switches and registration on a second recipient device.

On iOS/iPadOS 16.4 or later, Web Push requires adding Chatify to the Home
Screen and opening that installed app. On Android and supported desktop
browsers, installation is optional. Use **Install Chatify** where offered, or
Safari's Share → Add to Home Screen on iOS. Browser and OS power, permissions,
network, notification-action and sound policies affect delivery; a browser or
device that is fully stopped may not deliver notifications until it resumes.
The browser must support background Web Push. Incoming call invitations expire
after 45 seconds; a notification can remain visible after the call ends.
Opening or answering a notification does not create a background WebRTC call:
the app must reconnect, the call must still be ringing, and media permissions
or another tap may be needed. WebRTC still needs a working TURN setup on
restrictive networks.

The app currently has no user-blocking or per-conversation muting feature;
notifications are limited to accepted friends and honor account-level switches.
Subscription renewal is attempted when the browser emits
`pushsubscriptionchange`, and otherwise when Chatify is next opened. Expired
or invalid subscriptions are removed when the push service reports them.

## Notes

- WebRTC works on the laptop over `http://localhost` too (localhost is treated
  as a secure context). HTTPS + phone is only needed for cross-device calls.
- Vite's HTTPS, `host`, and proxy settings apply to the **dev server** only.
