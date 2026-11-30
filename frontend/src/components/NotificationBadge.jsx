import { useNotificationStore } from "../store/useNotificationStore";

export default function NotificationBadge() {
  const { friendRequestCount, messageCount, statusUpdateCount } = useNotificationStore();
  
  const totalNotifications = friendRequestCount + messageCount + statusUpdateCount;

  if (totalNotifications === 0) return null;

  return (
    <div className="fixed top-6 right-6 z-50 flex gap-2 flex-wrap justify-end">
      {/* Friend Requests Badge */}
      {friendRequestCount > 0 && (
        <div className="relative group">
          <div className="bg-red-500 text-white px-3 py-1.5 rounded-full text-xs font-bold shadow-lg shadow-red-500/50 hover:bg-red-600 transition-all">
            {friendRequestCount} Friend Request{friendRequestCount > 1 ? "s" : ""}
          </div>
          <div className="absolute -top-1 -right-1 w-3 h-3 bg-red-600 rounded-full animate-pulse"></div>
        </div>
      )}

      {/* Messages Badge */}
      {messageCount > 0 && (
        <div className="relative group">
          <div className="bg-cyan-500 text-white px-3 py-1.5 rounded-full text-xs font-bold shadow-lg shadow-cyan-500/50 hover:bg-cyan-600 transition-all">
            {messageCount} Message{messageCount > 1 ? "s" : ""}
          </div>
          <div className="absolute -top-1 -right-1 w-3 h-3 bg-cyan-600 rounded-full animate-pulse"></div>
        </div>
      )}

      {/* Status Updates Badge */}
      {statusUpdateCount > 0 && (
        <div className="relative group">
          <div className="bg-purple-500 text-white px-3 py-1.5 rounded-full text-xs font-bold shadow-lg shadow-purple-500/50 hover:bg-purple-600 transition-all">
            {statusUpdateCount} Update{statusUpdateCount > 1 ? "s" : ""}
          </div>
          <div className="absolute -top-1 -right-1 w-3 h-3 bg-purple-600 rounded-full animate-pulse"></div>
        </div>
      )}
    </div>
  );
}
