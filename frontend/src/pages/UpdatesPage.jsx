import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ImagePlusIcon, LockIcon, PlusIcon, SendIcon, Trash2Icon, XIcon, CircleDashedIcon } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import toast from "react-hot-toast";
import { axiosInstance } from "../lib/axios";
import { useAuthStore } from "../store/useAuthStore";

const TYPES = ["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm", "video/quicktime"];
const MAX_FILE = 8 * 1024 * 1024;
const reactions = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
const errorMessage = (error, fallback) => error.response?.data?.message || fallback;

function StatusMedia({ status }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  
  useEffect(() => {
    if (!status.mediaType) return;
    const controller = new AbortController();
    let objectUrl;
    setUrl("");
    setError("");
    
    axiosInstance.get(`/status/${status._id}/media`, { responseType: "blob", signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(data);
        setUrl(objectUrl);
      }).catch((err) => {
        if (err.code !== "ERR_CANCELED") {
          console.error("Could not load status media:", err);
          setError("Could not load this status photo or video.");
        }
      });
    
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [status._id, status.mediaType]);
  
  if (!status.mediaType) return null;
  if (error) return <p role="alert" className="text-red-300">{error}</p>;
  if (!url) return <p className="text-slate-400">Loading media...</p>;
  
  return status.mediaType.startsWith("video/")
    ? <video src={url} controls playsInline className="max-h-[45vh] max-w-full mx-auto rounded-lg" />
    : <img src={url} alt="Status" className="max-h-[45vh] max-w-full mx-auto object-contain rounded-lg" />;
}

export default function UpdatesPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const authUser = useAuthStore((state) => state.authUser);
  const socket = useAuthStore((state) => state.socket);
  
  const [statuses, setStatuses] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [privacy, setPrivacy] = useState({ mode: "contacts", users: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingPrivacy, setEditingPrivacy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [text, setText] = useState("");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [reply, setReply] = useState("");
  const [now, setNow] = useState(Date.now());
  const requestId = useRef(0);

  const loadStatuses = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const { data } = await axiosInstance.get("/status");
      if (id === requestId.current) { setStatuses(data); setError(""); }
    } catch (err) {
      if (id === requestId.current) setError(errorMessage(err, "Could not load statuses."));
    } finally { if (id === requestId.current) setLoading(false); }
  }, []);

  const loadSettings = useCallback(async () => {
    try {
      const [settings, friends] = await Promise.all([
        axiosInstance.get("/status/privacy"), 
        axiosInstance.get("/messages/contacts"),
      ]);
      const currentContacts = new Set(friends.data.map((contact) => contact._id));
      setPrivacy({ ...settings.data, users: settings.data.users.filter((id) => currentContacts.has(id)) });
      setContacts(friends.data);
      return true;
    } catch (err) {
      toast.error(errorMessage(err, "Could not load status privacy or contacts."));
      return false;
    }
  }, []);

  useEffect(() => {
    const requests = requestId;
    loadStatuses();
    socket?.on("statusChanged", loadStatuses);
    socket?.on("connect", loadStatuses);
    const timer = setInterval(() => { setNow(Date.now()); loadStatuses(); }, 60000);
    const onVisible = () => { if (!document.hidden) { setNow(Date.now()); loadStatuses(); } };
    document.addEventListener("visibilitychange", onVisible);
    
    return () => {
      requests.current++;
      socket?.off("statusChanged", loadStatuses);
      socket?.off("connect", loadStatuses);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, [socket, loadStatuses]);

  useEffect(() => {
    if (!file) { setPreview(""); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const visibleStatuses = useMemo(() => statuses.filter((status) => new Date(status.expiresAt).getTime() > now), [statuses, now]);
  const selected = visibleStatuses.find((status) => status._id === selectedId);
  
  useEffect(() => {
    const next = statuses.reduce((earliest, status) => {
      const expiry = new Date(status.expiresAt).getTime();
      return expiry > now ? Math.min(earliest, expiry) : earliest;
    }, Infinity);
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, next - Date.now()) + 20);
    return () => clearTimeout(timer);
  }, [statuses, now]);

  const openStatus = useCallback(async (status) => {
    setSelectedId(status._id);
    setReply("");
    if (status.owner._id === authUser._id || status.viewed) return;
    try {
      await axiosInstance.post(`/status/${status._id}/view`);
      await loadStatuses();
    } catch (err) {
      toast.error(errorMessage(err, "Could not open status."));
      setSelectedId(null);
      loadStatuses();
    }
  }, [authUser._id, loadStatuses]);

  useEffect(() => {
    const id = new URLSearchParams(location.search).get("status");
    if (!id || loading || error) return;
    navigate("/updates", { replace: true });
    const status = visibleStatuses.find((item) => item._id === id);
    if (status) openStatus(status);
    else toast.error("This status is no longer available.");
  }, [location.search, loading, error, navigate, visibleStatuses, openStatus]);

  const savePrivacy = async () => {
    setSaving(true);
    try {
      const { data } = await axiosInstance.put("/status/privacy", privacy);
      setPrivacy(data);
      setEditingPrivacy(false);
      toast.success("Status privacy updated.");
    } catch (err) { toast.error(errorMessage(err, "Could not save status privacy.")); }
    finally { setSaving(false); }
  };

  const create = async () => {
    if (!text.trim() && !file) return toast.error("Add text, a photo or a video.");
    setSaving(true);
    try {
      let media = "";
      if (file) {
        const data = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error("Could not read the file."));
          reader.readAsDataURL(file);
        });
        media = data.split(",")[1];
      }
      await axiosInstance.post("/status", { text, media, mediaType: file?.type || "" });
      setText("");
      setFile(null);
      setCreating(false);
      await loadStatuses();
      toast.success("Status shared.");
    } catch (err) { toast.error(errorMessage(err, err.message || "Could not share status.")); }
    finally { setSaving(false); }
  };

  const respond = async (value, reaction) => {
    if (!selected || !value.trim()) return;
    setSaving(true);
    try {
      await axiosInstance.post(`/status/${selected._id}/reply`, { text: value.trim(), reaction });
      setReply("");
      toast.success(reaction ? "Reaction sent in chat." : "Reply sent in chat.");
    } catch (err) { toast.error(errorMessage(err, "Could not send status reply.")); }
    finally { setSaving(false); }
  };

  const remove = async () => {
    if (!selected || !window.confirm("Delete this status for everyone?")) return;
    setSaving(true);
    try {
      await axiosInstance.delete(`/status/${selected._id}`);
      setSelectedId(null);
      await loadStatuses();
      toast.success("Status deleted.");
    } catch (err) { toast.error(errorMessage(err, "Could not delete status.")); }
    finally { setSaving(false); }
  };

  const own = visibleStatuses.filter((status) => status.owner._id === authUser._id);
  const others = visibleStatuses.filter((status) => status.owner._id !== authUser._id)
    .sort((a, b) => Number(a.viewed) - Number(b.viewed));

  const StatusList = ({ items, title }) => (
    <>
      <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-widest px-6 mt-4 mb-3 flex items-center gap-2">
        <CircleDashedIcon className="size-4" />
        {title}
      </h2>
      <div className="space-y-2 px-3">
        {items.map((status) => (
          <button 
            key={status._id} 
            onClick={() => openStatus(status)}
            className="w-full flex items-center gap-3 p-3 rounded-xl text-left hover:bg-slate-800/60 transition-all duration-200 active:scale-95 group"
          >
            {/* Avatar with ring */}
            <div className="relative shrink-0">
              <div className={`size-12 rounded-full object-cover ring-2 overflow-hidden transition-all ${
                status.viewed 
                  ? "ring-slate-600" 
                  : "ring-cyan-400/50 shadow-lg shadow-cyan-400/20"
              }`}>
                <img 
                  src={status.owner.profilePic || "/avatar.png"} 
                  alt=""
                  className="size-full object-cover"
                />
              </div>
              {!status.viewed && status.owner._id !== authUser._id && (
                <div className="absolute -top-1 -right-1 size-3 bg-cyan-400 rounded-full" />
              )}
            </div>

            {/* Status Info */}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-slate-100 font-medium text-sm truncate">
                  {status.owner._id === authUser._id ? "My status" : status.owner.fullName}
                </span>
                {!status.viewed && status.owner._id !== authUser._id && (
                  <span className="text-xs bg-cyan-500/20 text-cyan-300 px-2 py-0.5 rounded-full whitespace-nowrap">
                    New
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1 text-xs text-slate-500">
                <span>{new Date(status.createdAt).toLocaleString()}</span>
                {status.mediaType && (
                  <>
                    <span>•</span>
                    <ImagePlusIcon className="size-3" />
                  </>
                )}
              </div>
            </div>

            {/* Chevron */}
            <div className="text-slate-500 group-hover:text-cyan-400 transition-colors">
              <svg className="size-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </div>
          </button>
        ))}
      </div>
    </>
  );

  return (
    <main className="relative w-full max-w-2xl self-start mt-4 mx-3 rounded-2xl border border-slate-700/50 bg-slate-900/80 backdrop-blur-sm overflow-hidden">
      
      {/* Header */}
      <div className="bg-gradient-to-b from-slate-800/40 to-transparent p-6 border-b border-slate-700/50 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">Updates</h1>
          <p className="text-sm text-slate-500 mt-0.5">Share your moments (24-hour expiry)</p>
        </div>
        <div className="flex gap-2">
          <button 
            disabled={saving} 
            onClick={async () => {
              setSaving(true);
              if (await loadSettings()) setEditingPrivacy(true);
              setSaving(false);
            }} 
            aria-label="Status privacy" 
            title="Status privacy" 
            className="p-2.5 rounded-lg text-slate-400 hover:text-cyan-400 hover:bg-cyan-500/10 transition-all"
          >
            <LockIcon className="size-5" />
          </button>
          <button 
            onClick={() => setCreating(true)} 
            aria-label="Add status" 
            title="Add status" 
            className="p-2.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white transition-all"
          >
            <PlusIcon className="size-5" />
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="max-h-[calc(100vh-200px)] overflow-y-auto">
        {loading && (
          <div className="flex flex-col items-center justify-center py-16">
            <div className="size-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin mb-3" />
            <p className="text-slate-400">Loading updates...</p>
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-xl bg-red-500/10 border border-red-500/30 p-4 m-4 text-red-300 text-sm">
            {error}
            <button onClick={loadStatuses} className="ml-2 font-semibold hover:text-red-200 transition-colors">
              Retry
            </button>
          </div>
        )}

        {!loading && !error && !visibleStatuses.length && (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="size-16 bg-cyan-500/10 rounded-full flex items-center justify-center mb-4">
              <CircleDashedIcon className="size-8 text-cyan-400" />
            </div>
            <p className="text-slate-400 font-medium">No updates yet</p>
            <p className="text-slate-500 text-sm mt-1">Share a status to get started</p>
          </div>
        )}

        {!loading && !error && visibleStatuses.length > 0 && (
          <>
            {!!own.length && <StatusList items={own} title="My Updates" />}
            {!!others.length && <StatusList items={others} title="From Contacts" />}
          </>
        )}
      </div>

      {/* Privacy Settings Modal */}
      {editingPrivacy && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4">
          <div role="dialog" aria-modal="true" aria-label="Status privacy" className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700/50 p-6 text-slate-100">
            <h2 className="text-lg font-semibold mb-1">Status Privacy</h2>
            <p className="text-xs text-slate-400 mb-4">Changes apply to new updates only.</p>
            
            <div className="space-y-3">
              {[
                { value: "contacts", label: "My Contacts", desc: "Share with all contacts" },
                { value: "except", label: "My Contacts Except", desc: "Hide from selected contacts" },
                { value: "only", label: "Only Share With", desc: "Show to selected contacts" }
              ].map(({ value, label, desc }) => (
                <label 
                  key={value} 
                  className={`flex gap-3 p-3 rounded-lg border cursor-pointer transition-all ${
                    privacy.mode === value
                      ? "border-cyan-500/50 bg-cyan-500/10"
                      : "border-slate-700/50 hover:border-slate-700"
                  }`}
                >
                  <input 
                    type="radio" 
                    name="privacy" 
                    checked={privacy.mode === value} 
                    onChange={() => setPrivacy({ ...privacy, mode: value })}
                    className="mt-1"
                  />
                  <div>
                    <p className="font-medium text-sm">{label}</p>
                    <p className="text-xs text-slate-400">{desc}</p>
                  </div>
                </label>
              ))}
            </div>

            {privacy.mode !== "contacts" && (
              <div className="mt-4">
                <p className="text-sm font-medium mb-3">Select contacts</p>
                <div className="max-h-48 overflow-y-auto border border-slate-700/50 rounded-lg p-3 space-y-2">
                  {!contacts.length && <p className="text-sm text-slate-400">No contacts available.</p>}
                  {contacts.map((contact) => (
                    <label key={contact._id} className="flex items-center gap-2 p-2 rounded hover:bg-slate-800/50 cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={privacy.users.includes(contact._id)} 
                        onChange={(event) => setPrivacy({
                          ...privacy, 
                          users: event.target.checked 
                            ? [...privacy.users, contact._id] 
                            : privacy.users.filter((id) => id !== contact._id),
                        })}
                        className="rounded"
                      />
                      <span className="text-sm text-slate-200">{contact.fullName}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-3 mt-6">
              <button disabled={saving} onClick={() => setEditingPrivacy(false)} className="px-4 py-2 text-slate-300 hover:text-slate-100">Cancel</button>
              <button disabled={saving} onClick={savePrivacy} className="rounded-lg bg-cyan-600 hover:bg-cyan-500 px-4 py-2 disabled:opacity-50 transition-all">Save</button>
            </div>
          </div>
        </div>
      )}

      {/* Create Status Modal */}
      {creating && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4">
          <div role="dialog" aria-modal="true" aria-label="Create status" className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700/50 p-6 text-slate-100">
            <h2 className="text-lg font-semibold mb-4">Share an Update</h2>
            
            <textarea 
              value={text} 
              onChange={(event) => setText(event.target.value)} 
              maxLength={700} 
              rows={4}
              placeholder="Write your update…" 
              aria-label="Status text" 
              className="w-full rounded-lg bg-slate-800 border border-slate-700/50 p-3 outline-none focus:border-cyan-400/50 text-slate-100 resize-none mb-4"
            />
            
            <label className="block">
              <span className="text-sm text-cyan-400 cursor-pointer hover:text-cyan-300 transition-colors font-medium">
                📸 Add photo or video (up to 8 MB)
              </span>
              <input 
                type="file" 
                accept={TYPES.join(",")} 
                className="hidden"
                onChange={(event) => {
                  const chosen = event.target.files[0];
                  event.target.value = "";
                  if (!chosen) return;
                  if (!TYPES.includes(chosen.type) || chosen.size > MAX_FILE) {
                    return toast.error("Choose a supported photo or video up to 8 MB.");
                  }
                  setFile(chosen);
                }}
              />
            </label>
            
            {preview && (
              <div className="mt-4">
                {file.type.startsWith("video/") ? (
                  <video controls playsInline src={preview} className="max-h-48 mx-auto rounded-lg w-full object-cover" />
                ) : (
                  <img src={preview} alt="Selected status" className="max-h-48 mx-auto rounded-lg w-full object-cover" />
                )}
                <button 
                  onClick={() => setFile(null)} 
                  className="text-sm text-red-400 hover:text-red-300 mt-3 transition-colors"
                >
                  Remove media
                </button>
              </div>
            )}

            <div className="flex justify-end gap-3 mt-6">
              <button 
                disabled={saving} 
                onClick={() => { setCreating(false); setText(""); setFile(null); }} 
                className="px-4 py-2 text-slate-300 hover:text-slate-100"
              >
                Cancel
              </button>
              <button 
                disabled={saving} 
                onClick={create} 
                className="rounded-lg bg-cyan-600 hover:bg-cyan-500 px-4 py-2 disabled:opacity-50 transition-all"
              >
                {saving ? "Sharing..." : "Share"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Status Expiry Alert */}
      {selectedId && !selected && !loading && (
        <div role="alert" className="fixed bottom-20 left-4 right-4 z-[70] rounded-lg bg-slate-800 border border-slate-700/50 p-3 text-slate-100">
          This status is no longer available. 
          <button className="ml-2 font-semibold text-cyan-400 hover:text-cyan-300" onClick={() => setSelectedId(null)}>
            Close
          </button>
        </div>
      )}

      {/* Status Viewer Modal */}
      {selected && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 p-4">
          <div role="dialog" aria-modal="true" aria-label={`${selected.owner.fullName}'s status`} className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700/50 p-6 text-slate-100">
            
            {/* Status Header */}
            <div className="flex items-center gap-3 mb-4">
              <img src={selected.owner.profilePic || "/avatar.png"} alt="" className="size-10 rounded-full object-cover" />
              <div className="flex-1">
                <p className="font-semibold">{selected.owner.fullName}</p>
                <p className="text-xs text-slate-400">{new Date(selected.createdAt).toLocaleString()}</p>
              </div>
              {selected.owner._id === authUser._id && (
                <button 
                  onClick={remove} 
                  disabled={saving} 
                  aria-label="Delete status" 
                  className="p-2 text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg transition-all"
                >
                  <Trash2Icon className="size-5" />
                </button>
              )}
              <button 
                onClick={() => setSelectedId(null)} 
                aria-label="Close status" 
                className="p-2 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded-lg transition-all"
              >
                <XIcon className="size-5" />
              </button>
            </div>

            {/* Media */}
            <StatusMedia status={selected} />

            {/* Text */}
            {selected.text && (
              <p className="whitespace-pre-wrap break-words py-4 text-center text-slate-200">
                {selected.text}
              </p>
            )}

            <div className="border-t border-slate-700/50 pt-4 mt-4">
              {selected.owner._id === authUser._id ? (
                <div>
                  <h3 className="text-sm font-semibold mb-3">Viewed by {selected.viewers?.length || 0}</h3>
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {selected.viewers?.map((viewer) => (
                      <div key={viewer.user._id} className="flex items-center justify-between text-sm">
                        <span className="text-slate-300">{viewer.user.fullName}</span>
                        <span className="text-xs text-slate-500">
                          {new Date(viewer.viewedAt).toLocaleTimeString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div>
                  <p className="text-sm font-semibold mb-3">React or Reply</p>
                  <div className="flex justify-around mb-4 bg-slate-800/50 p-2 rounded-lg">
                    {reactions.map((emoji) => (
                      <button 
                        key={emoji} 
                        disabled={saving} 
                        onClick={() => respond(emoji, true)} 
                        aria-label={`React ${emoji}`} 
                        className="p-2 text-2xl hover:scale-125 transition-transform"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                  <form 
                    onSubmit={(event) => { event.preventDefault(); respond(reply, false); }} 
                    className="flex gap-2"
                  >
                    <input 
                      type="text"
                      value={reply} 
                      onChange={(event) => setReply(event.target.value)} 
                      maxLength={500}
                      placeholder="Reply in chat…" 
                      aria-label="Reply to status" 
                      className="min-w-0 flex-1 rounded-lg bg-slate-800 border border-slate-700/50 px-3 py-2 text-sm focus:border-cyan-400/50 outline-none"
                    />
                    <button 
                      disabled={saving || !reply.trim()} 
                      aria-label="Send reply" 
                      className="p-2 text-cyan-400 hover:text-cyan-300 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      <SendIcon className="size-5" />
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
