import { useEffect, useState } from "react";
import { useChatStore } from "../store/useChatStore";
import UsersLoadingSkeleton from "./UsersLoadingSkeleton";
import { useAuthStore } from "../store/useAuthStore";
import { axiosInstance } from "../lib/axios";
import toast from "react-hot-toast";
import { UserPlusIcon, MessageCircleIcon } from "lucide-react";

function ContactList({ searchQuery = "" }) {
  const { getAllContacts, allContacts, setSelectedUser, isUsersLoading } = useChatStore();
  const { onlineUsers } = useAuthStore();
  const [result, setResult] = useState(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");

  useEffect(() => {
    getAllContacts();
  }, [getAllContacts]);

  useEffect(() => {
    const query = searchQuery.trim();
    setResult(null);
    setSearchError("");
    if (!query) { setSearching(false); return; }
    const controller = new AbortController();
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await axiosInstance.get("/friends/search", { params: { q: query }, signal: controller.signal });
        setResult(res.data);
      } catch (error) {
        if (error.code !== "ERR_CANCELED") {
          console.error("Friend search failed:", error);
          setSearchError(error.response?.status === 404
            ? "Search service is unavailable. Check the backend deployment."
            : error.response?.data?.message || "Search failed. Please try again.");
        }
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [searchQuery]);

  const sendRequest = async () => {
    try {
      await axiosInstance.post(`/friends/request/${result.user._id}`);
      setResult({ ...result, status: "sent" });
      toast.success("Friend request sent");
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not send request");
    }
  };

  if (isUsersLoading) return <UsersLoadingSkeleton />;

  if (searchQuery.trim()) {
    if (searching) {
      return (
        <div className="text-center py-8 text-slate-400 text-sm">
          <div className="inline-block size-6 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin mb-2" />
          <p>Searching...</p>
        </div>
      );
    }
    if (searchError) {
      return <p role="alert" className="text-center text-red-400 text-sm py-4">{searchError}</p>;
    }
    if (!result) {
      return (
        <div className="text-center py-8 text-slate-500 text-sm">
          <p className="mb-1">No user found</p>
          <p className="text-xs">Try searching with username or email</p>
        </div>
      );
    }

    return (
      <div className="bg-gradient-to-br from-cyan-500/10 to-purple-primary/10 p-4 rounded-xl border border-cyan-500/20 hover:border-cyan-500/40 transition-all">
        <div className="flex items-start gap-3 mb-3">
          <div className="relative">
            <img 
              src={result.user.profilePic || "/avatar.png"} 
              alt={`${result.user.fullName}'s profile`}
              className="size-14 rounded-full object-cover ring-2 ring-cyan-500/40"
            />
            {onlineUsers.includes(result.user._id) && (
              <div className="absolute -bottom-0.5 -right-0.5 size-3.5 bg-emerald-400 rounded-full border-2 border-slate-900" />
            )}
          </div>
          <div className="flex-1">
            <p className="text-slate-100 font-semibold">{result.user.fullName}</p>
            {result.user.username && <p className="text-slate-400 text-xs">@{result.user.username}</p>}
            {result.user.bio && <p className="text-slate-500 text-xs mt-1 line-clamp-2">{result.user.bio}</p>}
          </div>
        </div>

        {result.status === "none" && (
          <button 
            onClick={sendRequest} 
            className="w-full mt-3 rounded-lg bg-cyan-600 hover:bg-cyan-500 px-4 py-2.5 text-sm font-medium text-white transition-all flex items-center justify-center gap-2"
          >
            <UserPlusIcon className="size-4" />
            Send Friend Request
          </button>
        )}
        {result.status === "sent" && (
          <div className="mt-3 p-2 rounded-lg bg-cyan-500/10 border border-cyan-500/20">
            <p className="text-sm text-cyan-300 text-center font-medium">✓ Friend request sent</p>
          </div>
        )}
        {result.status === "received" && (
          <p className="mt-3 p-2 rounded-lg bg-blue-500/10 border border-blue-500/20 text-sm text-blue-300 text-center">
            Respond in notifications
          </p>
        )}
        {result.status === "friends" && (
          <button 
            onClick={() => setSelectedUser(result.user)} 
            className="w-full mt-3 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/40 px-4 py-2.5 text-sm font-medium text-cyan-300 transition-all border border-cyan-500/20 flex items-center justify-center gap-2"
          >
            <MessageCircleIcon className="size-4" />
            Open Chat
          </button>
        )}
      </div>
    );
  }

  if (allContacts.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center space-y-3">
        <div className="size-16 bg-slate-800/50 rounded-full flex items-center justify-center">
          <UserPlusIcon className="size-8 text-slate-500" />
        </div>
        <div>
          <p className="text-slate-400 font-medium">No friends yet</p>
          <p className="text-slate-500 text-xs mt-1">Search for an exact username or email to add friends</p>
        </div>
      </div>
    );
  }

  return (
    <>
      {allContacts.map((contact) => {
        const isOnline = onlineUsers.includes(contact._id);
        
        return (
          <div
            key={contact._id}
            onClick={() => setSelectedUser(contact)}
            className="group flex items-center gap-3 p-3 mx-1 rounded-xl cursor-pointer transition-all duration-200 hover:bg-slate-700/40 active:scale-95"
          >
            {/* Avatar */}
            <div className="relative shrink-0">
              <div className={`size-12 rounded-full overflow-hidden ring-2 transition-all ${
                isOnline 
                  ? 'ring-emerald-400/50 shadow-lg shadow-emerald-400/20' 
                  : 'ring-slate-700/50'
              }`}>
                <img 
                  src={contact.profilePic || "/avatar.png"}
                  alt={contact.fullName}
                  className="size-full object-cover"
                />
              </div>
              {isOnline && (
                <div className="absolute -bottom-0.5 -right-0.5 size-3.5 bg-emerald-400 rounded-full border-2 border-slate-900 shadow-lg" />
              )}
            </div>

            {/* Info */}
            <div className="flex-1 min-w-0">
              <p className="text-slate-100 font-semibold text-sm truncate">
                {contact.fullName}
              </p>
              {contact.username && (
                <p className="text-slate-500 text-xs truncate">
                  @{contact.username}
                </p>
              )}
            </div>

            {/* Status Badge */}
            {isOnline && (
              <span className="text-xs text-emerald-400 bg-emerald-500/10 px-2 py-1 rounded-full whitespace-nowrap">
                Online
              </span>
            )}

            {/* Chevron */}
            <div className="text-slate-500 group-hover:text-cyan-400 transition-colors opacity-0 group-hover:opacity-100">
              <svg className="size-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </div>
          </div>
        );
      })}
    </>
  );
}

export default ContactList;
