import { useCallback, useEffect, useRef, useState } from "react";
import { PhoneIcon, VideoIcon, ArrowDownRightIcon, ArrowUpLeftIcon, ClockIcon } from "lucide-react";
import toast from "react-hot-toast";
import { axiosInstance } from "../lib/axios";
import { useAuthStore } from "../store/useAuthStore";
import { useCallStore } from "../store/useCallStore";

const describe = (record) => {
  if (record.outcome === "ringing") return "In progress";
  if (record.direction === "incoming" && ["missed", "cancelled", "unavailable"].includes(record.outcome)) return "Missed";
  const names = { completed: "Completed", missed: "No answer", rejected: "Declined", cancelled: "Cancelled",
    busy: "Busy", unavailable: "Unavailable", failed: "Failed", interrupted: "Interrupted" };
  return names[record.outcome] || record.outcome;
};

const getCallTypeColor = (record) => {
  if (record.direction === "incoming" && ["missed", "cancelled", "unavailable"].includes(record.outcome)) {
    return "text-red-400"; // Missed calls in red
  }
  return "text-slate-400";
};

export default function CallsPage() {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestId = useRef(0);
  const socket = useAuthStore((state) => state.socket);
  const startCall = useCallStore((state) => state.startCall);
  
  const load = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const { data } = await axiosInstance.get("/calls/history");
      if (id === requestId.current) { setRecords(data); setError(""); }
    } catch (err) {
      if (id === requestId.current) setError(err.response?.data?.message || "Could not load call history.");
    } finally { if (id === requestId.current) setLoading(false); }
  }, []);

  useEffect(() => {
    const requests = requestId;
    load();
    socket?.on("call:history", load);
    socket?.on("connect", load);
    return () => { requests.current++; socket?.off("call:history", load); socket?.off("connect", load); };
  }, [socket, load]);

  const isMissedCall = (record) => 
    record.direction === "incoming" && ["missed", "cancelled", "unavailable"].includes(record.outcome);

  return (
    <main className="relative w-full max-w-2xl self-start mt-4 mx-3 rounded-2xl border border-slate-700/50 bg-slate-900/80 backdrop-blur-sm overflow-hidden">
      {/* Header */}
      <div className="bg-gradient-to-b from-slate-800/40 to-transparent p-6 border-b border-slate-700/50">
        <h1 className="text-2xl font-bold text-slate-100">Calls</h1>
        <p className="text-sm text-slate-400 mt-1">Your recent call history</p>
      </div>

      {/* Content */}
      <div className="p-4 md:p-6">
        {loading && (
          <div className="flex flex-col items-center justify-center py-12">
            <div className="size-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin mb-3" />
            <p className="text-slate-400">Loading call history...</p>
          </div>
        )}
        
        {error && (
          <div role="alert" className="rounded-xl bg-red-500/10 border border-red-500/30 p-4 text-red-300 text-sm">
            {error}
            <button onClick={load} className="ml-2 font-semibold hover:text-red-200 transition-colors">
              Retry
            </button>
          </div>
        )}
        
        {!loading && !error && !records.length && (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="size-16 bg-cyan-500/10 rounded-full flex items-center justify-center mb-4">
              <PhoneIcon className="size-8 text-cyan-400" />
            </div>
            <p className="text-slate-400 font-medium">No calls yet</p>
            <p className="text-slate-500 text-sm mt-1">Start a call from a chat to begin</p>
          </div>
        )}

        {!loading && !error && records.length > 0 && (
          <ul className="space-y-2">
            {records.map((record) => {
              const seconds = record.connectedAt && record.endedAt
                ? Math.max(0, Math.floor((new Date(record.endedAt) - new Date(record.connectedAt)) / 1000)) 
                : null;
              const isMissed = isMissedCall(record);
              
              return (
                <li 
                  key={record._id} 
                  className={`group flex items-center gap-4 rounded-xl p-4 transition-all duration-200 hover:bg-slate-800/60 active:scale-95 border border-transparent hover:border-slate-700/50 ${
                    isMissed ? 'bg-red-500/5' : 'bg-slate-800/30'
                  }`}
                >
                  {/* Avatar */}
                  <div className="relative shrink-0">
                    <img 
                      src={record.peer?.profilePic || "/avatar.png"} 
                      alt=""
                      className="size-14 rounded-full object-cover ring-2 ring-slate-700/50 group-hover:ring-cyan-400/30 transition-all"
                    />
                  </div>

                  {/* Call Info */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <p className={`font-semibold text-sm truncate ${isMissed ? 'text-red-300' : 'text-slate-100'}`}>
                        {record.peer?.fullName || "Deleted user"}
                      </p>
                      {isMissed && (
                        <span className="text-xs bg-red-500/20 text-red-300 px-2 py-0.5 rounded-full whitespace-nowrap">
                          Missed
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
                      <div className="flex items-center gap-1">
                        {record.direction === "incoming" ? (
                          <ArrowDownRightIcon className="size-3.5" />
                        ) : (
                          <ArrowUpLeftIcon className="size-3.5" />
                        )}
                        <span>{record.direction === "incoming" ? "Incoming" : "Outgoing"}</span>
                      </div>
                      <span>•</span>
                      <span>{record.callType === "video" ? "Video" : "Voice"}</span>
                      {seconds !== null && (
                        <>
                          <span>•</span>
                          <div className="flex items-center gap-1">
                            <ClockIcon className="size-3" />
                            <span>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span>
                          </div>
                        </>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      {new Date(record.startedAt).toLocaleString()}
                    </p>
                  </div>

                  {/* Action Button */}
                  <button 
                    aria-label={`Call ${record.peer?.fullName || "user"} again`} 
                    title={`${record.callType === "video" ? "Video" : "Voice"} call`}
                    onClick={() => record.peer ? startCall(record.callType, record.peer) : toast.error("This user is no longer available.")}
                    className={`shrink-0 rounded-full p-3 transition-all duration-200 hover:scale-110 active:scale-95 ${
                      record.callType === "video"
                        ? "text-cyan-400 hover:bg-cyan-500/20"
                        : "text-cyan-400 hover:bg-cyan-500/20"
                    }`}
                  >
                    {record.callType === "video" ? (
                      <VideoIcon className="size-5" />
                    ) : (
                      <PhoneIcon className="size-5" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
