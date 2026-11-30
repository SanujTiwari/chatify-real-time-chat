import { useCallback, useEffect, useRef, useState } from "react";
import { PhoneIcon, VideoIcon } from "lucide-react";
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

  return (
    <main className="relative w-full max-w-2xl self-start mt-4 mx-3 rounded-2xl border border-slate-700 bg-slate-800/80 p-4 md:p-6">
      <h1 className="text-xl font-semibold text-slate-100 mb-5">Calls</h1>
      {loading && <p className="text-slate-400">Loading call history...</p>}
      {error && <div role="alert" className="text-red-300">{error} <button className="underline" onClick={load}>Retry</button></div>}
      {!loading && !error && !records.length && <p className="text-slate-400">No calls yet. Start a call from a chat.</p>}
      <ul className="space-y-2">
        {records.map((record) => {
          const seconds = record.connectedAt && record.endedAt
            ? Math.max(0, Math.floor((new Date(record.endedAt) - new Date(record.connectedAt)) / 1000)) : null;
          return (
            <li key={record._id} className="flex items-center gap-3 rounded-xl bg-slate-900/60 p-3">
              <img src={record.peer?.profilePic || "/avatar.png"} alt="" className="size-11 rounded-full object-cover" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-slate-100">{record.peer?.fullName || "Deleted user"}</p>
                <p className="text-xs text-slate-400">{record.direction === "incoming" ? "Incoming" : "Outgoing"} {record.callType === "video" ? "video" : "voice"} · {describe(record)}</p>
                <p className="text-xs text-slate-500">{new Date(record.startedAt).toLocaleString()}{seconds !== null ? ` · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : ""}</p>
              </div>
              <button aria-label={`Call ${record.peer?.fullName || "user"} again`} title="Call again"
                onClick={() => record.peer ? startCall(record.callType, record.peer) : toast.error("This user is no longer available.")}
                className="rounded-full p-2 text-cyan-400 hover:bg-slate-700">
                {record.callType === "video" ? <VideoIcon className="size-5" /> : <PhoneIcon className="size-5" />}
              </button>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
