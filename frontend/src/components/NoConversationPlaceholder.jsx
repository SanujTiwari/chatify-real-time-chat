import { MessageCircleIcon } from "lucide-react";

const NoConversationPlaceholder = () => {
  return (
    <div className="flex flex-col items-center justify-center h-full text-center p-6">
      <div className="size-24 bg-gradient-to-br from-cyan-500/20 to-purple-primary/20 rounded-full flex items-center justify-center mb-6 ring-2 ring-cyan-500/20">
        <MessageCircleIcon className="size-12 text-cyan-400 opacity-80" />
      </div>
      <h3 className="text-2xl font-bold text-slate-100 mb-2">Start a Conversation</h3>
      <p className="text-slate-400 text-sm max-w-sm leading-relaxed">
        Choose a contact from the left sidebar to start chatting. Send messages, share photos, make calls and more.
      </p>
      <div className="flex gap-2 mt-6 text-xs text-slate-500">
        <span className="bg-slate-800/50 px-3 py-1 rounded-full">💬 Messages</span>
        <span className="bg-slate-800/50 px-3 py-1 rounded-full">📞 Calls</span>
        <span className="bg-slate-800/50 px-3 py-1 rounded-full">🔒 Encrypted</span>
      </div>
    </div>
  );
};

export default NoConversationPlaceholder;
