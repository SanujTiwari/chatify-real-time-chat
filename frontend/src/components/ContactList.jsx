import { useEffect, useState } from "react";
import { useChatStore } from "../store/useChatStore";
import UsersLoadingSkeleton from "./UsersLoadingSkeleton";
import { useAuthStore } from "../store/useAuthStore";
import { axiosInstance } from "../lib/axios";
import toast from "react-hot-toast";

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
    if (searching) return <p className="text-center text-slate-400 text-sm py-4">Searching...</p>;
    if (searchError) return <p role="alert" className="text-center text-red-400 text-sm py-4">{searchError}</p>;
    if (!result) return <p className="text-center text-slate-400 text-sm py-4">No user found. Enter the exact username or email.</p>;
    return (
      <div className="bg-cyan-500/10 p-4 rounded-lg">
        <div className="flex items-center gap-3">
          <img src={result.user.profilePic || "/avatar.png"} alt={`${result.user.fullName}'s profile`}
            className="size-12 rounded-full object-cover" />
          <div>
            <p className="text-slate-100">{result.user.fullName}</p>
            {result.user.username && <p className="text-slate-400 text-xs">@{result.user.username}</p>}
          </div>
        </div>
        {result.status === "none" && <button onClick={sendRequest} className="mt-3 rounded bg-cyan-600 px-3 py-1 text-sm text-white">Send friend request</button>}
        {result.status === "sent" && <p className="mt-2 text-sm text-slate-400">Request sent</p>}
        {result.status === "received" && <p className="mt-2 text-sm text-slate-400">Respond in notifications</p>}
        {result.status === "friends" && <button onClick={() => setSelectedUser(result.user)} className="mt-3 text-sm text-cyan-400">Open chat</button>}
      </div>
    );
  }

  if (allContacts.length === 0) {
    return (
      <div className="text-center py-8 text-slate-500 text-sm">
        No friends yet. Search for an exact username or email.
      </div>
    );
  }

  return (
    <>
      {allContacts.map((contact) => (
        <div
          key={contact._id}
          className="bg-cyan-500/10 p-4 rounded-lg cursor-pointer hover:bg-cyan-500/20 transition-colors"
          onClick={() => setSelectedUser(contact)}
        >
          <div className="flex items-center gap-3">
            <div className={`avatar ${onlineUsers.includes(contact._id) ? "online" : "offline"}`}>
              <div className="size-12 rounded-full">
                <img src={contact.profilePic || "/avatar.png"} />
              </div>
            </div>
            <h4 className="text-slate-200 font-medium">{contact.fullName}</h4>
          </div>
        </div>
      ))}
    </>
  );
}
export default ContactList;
