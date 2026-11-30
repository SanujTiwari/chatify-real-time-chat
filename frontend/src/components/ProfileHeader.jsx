import { LogOutIcon } from "lucide-react";
import { useAuthStore } from "../store/useAuthStore";
import FriendNotifications from "./FriendNotifications";

function ProfileHeader() {
  const { logout } = useAuthStore();

  return (
    <div className="p-6 border-b border-slate-700/50">
      <div className="flex items-center justify-between">
        <span className="text-xl font-bold tracking-wide text-slate-100">Chatify</span>

        {/* BUTTONS */}
        <div className="flex gap-4 items-center">
          {/* LOGOUT BTN */}
          <button
            className="text-slate-400 hover:text-slate-200 transition-colors"
            onClick={logout}
            aria-label="Log out"
            title="Log out"
          >
            <LogOutIcon className="size-5" />
          </button>

          <FriendNotifications />
        </div>
      </div>
    </div>
  );
}
export default ProfileHeader;
