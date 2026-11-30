import { useCallback, useEffect, useRef, useState } from "react";
import { BellIcon } from "lucide-react";
import toast from "react-hot-toast";
import { axiosInstance } from "../lib/axios";
import { useAuthStore } from "../store/useAuthStore";
import { useChatStore } from "../store/useChatStore";
import { usePushStore } from "../store/usePushStore";

function FriendNotifications() {
  const [open, setOpen] = useState(false);
  const [requests, setRequests] = useState([]);
  const loadVersion = useRef(0);
  const socket = useAuthStore((state) => state.socket);
  const { preferences, endpoint, loading, enable } = usePushStore();
  const getAllContacts = useChatStore((state) => state.getAllContacts);
  const getMyChatPartners = useChatStore((state) => state.getMyChatPartners);
  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    try {
      const res = await axiosInstance.get("/friends/requests");
      if (version === loadVersion.current) setRequests(res.data);
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not load friend requests");
    }
  }, []);

  useEffect(() => {
    load();
    if (!socket) return;
    const changed = () => {
      load();
      getAllContacts();
      getMyChatPartners();
    };
    socket.on("friend:changed", changed);
    socket.on("connect", changed);
    return () => {
      socket.off("friend:changed", changed);
      socket.off("connect", changed);
    };
  }, [socket, load, getAllContacts, getMyChatPartners]);

  useEffect(() => {
    const ids = requests.filter((request) => request.unread).map((request) => request._id);
    if (!open || ids.length === 0) return;
    axiosInstance.post("/friends/requests/seen", { ids })
      .then(() => setRequests((current) => current.map((request) =>
        ids.includes(request._id) ? { ...request, unread: false } : request
      )))
      .catch((error) => toast.error(error.response?.data?.message || "Could not mark notifications as seen"));
  }, [open, requests]);

  const respond = async (id, action) => {
    try {
      await axiosInstance.post(`/friends/requests/${id}/${action}`);
      await load();
      getAllContacts();
      getMyChatPartners();
      toast.success(action === "accept" ? "Friend request accepted" : "Friend request declined");
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not update friend request");
    }
  };
  const unread = requests.filter((request) => request.unread).length;

  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} title="Friend request notifications" aria-expanded={open}
        aria-label={`Friend requests, ${unread} unread`} className="relative rounded-full p-2 text-slate-400 hover:bg-slate-700/50 hover:text-slate-200">
        <BellIcon className="size-5" />
        {unread > 0 && <span className="absolute -top-1 -right-1 bg-red-600 text-white font-bold rounded-full min-w-4 px-1 text-[10px]">{unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 w-72 max-w-[calc(100vw-2rem)] max-h-80 overflow-y-auto rounded-xl border border-slate-700 bg-slate-800 p-3 shadow-xl">
          <h3 className="text-sm font-semibold text-slate-100 mb-3">Friend requests</h3>
          {requests.length === 0 && <p className="text-sm text-slate-400">No pending requests</p>}
          {requests.map((request) => (
            <div key={request._id} className="border-t border-slate-700 py-3">
              <div className="flex items-center gap-3">
                <img src={request.requester?.profilePic || "/avatar.png"}
                  alt={`${request.requester?.fullName || "User"}'s profile`}
                  className="size-10 rounded-full object-cover" />
                <div>
                  <p className="text-sm text-slate-100">{request.requester?.fullName || "Unknown user"}</p>
                  {request.requester?.username && <p className="text-xs text-slate-400">@{request.requester.username}</p>}
                </div>
              </div>
              <div className="flex gap-2 mt-2">
                <button onClick={() => respond(request._id, "accept")} className="rounded bg-cyan-600 px-3 py-1 text-xs text-white">Accept</button>
                <button onClick={() => respond(request._id, "decline")} className="rounded bg-slate-600 px-3 py-1 text-xs text-white">Decline</button>
              </div>
            </div>
          ))}
          {preferences && (!preferences.enabled || !endpoint) && (
            <button disabled={loading} onClick={enable} className="mt-3 w-full rounded-lg bg-cyan-600 px-3 py-2 text-sm font-medium text-white hover:bg-cyan-500 disabled:opacity-50">
              Enable push notifications
            </button>
          )}
        </div>
      )}
    </div>
  );
}
export default FriendNotifications;
