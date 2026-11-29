import { Navigate, Route, Routes } from "react-router";
import ChatPage from "./pages/ChatPage";
import LoginPage from "./pages/LoginPage";
import SignUpPage from "./pages/SignUpPage";
import VerifyOTP from "./pages/VerifyOTP";
import ProfilePage from "./pages/ProfilePage";
import { useAuthStore } from "./store/useAuthStore";
import { useCallStore } from "./store/useCallStore";
import { useEffect } from "react";
import PageLoader from "./components/PageLoader";
import CallModal from "./components/CallModal";
import PushManager from "./components/PushManager";

import { Toaster } from "react-hot-toast";

function App() {
  const { checkAuth, isCheckingAuth, authUser, socket } = useAuthStore();
  const initCallListeners = useCallStore((s) => s.initCallListeners);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  // Bind call signaling listeners whenever a (new) socket exists.
  useEffect(() => {
    if (socket) initCallListeners();
  }, [socket, initCallListeners]);

  if (isCheckingAuth) return <><PageLoader /><PushManager /></>;

  return (
    <div className="min-h-dvh-safe bg-slate-900 relative flex items-center justify-center md:p-4 p-0 overflow-y-auto overflow-x-hidden w-full">
      {/* DECORATORS - GRID BG & GLOW SHAPES */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#4f4f4f2e_1px,transparent_1px),linear-gradient(to_bottom,#4f4f4f2e_1px,transparent_1px)] bg-[size:14px_24px]" />
      <div className="absolute top-0 -left-4 size-96 bg-pink-500 opacity-20 blur-[100px]" />
      <div className="absolute bottom-0 -right-4 size-96 bg-cyan-500 opacity-20 blur-[100px]" />

      <Routes>
        <Route path="/" element={authUser ? <ChatPage /> : <Navigate to={"/login"} />} />
        <Route path="/login" element={!authUser ? <LoginPage /> : <Navigate to={"/"} />} />
        <Route path="/signup" element={!authUser ? <SignUpPage /> : <Navigate to={"/"} />} />
        <Route path="/verify-otp" element={!authUser ? <VerifyOTP /> : <Navigate to={"/"} />} />
        <Route path="/profile" element={authUser ? <ProfilePage /> : <Navigate to={"/login"} />} />
      </Routes>

      <Toaster />
      <CallModal />
      <PushManager />
    </div>
  );
}
export default App;
