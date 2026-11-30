import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ImagePlusIcon, LockIcon, PlusIcon, SendIcon, Trash2Icon, XIcon } from "lucide-react";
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
    ? <video src={url} controls playsInline className="max-h-[45vh] max-w-full mx-auto" />
    : <img src={url} alt="Status" className="max-h-[45vh] max-w-full mx-auto object-contain" />;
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
        axiosInstance.get("/status/privacy"), axiosInstance.get("/messages/contacts"),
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
      toast.success("Status privacy saved for future updates.");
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
  const statusList = (items) => items.map((status) => (
    <button key={status._id} onClick={() => openStatus(status)}
      className="w-full flex items-center gap-3 p-3 rounded-xl text-left hover:bg-slate-700/70">
      <img src={status.owner.profilePic || "/avatar.png"} alt="" className={`size-12 rounded-full object-cover ring-2 ${status.viewed ? "ring-slate-500" : "ring-cyan-400"}`} />
      <span className="min-w-0 flex-1">
        <span className="block text-slate-100 font-medium truncate">{status.owner._id === authUser._id ? "My status" : status.owner.fullName}</span>
        <span className="block text-xs text-slate-400">{status.viewed ? "Viewed · " : status.owner._id !== authUser._id ? "New · " : ""}{new Date(status.createdAt).toLocaleString()}</span>
      </span>
      {status.mediaType && <ImagePlusIcon className="size-4 text-slate-400" />}
    </button>
  ));

  return (
    <main className="relative w-full max-w-2xl self-start mt-4 mx-3 rounded-2xl border border-slate-700 bg-slate-800/80 p-4 md:p-6">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-xl font-semibold text-slate-100">Updates</h1>
        <div className="flex gap-2">
          <button disabled={saving} onClick={async () => {
            setSaving(true);
            if (await loadSettings()) setEditingPrivacy(true);
            setSaving(false);
          }} aria-label="Status privacy" title="Status privacy" className="p-2 rounded-full text-slate-300 hover:bg-slate-700"><LockIcon /></button>
          <button onClick={() => setCreating(true)} aria-label="Add status" title="Add status" className="p-2 rounded-full bg-cyan-600 text-white"><PlusIcon /></button>
        </div>
      </div>
      <p className="text-xs text-slate-400 mb-3">Updates disappear after 24 hours.</p>
      {loading && <p className="text-slate-400">Loading statuses...</p>}
      {error && <p role="alert" className="text-red-300">{error} <button className="underline" onClick={loadStatuses}>Retry</button></p>}
      {!loading && !error && !visibleStatuses.length && <p className="text-slate-400">No updates yet. Share a status with your contacts.</p>}
      {!!own.length && <><h2 className="text-sm text-slate-400 mt-4">My updates</h2>{statusList(own)}</>}
      {!!others.length && <><h2 className="text-sm text-slate-400 mt-4">Contacts</h2>{statusList(others)}</>}

      {editingPrivacy && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4">
          <div role="dialog" aria-modal="true" aria-label="Status privacy" className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-2xl bg-slate-800 p-5 text-slate-100">
            <h2 className="text-lg font-semibold">Status privacy</h2>
            <p className="text-xs text-slate-400 mt-1">Changes apply to new updates only.</p>
            {[["contacts", "My Contacts"], ["except", "My Contacts Except"], ["only", "Only Share With"]].map(([value, label]) => (
              <label key={value} className="flex gap-2 items-center py-2">
                <input type="radio" name="privacy" checked={privacy.mode === value} onChange={() => setPrivacy({ ...privacy, mode: value })} />{label}
              </label>
            ))}
            {privacy.mode !== "contacts" && (
              <div className="max-h-48 overflow-y-auto border border-slate-700 rounded-lg p-2">
                {!contacts.length && <p className="text-sm text-slate-400">No contacts available.</p>}
                {contacts.map((contact) => (
                  <label key={contact._id} className="flex items-center gap-2 py-2">
                    <input type="checkbox" checked={privacy.users.includes(contact._id)} onChange={(event) => setPrivacy({
                      ...privacy, users: event.target.checked ? [...privacy.users, contact._id] : privacy.users.filter((id) => id !== contact._id),
                    })} />{contact.fullName}
                  </label>
                ))}
              </div>
            )}
            <div className="flex justify-end gap-3 mt-4">
              <button disabled={saving} onClick={() => setEditingPrivacy(false)} className="px-3 py-2">Cancel</button>
              <button disabled={saving} onClick={savePrivacy} className="rounded-lg bg-cyan-600 px-4 py-2 disabled:opacity-50">Save</button>
            </div>
          </div>
        </div>
      )}

      {creating && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4">
          <div role="dialog" aria-modal="true" aria-label="Create status" className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-2xl bg-slate-800 p-5 text-slate-100">
            <h2 className="text-lg font-semibold">New status</h2>
            <textarea value={text} onChange={(event) => setText(event.target.value)} maxLength={700} rows={3}
              placeholder="Write an update or a caption..." aria-label="Status text" className="w-full mt-3 rounded-lg bg-slate-900 p-3 outline-none" />
            <label className="mt-3 block text-sm text-cyan-300 cursor-pointer">Choose photo or video (up to 8 MB)
              <input type="file" accept={TYPES.join(",")} className="block w-full text-xs text-slate-400 mt-2"
                onChange={(event) => {
                  const chosen = event.target.files[0];
                  event.target.value = "";
                  if (!chosen) return;
                  if (!TYPES.includes(chosen.type) || chosen.size > MAX_FILE) return toast.error("Choose a supported photo or video up to 8 MB.");
                  setFile(chosen);
                }} />
            </label>
            {preview && <div className="mt-3">
              {file.type.startsWith("video/") ? <video controls playsInline src={preview} className="max-h-48 mx-auto" /> : <img src={preview} alt="Selected status" className="max-h-48 mx-auto" />}
              <button onClick={() => setFile(null)} className="text-sm text-red-300 mt-2">Remove media</button>
            </div>}
            <div className="flex justify-end gap-3 mt-4">
              <button disabled={saving} onClick={() => { setCreating(false); setText(""); setFile(null); }} className="px-3 py-2">Cancel</button>
              <button disabled={saving} onClick={create} className="rounded-lg bg-cyan-600 px-4 py-2 disabled:opacity-50">{saving ? "Sharing..." : "Share"}</button>
            </div>
          </div>
        </div>
      )}

      {selectedId && !selected && !loading && (
        <div role="alert" className="fixed bottom-20 left-4 right-4 z-[70] rounded-lg bg-slate-700 p-3 text-slate-100">
          This status is no longer available. <button className="underline" onClick={() => setSelectedId(null)}>Close</button>
        </div>
      )}
      {selected && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4">
          <div role="dialog" aria-modal="true" aria-label={`${selected.owner.fullName}'s status`} className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl bg-slate-900 p-4 text-slate-100">
            <div className="flex items-center gap-3 mb-4">
              <img src={selected.owner.profilePic || "/avatar.png"} alt="" className="size-10 rounded-full object-cover" />
              <div className="flex-1"><p className="font-semibold">{selected.owner.fullName}</p><p className="text-xs text-slate-400">{new Date(selected.createdAt).toLocaleString()}</p></div>
              {selected.owner._id === authUser._id && <button onClick={remove} disabled={saving} aria-label="Delete status" className="p-2 text-red-400"><Trash2Icon /></button>}
              <button onClick={() => setSelectedId(null)} aria-label="Close status" className="p-2"><XIcon /></button>
            </div>
            <StatusMedia status={selected} />
            {selected.text && <p className="whitespace-pre-wrap break-words py-4 text-center">{selected.text}</p>}
            {selected.owner._id === authUser._id ? (
              <div className="border-t border-slate-700 pt-3">
                <h3 className="text-sm font-semibold">Viewed by {selected.viewers?.length || 0}</h3>
                {selected.viewers?.map((viewer) => <p key={viewer.user._id} className="text-sm text-slate-300 py-1">{viewer.user.fullName} · {new Date(viewer.viewedAt).toLocaleString()}</p>)}
              </div>
            ) : (
              <div className="border-t border-slate-700 pt-3">
                <div className="flex justify-around mb-3">
                  {reactions.map((emoji) => <button key={emoji} disabled={saving} onClick={() => respond(emoji, true)} aria-label={`React ${emoji}`} className="p-2 text-xl">{emoji}</button>)}
                </div>
                <form onSubmit={(event) => { event.preventDefault(); respond(reply, false); }} className="flex gap-2">
                  <input value={reply} onChange={(event) => setReply(event.target.value)} maxLength={500}
                    placeholder="Reply in chat..." aria-label="Reply to status" className="min-w-0 flex-1 rounded-lg bg-slate-800 px-3 py-2" />
                  <button disabled={saving || !reply.trim()} aria-label="Send reply" className="p-2 text-cyan-400 disabled:opacity-50"><SendIcon /></button>
                </form>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
