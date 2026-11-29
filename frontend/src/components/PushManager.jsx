import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { BellIcon } from "lucide-react";
import toast from "react-hot-toast";
import { useAuthStore } from "../store/useAuthStore";
import { useChatStore } from "../store/useChatStore";
import { useCallStore } from "../store/useCallStore";
import { usePushStore } from "../store/usePushStore";

export default function PushManager() {
  const { authUser, socket } = useAuthStore();
  const { preferences, permission, endpoint, loading, initialize, enable, setInstallEvent } = usePushStore();
  const selectedUser = useChatStore((state) => state.selectedUser);
  const location = useLocation();
  const navigate = useNavigate();
  const [dismissed, setDismissed] = useState(false);
  const processing = useRef("");

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((error) => {
        console.error("Could not register the Chatify service worker:", error);
      });
    }
  }, []);

  useEffect(() => {
    const handler = (event) => {
      event.preventDefault();
      setInstallEvent(event);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, [setInstallEvent]);

  useEffect(() => {
    if (authUser?._id) initialize();
  }, [authUser?._id, initialize]);

  useEffect(() => { setDismissed(false); }, [authUser?._id]);

  useEffect(() => {
    if (!socket || !endpoint) return;
    const update = () => socket.emit("push:visibility", {
      endpoint,
      visible: document.visibilityState === "visible" && document.hasFocus(),
      peerId: location.pathname === "/" ? selectedUser?._id || null : null,
    });
    update();
    socket.on("connect", update);
    document.addEventListener("visibilitychange", update);
    window.addEventListener("focus", update);
    window.addEventListener("blur", update);
    return () => {
      socket.emit("push:visibility", { endpoint, visible: false, peerId: null });
      socket.off("connect", update);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("focus", update);
      window.removeEventListener("blur", update);
    };
  }, [socket, endpoint, selectedUser?._id, location.pathname]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const handler = (event) => {
      if (event.data?.type === "PUSH_OPEN" && typeof event.data.target === "string" && event.data.target.startsWith("/?")) {
        navigate(event.data.target);
      }
    };
    navigator.serviceWorker.addEventListener("message", handler);
    return () => navigator.serviceWorker.removeEventListener("message", handler);
  }, [navigate]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const type = params.get("push");
    if (!type) {
      processing.current = "";
      if (authUser && location.pathname === "/") {
        const pending = sessionStorage.getItem("chatify-push-target");
        if (pending) {
          sessionStorage.removeItem("chatify-push-target");
          navigate(pending, { replace: true });
        }
      }
      return;
    }
    if (!authUser) {
      if (location.pathname === "/" &&
        ((type === "message" && /^[a-f0-9]{24}$/i.test(params.get("peer") || "")) ||
         (type === "call" && /^[a-f0-9-]{24,36}$/i.test(params.get("call") || "")))) {
        sessionStorage.setItem("chatify-push-target", `/?${params}`);
      }
      return;
    }
    if (processing.current === location.search) return;
    if (type === "message") {
      const peer = params.get("peer");
      if (!/^[a-f0-9]{24}$/i.test(peer || "")) return;
      processing.current = location.search;
      (async () => {
        await useChatStore.getState().getAllContacts();
        const contact = useChatStore.getState().allContacts.find((item) => item._id === peer);
        if (contact) useChatStore.getState().setSelectedUser(contact);
        else toast.error("This conversation is no longer available.");
        navigate("/", { replace: true });
      })();
    } else if (type === "call" && socket) {
      const callId = params.get("call");
      if (!/^[a-f0-9-]{24,36}$/i.test(callId || "")) return;
      const action = params.get("action");
      const openCall = () => {
        if (processing.current === location.search) return;
        processing.current = location.search;
        socket.timeout(10000).emit("call:pending", { callId }, (error, incoming) => {
          if (error || !incoming) {
            toast.error("This call has ended or is no longer available.");
          } else if (!useCallStore.getState().receiveIncoming(incoming)) {
            toast.error("You are already in another call.");
          } else if (action === "decline") {
            useCallStore.getState().rejectCall();
          } else if (action === "answer") {
            useCallStore.getState().acceptCall({ fromNotification: true });
          }
          navigate("/", { replace: true });
        });
      };
      if (socket.connected) openCall();
      else socket.once("connect", openCall);
      return () => socket.off("connect", openCall);
    }
  }, [authUser, socket, location.pathname, location.search, navigate]);

  const promptKey = authUser?._id ? `chatify-push-prompt-${authUser._id}` : "";
  const showPrompt = authUser && preferences?.enabled && permission === "default" && !dismissed &&
    !localStorage.getItem(promptKey);

  const dismiss = () => {
    localStorage.setItem(promptKey, "1");
    setDismissed(true);
  };

  if (!showPrompt) return null;
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/75 p-4" role="dialog" aria-modal="true" aria-labelledby="push-title">
      <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-800 p-6 shadow-xl">
        <div className="mb-4 inline-flex rounded-xl bg-cyan-500/10 p-3 text-cyan-400"><BellIcon className="size-6" /></div>
        <h2 id="push-title" className="text-lg font-semibold text-slate-100">Stay in the conversation</h2>
        <p className="mt-2 text-sm text-slate-300">Get messages and incoming call alerts even when Chatify is not open. You can change this anytime in Profile.</p>
        <div className="mt-6 flex gap-3">
          <button onClick={dismiss} className="flex-1 rounded-lg bg-slate-700 px-3 py-2 text-sm text-slate-200">Not now</button>
          <button disabled={loading} onClick={async () => { if (await enable()) dismiss(); }} className="flex-1 rounded-lg bg-cyan-500 px-3 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50">Enable notifications</button>
        </div>
      </div>
    </div>
  );
}
