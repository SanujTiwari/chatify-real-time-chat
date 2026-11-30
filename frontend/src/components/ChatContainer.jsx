import { useEffect, useRef, useState } from "react";
import { useAuthStore } from "../store/useAuthStore";
import { useChatStore } from "../store/useChatStore";
import ChatHeader from "./ChatHeader";
import NoChatHistoryPlaceholder from "./NoChatHistoryPlaceholder";
import MessageInput from "./MessageInput";
import MessagesLoadingSkeleton from "./MessagesLoadingSkeleton";
import { CheckIcon, CheckCheckIcon, ClockIcon, MoreVerticalIcon, SmileIcon } from "lucide-react";
import { useNavigate } from "react-router";

// Map theme id → Tailwind bg class for chat bubbles
const THEME_BUBBLE_MAP = {
  cyan: "bg-[#005c4b]",
  rose: "bg-rose-600",
  violet: "bg-violet-600",
  emerald: "bg-emerald-600",
  amber: "bg-amber-600",
  sky: "bg-sky-600",
};

function ChatContainer() {
  const navigate = useNavigate();
  const {
    selectedUser,
    getMessagesByUserId,
    messages,
    isMessagesLoading,
    chatTheme,
    typingUsers,
    toggleReaction,
    chatWallpaper,
    getChatSettings,
    deleteMessage,
  } = useChatStore();
  const { authUser } = useAuthStore();
  const messageEndRef = useRef(null);
  const [activeReactionMenu, setActiveReactionMenu] = useState(null);
  const [activeMessageId, setActiveMessageId] = useState(null);
  const longPressTimer = useRef(null);
  const touchStart = useRef(null);
  const activeMessage = messages.find((message) => message._id === activeMessageId);

  const sentBubbleClass = THEME_BUBBLE_MAP[chatTheme] || "bg-[#005c4b]";
  const isSelectedUserTyping = typingUsers[selectedUser._id];

  useEffect(() => {
    useChatStore.setState({ chatVisible: true });
    const markRead = () => useChatStore.getState().markOpenChatRead();
    document.addEventListener("visibilitychange", markRead);
    markRead();
    return () => {
      document.removeEventListener("visibilitychange", markRead);
      useChatStore.setState({ chatVisible: false });
    };
  }, [selectedUser._id]);

  useEffect(() => {
    getMessagesByUserId(selectedUser._id);
    getChatSettings(selectedUser._id);
    return () => clearTimeout(longPressTimer.current);
  }, [selectedUser, getMessagesByUserId, getChatSettings]);

  const startLongPress = (event, messageId) => {
    clearTimeout(longPressTimer.current);
    if (event.touches.length !== 1) return;
    touchStart.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    longPressTimer.current = setTimeout(() => {
      setActiveReactionMenu(null);
      setActiveMessageId(messageId);
    }, 600);
  };
  const cancelLongPress = () => clearTimeout(longPressTimer.current);
  const handleTouchMove = (event) => {
    const touch = event.touches[0];
    if (!touch || !touchStart.current || Math.hypot(
      touch.clientX - touchStart.current.x, touch.clientY - touchStart.current.y
    ) > 10) cancelLongPress();
  };

  useEffect(() => {
    if (messageEndRef.current) {
      messageEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isSelectedUserTyping]);

  return (
    /* flex-col + min-h-0 = critical for iOS/Android scroll */
    <div className="flex flex-col flex-1 min-h-0 h-full">
      <ChatHeader />

      {/* Scrollable messages area */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-3 md:px-6 py-4 md:py-8"
        style={chatWallpaper ? { backgroundImage: `linear-gradient(#0f172a99, #0f172a99), url("${chatWallpaper}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}>
        {messages.length > 0 && !isMessagesLoading ? (
          <div className="max-w-3xl mx-auto space-y-4 md:space-y-6">
            {messages.map((msg) => {
              const msgReactions = msg.reactions || [];
              const groupedReactions = msgReactions.reduce((acc, curr) => {
                acc[curr.emoji] = acc[curr.emoji] || [];
                acc[curr.emoji].push(curr.userId);
                return acc;
              }, {});

              return (
                <div
                  key={msg._id}
                  className={`flex items-end gap-2 group relative ${
                    msg.senderId === authUser._id ? "justify-end" : "justify-start"
                  }`}
                >
                  {/* Smiley Trigger on the left for Sent messages */}
                  {msg.senderId === authUser._id && !msg.isOptimistic && (
                    <div className="relative shrink-0 select-none">
                      <button
                        onClick={() =>
                          setActiveReactionMenu(activeReactionMenu === msg._id ? null : msg._id)
                        }
                        className="opacity-0 group-hover:opacity-100 max-md:opacity-40 p-1.5 rounded-full text-slate-400 hover:text-slate-200 hover:bg-slate-800/80 transition-all cursor-pointer"
                      >
                        <SmileIcon className="size-4" />
                      </button>
                      {activeReactionMenu === msg._id && (
                        <>
                          <div className="fixed inset-0 z-10" onClick={() => setActiveReactionMenu(null)} />
                          <div className="absolute right-0 bottom-8 bg-slate-800 border border-slate-700/60 rounded-full px-2.5 py-1.5 shadow-2xl flex gap-2 z-20 animate-fade-in">
                            {["👍", "❤️", "😂", "😮", "😢", "🙏"].map((emoji) => (
                              <button
                                key={emoji}
                                onClick={() => {
                                  toggleReaction(msg._id, emoji);
                                  setActiveReactionMenu(null);
                                }}
                                className="hover:scale-130 active:scale-95 transition-transform text-base px-0.5 cursor-pointer"
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* Message Bubble Column */}
                  <div className={`flex flex-col max-w-[78%] md:max-w-[60%] ${
                    msg.senderId === authUser._id ? "items-end" : "items-start"
                  }`}
                    onTouchStart={(event) => !msg.isOptimistic && startLongPress(event, msg._id)}
                    onTouchEnd={cancelLongPress}
                    onTouchMove={handleTouchMove}
                    onTouchCancel={cancelLongPress}
                    onContextMenu={(event) => {
                      if (!msg.isOptimistic) {
                        event.preventDefault();
                        cancelLongPress();
                        setActiveMessageId(msg._id);
                      }
                    }}
                    style={{ WebkitTouchCallout: "none" }}
                  >
                    <div
                      className={`w-full px-4 py-2.5 rounded-2xl text-sm shadow-md ${
                        msg.senderId === authUser._id
                          ? `${sentBubbleClass} text-white rounded-br-sm`
                          : "bg-[#202c33] text-slate-100 rounded-bl-sm"
                      }`}
                    >
                      {msg.statusId && (
                        new Date(msg.statusExpiresAt).getTime() > Date.now()
                          ? <button onClick={() => navigate(`/updates?status=${encodeURIComponent(msg.statusId)}`)}
                              className="mb-1 block w-full rounded-lg bg-black/20 px-2 py-1 text-left text-xs underline">View status</button>
                          : <p className="mb-1 rounded-lg bg-black/20 px-2 py-1 text-xs">Status expired</p>
                      )}
                      {msg.image && (
                        <img
                          src={msg.image}
                          alt="Shared"
                          className="rounded-xl mb-1 max-h-56 object-cover w-full"
                        />
                      )}
                      {msg.text && <p className="leading-relaxed break-words">{msg.text}</p>}
                      <p
                        className={`text-[10px] mt-1 text-right ${
                          msg.senderId === authUser._id ? "text-white/60" : "text-slate-400"
                        }`}
                      >
                        {new Date(msg.createdAt).toLocaleTimeString(undefined, {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                        {msg.senderId === authUser._id && (
                          <span className={`inline-flex align-middle ml-1 ${msg.readAt ? "text-[#53bdeb]" : "text-white/60"}`}
                            title={msg.isOptimistic ? "Sending" : msg.readAt ? "Read" : msg.deliveredAt ? "Delivered" : "Sent"}
                            aria-label={msg.isOptimistic ? "Sending" : msg.readAt ? "Read" : msg.deliveredAt ? "Delivered" : "Sent"}>
                            {msg.isOptimistic ? <ClockIcon className="size-3" /> : msg.deliveredAt || msg.readAt
                              ? <CheckCheckIcon className="size-3.5" /> : <CheckIcon className="size-3.5" />}
                          </span>
                        )}
                      </p>
                    </div>

                    {!msg.isOptimistic && (
                      <button
                        onClick={() => { setActiveReactionMenu(null); setActiveMessageId(msg._id); }}
                        title="Message options"
                        aria-label="Message options"
                        className="hidden md:block shrink-0 p-1.5 rounded-full text-slate-400 hover:text-slate-200 hover:bg-slate-800/80"
                      >
                        <MoreVerticalIcon className="size-4" />
                      </button>
                    )}

                    {/* Reactions Display */}
                    {Object.keys(groupedReactions).length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1 z-10">
                        {Object.entries(groupedReactions).map(([emoji, userIds]) => {
                          const hasReacted = userIds.includes(authUser._id);
                          return (
                            <button
                              key={emoji}
                              onClick={() => !msg.isOptimistic && toggleReaction(msg._id, emoji)}
                              className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] border transition-all cursor-pointer ${
                                hasReacted
                                  ? "bg-cyan-500/20 text-cyan-300 border-cyan-500/40 shadow-sm"
                                  : "bg-slate-800/80 text-slate-300 border-slate-700/50 hover:bg-slate-700/60"
                              }`}
                            >
                              <span>{emoji}</span>
                              <span className="font-semibold">{userIds.length}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Smiley Trigger on the right for Received messages */}
                  {msg.senderId !== authUser._id && (
                    <div className="relative shrink-0 select-none">
                      <button
                        onClick={() =>
                          setActiveReactionMenu(activeReactionMenu === msg._id ? null : msg._id)
                        }
                        className="opacity-0 group-hover:opacity-100 max-md:opacity-40 p-1.5 rounded-full text-slate-400 hover:text-slate-200 hover:bg-slate-800/80 transition-all cursor-pointer"
                      >
                        <SmileIcon className="size-4" />
                      </button>
                      {activeReactionMenu === msg._id && (
                        <>
                          <div className="fixed inset-0 z-10" onClick={() => setActiveReactionMenu(null)} />
                          <div className="absolute left-0 bottom-8 bg-slate-800 border border-slate-700/60 rounded-full px-2.5 py-1.5 shadow-2xl flex gap-2 z-20 animate-fade-in">
                            {["👍", "❤️", "😂", "😮", "😢", "🙏"].map((emoji) => (
                              <button
                                key={emoji}
                                onClick={() => {
                                  toggleReaction(msg._id, emoji);
                                  setActiveReactionMenu(null);
                                }}
                                className="hover:scale-130 active:scale-95 transition-transform text-base px-0.5 cursor-pointer"
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Bouncing dots typing indicator */}
            {isSelectedUserTyping && (
              <div className="flex justify-start items-center gap-2 animate-fade-in">
                <div className="avatar offline">
                  <div className="w-8 rounded-full overflow-hidden shrink-0">
                    <img src={selectedUser.profilePic || "/avatar.png"} alt={selectedUser.fullName} />
                  </div>
                </div>
                <div className="bg-slate-800/80 text-slate-100 px-4 py-2.5 rounded-2xl rounded-bl-sm shadow-md flex items-center space-x-1.5">
                  <span className="size-1.5 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="size-1.5 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="size-1.5 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            )}

            <div ref={messageEndRef} />
          </div>
        ) : isMessagesLoading ? (
          <MessagesLoadingSkeleton />
        ) : (
          <>
            <NoChatHistoryPlaceholder name={selectedUser.fullName} />
            {isSelectedUserTyping && (
              <div className="max-w-3xl mx-auto mt-4 flex justify-start items-center gap-2 animate-fade-in">
                <div className="avatar offline">
                  <div className="w-8 rounded-full overflow-hidden shrink-0">
                    <img src={selectedUser.profilePic || "/avatar.png"} alt={selectedUser.fullName} />
                  </div>
                </div>
                <div className="bg-slate-800/80 text-slate-100 px-4 py-2.5 rounded-2xl rounded-bl-sm shadow-md flex items-center space-x-1.5">
                  <span className="size-1.5 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="size-1.5 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="size-1.5 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            )}
            <div ref={messageEndRef} />
          </>
        )}
      </div>

      <MessageInput />

      {activeMessage && (
        <div className="fixed inset-0 z-[70] flex items-end md:items-center justify-center bg-black/50 p-4"
          onClick={() => setActiveMessageId(null)}>
          <div role="dialog" aria-modal="true" aria-label="Message options"
            className="w-full max-w-xs rounded-xl bg-slate-800 border border-slate-700 p-3 shadow-xl"
            onClick={(event) => event.stopPropagation()}>
            <p className="px-3 py-2 text-sm font-semibold text-slate-100">Delete message</p>
            <button className="block w-full text-left px-3 py-2 rounded text-sm text-slate-200 hover:bg-slate-700"
              onClick={() => { setActiveMessageId(null); deleteMessage(activeMessage._id, "me"); }}>Delete for me</button>
            {activeMessage.senderId === authUser._id && (
              <button className="block w-full text-left px-3 py-2 rounded text-sm text-red-400 hover:bg-slate-700"
                onClick={() => {
                  setActiveMessageId(null);
                  if (window.confirm("Permanently delete this message for everyone?")) deleteMessage(activeMessage._id, "everyone");
                }}>Delete for everyone</button>
            )}
            <button onClick={() => setActiveMessageId(null)}
              className="block w-full text-left px-3 py-2 rounded text-sm text-slate-400 hover:bg-slate-700">Cancel</button>
          </div>
        </div>
      )}

      <style>{`
        @keyframes fade-in-up {
          from { opacity: 0; transform: translateY(4px) scale(0.95); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
        .animate-fade-in {
          animation: fade-in-up 0.15s cubic-bezier(0.16, 1, 0.3, 1) both;
        }
      `}</style>
    </div>
  );
}

export default ChatContainer;
