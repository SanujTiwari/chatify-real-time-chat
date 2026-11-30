import { useState, useEffect, useLayoutEffect } from "react";
import { ArrowLeftIcon, MessageSquarePlusIcon, SearchIcon, XIcon, PlusIcon } from "lucide-react";
import { useChatStore } from "../store/useChatStore";
import { useAuthStore } from "../store/useAuthStore";

import BorderAnimatedContainer from "../components/BorderAnimatedContainer";
import FriendNotifications from "../components/FriendNotifications";
import ChatsList from "../components/ChatsList";
import ContactList from "../components/ContactList";
import ChatContainer from "../components/ChatContainer";
import NoConversationPlaceholder from "../components/NoConversationPlaceholder";

function ChatPage() {
  const { activeTab, setActiveTab, selectedUser, resetForUser } = useChatStore();
  const userId = useAuthStore((state) => state.authUser?._id);
  const [searchQuery, setSearchQuery] = useState("");

  useLayoutEffect(() => {
    resetForUser(userId);
  }, [resetForUser, userId]);

  useEffect(() => {
    setSearchQuery("");
  }, [activeTab]);

  return (
    <div className="w-full h-[calc(100dvh-4rem-env(safe-area-inset-bottom))] md:h-[calc(85vh-4rem)] md:max-h-[796px] md:max-w-6xl flex flex-col md:p-4 pt-safe px-safe">
      <BorderAnimatedContainer>
        <div className="flex w-full h-full">

          {/* ── LEFT SIDEBAR ── */}
          <div
            className={`
              ${selectedUser ? "hidden md:flex" : "flex"}
              flex-col w-full md:w-80 lg:w-96
              bg-slate-900/80 backdrop-blur-sm border-r border-slate-700/50
              h-full min-h-0 relative
            `}
          >
            {/* Modern Header */}
            <div className="px-4 py-4 border-b border-slate-700/50 bg-gradient-to-b from-slate-800/40 to-transparent">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold bg-gradient-to-r from-cyan-300 to-purple-primary bg-clip-text text-transparent">
                    Chatify
                  </h1>
                  <p className="text-xs text-slate-500 mt-0.5">Your messages, secure & fast</p>
                </div>
                <FriendNotifications />
              </div>
            </div>

            {/* Modern Search Bar */}
            <div className="px-4 py-3 border-b border-slate-700/30">
              <div className="relative group">
                <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 size-4 transition-colors group-focus-within:text-cyan-400" />
                <input
                  type="text"
                  placeholder={activeTab === "chats" ? "Search chats..." : "Search username..."}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-slate-800/50 border border-slate-700/50 rounded-xl py-2.5 pl-9 pr-8 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-400/50 focus:bg-slate-800/80 transition-all duration-200"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full hover:bg-slate-700/50 text-slate-400 hover:text-slate-200 transition-colors"
                  >
                    <XIcon className="size-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Tab Toggle */}
            <div className="flex items-center px-4 py-3 gap-2 border-b border-slate-700/30">
              <button 
                onClick={() => setActiveTab("chats")}
                className={`flex-1 py-2 px-3 rounded-lg font-medium text-sm transition-all duration-200 ${
                  activeTab === "chats"
                    ? "bg-cyan-500/20 text-cyan-300 border border-cyan-400/30"
                    : "text-slate-400 hover:text-slate-300"
                }`}
              >
                Chats
              </button>
              <button 
                onClick={() => setActiveTab("contacts")}
                className={`flex-1 py-2 px-3 rounded-lg font-medium text-sm transition-all duration-200 ${
                  activeTab === "contacts"
                    ? "bg-cyan-500/20 text-cyan-300 border border-cyan-400/30"
                    : "text-slate-400 hover:text-slate-300"
                }`}
              >
                New Chat
              </button>
            </div>

            {/* Scrollable list */}
            <div className="flex-1 overflow-y-auto overscroll-contain">
              <div className="p-2 space-y-1">
                {activeTab === "chats" ? (
                  <ChatsList searchQuery={searchQuery} />
                ) : (
                  <ContactList searchQuery={searchQuery} />
                )}
              </div>
            </div>
          </div>

          {/* ── RIGHT CHAT PANEL ── */}
          <div
            className={`
              ${!selectedUser ? "hidden md:flex" : "flex"}
              flex-col flex-1 bg-slate-900/50 backdrop-blur-sm
              h-full min-h-0
            `}
          >
            {selectedUser ? <ChatContainer /> : <NoConversationPlaceholder />}
          </div>

        </div>
      </BorderAnimatedContainer>

      {/* Floating Action Button - New Chat */}
      {!selectedUser && (
        <button
          onClick={() => setActiveTab("contacts")}
          className="fixed bottom-24 md:bottom-6 right-6 size-14 bg-gradient-to-br from-cyan-400 to-cyan-500 hover:from-cyan-300 hover:to-cyan-400 text-white rounded-full shadow-lg hover:shadow-cyan-500/50 flex items-center justify-center transition-all duration-300 hover:scale-110 active:scale-95 font-bold"
          title="Start a new chat"
          aria-label="Start a new chat"
        >
          <PlusIcon className="size-6" />
        </button>
      )}
    </div>
  );
}

export default ChatPage;
