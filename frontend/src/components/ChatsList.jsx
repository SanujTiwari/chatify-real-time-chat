import { useEffect } from "react";
import { useChatStore } from "../store/useChatStore";
import UsersLoadingSkeleton from "./UsersLoadingSkeleton";
import NoChatsFound from "./NoChatsFound";
import { useAuthStore } from "../store/useAuthStore";
import { Pin } from "lucide-react";

const previewText = (message) => {
  if (!message) return "";
  const body = message.text || (message.hasImage ? "📷 Photo" : message.isStatusReply ? "Status reply" : "");
  return message.fromMe && body ? `You: ${body}` : body;
};

const formatChatTime = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const today = new Date();
  if (date.toDateString() === today.toDateString()) {
    return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

function ChatsList({ searchQuery = "" }) {
  const { getMyChatPartners, chats, isUsersLoading, setSelectedUser } = useChatStore();
  const { onlineUsers } = useAuthStore();

  useEffect(() => {
    getMyChatPartners();
  }, [getMyChatPartners]);

  if (isUsersLoading) return <UsersLoadingSkeleton />;
  if (chats.length === 0) return <NoChatsFound />;

  const filteredChats = chats.filter((chat) =>
    chat.fullName.toLowerCase().includes(searchQuery.toLowerCase())
  );

  if (filteredChats.length === 0) {
    return (
      <div className="text-center py-12 text-slate-500 text-sm">
        <p className="mb-2">No chats found</p>
        <p className="text-xs">Try searching with a different name</p>
      </div>
    );
  }

  return (
    <>
      {filteredChats.map((chat) => {
        const isOnline = onlineUsers.includes(chat._id);
        const hasUnread = false; // This should come from the store if available
        
        return (
          <div
            key={chat._id}
            onClick={() => setSelectedUser(chat)}
            className="group relative flex items-center gap-3 p-3 mx-1 rounded-xl cursor-pointer transition-all duration-200 hover:bg-slate-700/40 active:scale-95"
          >
            {/* Avatar Container */}
            <div className="relative shrink-0">
              <div className={`size-12 rounded-full overflow-hidden ring-2 transition-all duration-200 ${
                isOnline 
                  ? 'ring-emerald-400/50 shadow-lg shadow-emerald-400/20' 
                  : 'ring-slate-700/50'
              }`}>
                <img 
                  src={chat.profilePic || "/avatar.png"} 
                  alt={chat.fullName}
                  className="size-full object-cover"
                />
              </div>
              
              {/* Online Indicator */}
              {isOnline && (
                <div className="absolute -bottom-0.5 -right-0.5 size-3.5 bg-emerald-400 rounded-full border-2 border-slate-900 shadow-lg" />
              )}
              
              {/* Unread Badge */}
              {hasUnread && (
                <div className="absolute -top-1 -right-1 size-5 bg-cyan-500 rounded-full flex items-center justify-center text-white text-xs font-bold shadow-lg">
                  2
                </div>
              )}
            </div>

            {/* Chat Info */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <h4 className="text-slate-100 font-semibold text-sm truncate">
                  {chat.fullName}
                </h4>
                {hasUnread && (
                  <div className="size-2 bg-cyan-400 rounded-full" />
                )}
              </div>
              <p className="text-xs text-slate-400 truncate">
                {previewText(chat.lastMessage)}
              </p>
            </div>

            {/* Right Side Info */}
            <div className="flex flex-col items-end gap-2 shrink-0 ml-auto">
              <span className="text-xs text-slate-500">{formatChatTime(chat.lastMessage?.createdAt)}</span>
              {/* <Pin className="size-3.5 text-cyan-400 opacity-0 group-hover:opacity-100 transition-opacity" /> */}
            </div>
          </div>
        );
      })}
    </>
  );
}

export default ChatsList;
