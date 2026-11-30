import { useState, useEffect, useLayoutEffect } from "react";
import { ArrowLeftIcon, MessageSquarePlusIcon, SearchIcon, XIcon } from "lucide-react";
import { useChatStore } from "../store/useChatStore";
import { useAuthStore } from "../store/useAuthStore";

import BorderAnimatedContainer from "../components/BorderAnimatedContainer";
import ProfileHeader from "../components/ProfileHeader";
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
    /* Full viewport height on mobile (respects browser chrome);
       definite, centered height on desktop so the card never collapses */
    <div className="w-full h-[calc(100dvh-4rem-env(safe-area-inset-bottom))] md:h-[calc(85vh-4rem)] md:max-h-[796px] md:max-w-6xl flex flex-col md:p-4 pt-safe px-safe">
      <BorderAnimatedContainer>
        <div className="flex w-full h-full">

          {/* ── LEFT SIDEBAR ── hidden on mobile when chat is open */}
          <div
            className={`
              ${selectedUser ? "hidden md:flex" : "flex"}
              flex-col w-full md:w-80 lg:w-96
              bg-slate-800/50 backdrop-blur-sm
              border-r border-slate-700/50
              h-full min-h-0
            `}
          >
            <ProfileHeader />
            <div className="flex items-center justify-between px-4 py-3">
              <h1 className="font-semibold text-slate-100">{activeTab === "chats" ? "Chats" : "New chat"}</h1>
              <button onClick={() => setActiveTab(activeTab === "chats" ? "contacts" : "chats")}
                aria-label={activeTab === "chats" ? "New chat" : "Back to chats"} title={activeTab === "chats" ? "New chat" : "Back to chats"}
                className="rounded-full p-2 text-cyan-400 hover:bg-slate-700">
                {activeTab === "chats" ? <MessageSquarePlusIcon className="size-5" /> : <ArrowLeftIcon className="size-5" />}
              </button>
            </div>

            {/* Search Bar */}
            <div className="px-4 pb-3">
              <div className="relative">
                <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 size-4" />
                <input
                  type="text"
                  placeholder={activeTab === "chats" ? "Search chats..." : "Search username or email..."}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-slate-900/60 border border-slate-700/50 rounded-xl py-2.5 pl-9 pr-8 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500/50 transition-all text-xs"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full hover:bg-slate-700 text-slate-400 hover:text-slate-200 transition-colors"
                  >
                    <XIcon className="size-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Scrollable list */}
            <div className="flex-1 overflow-y-auto overscroll-contain">
              <div className="p-3 space-y-1">
                {activeTab === "chats" ? (
                  <ChatsList searchQuery={searchQuery} />
                ) : (
                  <ContactList searchQuery={searchQuery} />
                )}
              </div>
            </div>
          </div>

          {/* ── RIGHT CHAT PANEL ── hidden on mobile when no chat selected */}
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
    </div>
  );
}
export default ChatPage;
