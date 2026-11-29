import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.jsx";
import { BrowserRouter } from "react-router";
import { GoogleOAuthProvider } from "@react-oauth/google";

// NOTE: StrictMode is intentionally omitted. In development it double-invokes
// effects, which makes Google Identity Services log
// "google.accounts.id.initialize() is called multiple times" because the
// GoogleLogin effect runs twice. This has no effect on production behaviour.
createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <GoogleOAuthProvider clientId={import.meta.env.VITE_GOOGLE_CLIENT_ID}>
      <App />
    </GoogleOAuthProvider>
  </BrowserRouter>
);
