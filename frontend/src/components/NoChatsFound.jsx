import { MessageCircleIcon } from "lucide-react";
import { useChatStore } from "../store/useChatStore";

function NoChatsFound() {
  const { setActiveTab } = useChatStore();

  return (
    <div className="flex flex-col items-center justify-center py-12 text-center space-y-4">
      <div className="w-20 h-20 bg-cyan-500/10 rounded-full flex items-center justify-center">
        <MessageCircleIcon className="w-10 h-10 text-cyan-400 opacity-80" />
      </div>
      <div>
        <h4 className="text-slate-200 font-semibold text-lg mb-1">No conversations yet</h4>
        <p className="text-slate-400 text-sm max-w-xs">
          Start a new chat by selecting a contact from your friends list.
        </p>
      </div>
      <button
        onClick={() => setActiveTab("contacts")}
        className="px-6 py-2.5 text-sm font-medium text-white bg-cyan-600 hover:bg-cyan-500 rounded-lg transition-all duration-200 hover:scale-105 active:scale-95 shadow-lg shadow-cyan-500/20"
      >
        Start Chatting
      </button>
    </div>
  );
}
export default NoChatsFound;
