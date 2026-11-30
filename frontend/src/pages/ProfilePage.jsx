import { createElement, useState, useRef } from "react";
import { useNavigate } from "react-router";
import {
    ArrowLeftIcon, BellIcon, CameraIcon, CheckIcon, FileTextIcon, InfoIcon,
    LogOutIcon, MailIcon, MoonIcon, PaletteIcon, PencilIcon, SunIcon, UserIcon,
} from "lucide-react";
import { useAuthStore } from "../store/useAuthStore";
import { useThemeStore } from "../store/useThemeStore";
import NotificationSettings from "../components/NotificationSettings";
import toast from "react-hot-toast";

function ProfilePage() {
    const { authUser, updateProfile, logout } = useAuthStore();
    const { theme, setTheme } = useThemeStore();
    const navigate = useNavigate();
    const [cropImage, setCropImage] = useState(null);
    const [cropSize, setCropSize] = useState(null);
    const [zoom, setZoom] = useState(1);
    const [cropX, setCropX] = useState(50);
    const [cropY, setCropY] = useState(50);
    const [isEditingName, setIsEditingName] = useState(false);
    const [isEditingUsername, setIsEditingUsername] = useState(false);
    const [isEditingBio, setIsEditingBio] = useState(false);
    const [fullName, setFullName] = useState(authUser?.fullName || "");
    const [username, setUsername] = useState(authUser?.username || "");
    const [bio, setBio] = useState(authUser?.bio || "");
    const [isUpdating, setIsUpdating] = useState(false);
    const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
    const fileInputRef = useRef(null);

    const handleImageUpload = (event) => {
        const file = event.target.files[0];
        if (!file) return;
        event.target.value = "";
        if (!file.type.startsWith("image/")) return toast.error("Choose an image.");
        const reader = new FileReader();
        reader.onerror = () => toast.error("Could not read the image.");
        reader.onload = () => {
            const image = new Image();
            image.onerror = () => toast.error("Could not open the image.");
            image.onload = () => {
                setCropSize({ width: image.naturalWidth, height: image.naturalHeight });
                setZoom(1);
                setCropX(50);
                setCropY(50);
                setCropImage(image);
            };
            image.src = reader.result;
        };
        reader.readAsDataURL(file);
    };

    const saveCrop = async () => {
        if (!cropImage || !cropSize) return;
        const side = Math.min(cropSize.width, cropSize.height) / zoom;
        const canvas = document.createElement("canvas");
        canvas.width = 512;
        canvas.height = 512;
        const context = canvas.getContext("2d");
        if (!context) return toast.error("Could not crop the image in this browser.");
        context.drawImage(cropImage, (cropSize.width - side) * cropX / 100,
            (cropSize.height - side) * cropY / 100, side, side, 0, 0, 512, 512);
        setIsUpdating(true);
        const saved = await updateProfile({ profilePic: canvas.toDataURL("image/jpeg", 0.9) });
        setIsUpdating(false);
        if (saved) setCropImage(null);
    };

    const saveField = async (field, value, stopEditing) => {
        const trimmed = value.trim();
        if (field === "fullName" && !trimmed) {
            toast.error("Full name cannot be empty.");
            return;
        }
        if (trimmed === (authUser?.[field] || "")) {
            stopEditing(false);
            return;
        }
        setIsUpdating(true);
        const saved = await updateProfile({ [field]: trimmed });
        setIsUpdating(false);
        if (saved) stopEditing(false);
    };

    const cropScale = cropSize ? Math.min(cropSize.width, cropSize.height) : 1;
    const cropWidth = cropSize ? cropSize.width / cropScale * zoom * 100 : 100;
    const cropHeight = cropSize ? cropSize.height / cropScale * zoom * 100 : 100;
    const fields = [
        { key: "fullName", label: "Full name", Icon: UserIcon, color: "text-cyan-400 bg-cyan-500/10", value: fullName, setValue: setFullName, editing: isEditingName, setEditing: setIsEditingName, maxLength: 40 },
        { key: "username", label: "Username", Icon: UserIcon, color: "text-slate-400 bg-slate-700/30", value: username, setValue: setUsername, editing: isEditingUsername, setEditing: setIsEditingUsername, maxLength: 30 },
        { key: "email", label: "Email", Icon: MailIcon, color: "text-pink-400 bg-pink-500/10" },
        { key: "bio", label: "Bio", Icon: FileTextIcon, color: "text-violet-400 bg-violet-500/10", value: bio, setValue: setBio, editing: isEditingBio, setEditing: setIsEditingBio, maxLength: 150 },
    ];

    return (
        <>
            <main className="relative flex h-[calc(100dvh-5rem-env(safe-area-inset-bottom))] max-h-[800px] w-full max-w-[400px] flex-col overflow-hidden rounded-2xl border border-slate-700/50 bg-slate-900/95 shadow-xl md:h-[calc(100dvh-9rem-env(safe-area-inset-bottom))]">
                <header className="flex shrink-0 items-center gap-4 border-b border-slate-700/50 bg-gradient-to-r from-cyan-500/10 via-slate-800 to-slate-900 p-6">
                    <button onClick={() => navigate("/")} aria-label="Back to chats" className="rounded-full p-2 text-slate-300 hover:bg-slate-700/50">
                        <ArrowLeftIcon className="size-5" />
                    </button>
                    <div>
                        <h1 className="text-2xl font-bold text-slate-100">Settings</h1>
                        <p className="mt-0.5 text-xs text-slate-500">Manage your profile &amp; preferences</p>
                    </div>
                </header>

                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                    <section className="flex flex-col items-center border-b border-slate-700/50 px-6 pb-6 pt-8">
                        <div className="relative mb-4">
                            <div className="size-28 overflow-hidden rounded-full ring-4 ring-cyan-500/40">
                                <img src={authUser?.profilePic || "/avatar.png"} alt="Your profile" className="size-full object-cover" />
                            </div>
                            <button onClick={() => fileInputRef.current?.click()} aria-label="Change profile photo"
                                className="absolute bottom-1 right-0 rounded-full bg-cyan-500 p-2.5 text-white shadow-lg hover:bg-cyan-600">
                                <CameraIcon className="size-4" />
                            </button>
                            <input type="file" accept="image/*" ref={fileInputRef} onChange={handleImageUpload} className="hidden" />
                        </div>
                        <h2 className="text-lg font-semibold text-slate-100">{authUser?.fullName}</h2>
                        <p className="text-sm text-slate-500">{authUser?.username ? `@${authUser.username}` : "Set a username"}</p>
                    </section>

                    <section className="space-y-4 border-b border-slate-700/50 p-6">
                        <h2 className="text-xs font-semibold uppercase tracking-widest text-slate-400">Account information</h2>
                        {fields.map(({ key, label, Icon, color, value, setValue, editing, setEditing, maxLength }) => (
                            <div key={key} className="flex items-center gap-3 rounded-xl border border-slate-700/30 bg-slate-800/50 p-4">
                                <span className={`shrink-0 rounded-lg p-2 ${color}`}>{createElement(Icon, { className: "size-4" })}</span>
                                <div className="min-w-0 flex-1">
                                    <p className="mb-1 text-xs uppercase text-slate-500">{label}</p>
                                    {editing ? (
                                        key === "bio" ? (
                                            <textarea aria-label={label} autoFocus rows={3} maxLength={maxLength} value={value}
                                                onChange={(event) => setValue(event.target.value)}
                                                onKeyDown={(event) => { if (event.key === "Escape") { setValue(authUser?.[key] || ""); setEditing(false); } }}
                                                className="w-full resize-none rounded-lg border border-cyan-500/40 bg-slate-800 px-2 py-1 text-sm text-slate-100" />
                                        ) : (
                                            <input aria-label={label} autoFocus maxLength={maxLength} value={value}
                                                onChange={(event) => setValue(event.target.value)}
                                                onKeyDown={(event) => {
                                                    if (event.key === "Enter") saveField(key, value, setEditing);
                                                    if (event.key === "Escape") { setValue(authUser?.[key] || ""); setEditing(false); }
                                                }}
                                                className="w-full rounded-lg border border-cyan-500/40 bg-slate-800 px-2 py-1 text-sm text-slate-100" />
                                        )
                                    ) : (
                                        <p className="break-words text-sm font-medium text-slate-200">
                                            {key === "username" ? (authUser?.username ? `@${authUser.username}` : "Set a username") : authUser?.[key] || (key === "bio" ? "Add a bio..." : "—")}
                                        </p>
                                    )}
                                </div>
                                {key === "email" ? <span className="shrink-0 rounded-full bg-slate-700/50 px-2 py-1 text-xs text-slate-500">Read-only</span> : (
                                    <button disabled={isUpdating} aria-label={`${editing ? "Save" : "Edit"} ${label}`}
                                        onClick={() => editing ? saveField(key, value, setEditing) : setEditing(true)}
                                        className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-slate-700/50 hover:text-cyan-400 disabled:opacity-50">
                                        {editing ? <CheckIcon className="size-4" /> : <PencilIcon className="size-4" />}
                                    </button>
                                )}
                            </div>
                        ))}
                    </section>

                    <section className="space-y-4 border-b border-slate-700/50 p-6">
                        <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-slate-400">
                            <span className="rounded-lg bg-cyan-500/10 p-1.5"><PaletteIcon className="size-4 text-cyan-400" /></span>Appearance
                        </h2>
                        <p className="text-xs text-slate-500">Choose a theme for this device.</p>
                        <div className="flex gap-3">
                            {[{ value: "dark", label: "Dark", Icon: MoonIcon }, { value: "light", label: "Light", Icon: SunIcon }].map(({ value, label, Icon }) => (
                                <label key={value} className={`relative flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 py-3 text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-cyan-400 ${theme === value ? "border-cyan-500/50 bg-cyan-500/10 text-cyan-400" : "border-slate-700/50 text-slate-400"}`}>
                                    <input type="radio" name="appearance" value={value} checked={theme === value} onChange={() => setTheme(value)} className="sr-only" />
                                    {createElement(Icon, { className: "size-4 text-amber-400" })}{label}
                                </label>
                            ))}
                        </div>
                    </section>

                    <section className="space-y-4 border-b border-slate-700/50 p-6">
                        <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-slate-400">
                            <span className="rounded-lg bg-emerald-500/10 p-1.5"><BellIcon className="size-4 text-emerald-400" /></span>Notifications
                        </h2>
                        <NotificationSettings />
                    </section>
                    <section className="space-y-4 border-b border-slate-700/50 p-6">
                        <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-slate-400">
                            <span className="rounded-lg bg-blue-500/10 p-1.5"><InfoIcon className="size-4 text-blue-400" /></span>About Chatify
                        </h2>
                        <div className="space-y-2 text-sm">
                            <div className="flex justify-between gap-3"><span className="text-slate-400">Version</span><span className="font-medium text-slate-200">2.0.0</span></div>
                            <div className="flex justify-between gap-3"><span className="text-slate-400">Member since</span><span className="font-medium text-slate-200">{authUser?.createdAt ? new Date(authUser.createdAt).toLocaleDateString("en-US", { month: "short", year: "numeric" }) : "—"}</span></div>
                        </div>
                    </section>
                    <div className="p-6">
                        <button onClick={() => setShowLogoutConfirm(true)} className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-500/10 px-4 py-3 font-medium text-red-400 hover:bg-red-500/20">
                            <LogOutIcon className="size-5" />Logout
                        </button>
                    </div>
                </div>
            </main>

            {cropImage && (
                <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4">
                    <div role="dialog" aria-modal="true" aria-label="Crop profile photo" className="w-full max-w-sm rounded-2xl bg-slate-800 p-5 text-slate-100">
                        <h2 className="mb-4 font-semibold">Crop profile photo</h2>
                        <div className="relative aspect-square w-full overflow-hidden rounded-full bg-slate-950">
                            <img src={cropImage.src} alt="Crop preview" className="absolute max-w-none"
                                style={{ width: `${cropWidth}%`, height: `${cropHeight}%`, left: `${-(cropWidth - 100) * cropX / 100}%`, top: `${-(cropHeight - 100) * cropY / 100}%` }} />
                        </div>
                        {[["Zoom", zoom, setZoom, 1, 3, 0.01], ["Horizontal", cropX, setCropX, 0, 100, 1], ["Vertical", cropY, setCropY, 0, 100, 1]].map(([label, value, setter, min, max, step]) => (
                            <label key={label} className="mt-3 block text-sm">{label}<input className="w-full" type="range" min={min} max={max} step={step} value={value} onChange={(event) => setter(Number(event.target.value))} /></label>
                        ))}
                        <div className="mt-4 flex justify-end gap-3">
                            <button disabled={isUpdating} onClick={() => setCropImage(null)} className="px-3 py-2 text-slate-300">Cancel</button>
                            <button disabled={isUpdating} onClick={saveCrop} className="rounded-lg bg-cyan-600 px-4 py-2 font-medium text-white disabled:opacity-50">Save</button>
                        </div>
                    </div>
                </div>
            )}
            {showLogoutConfirm && (
                <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4">
                    <div role="dialog" aria-modal="true" aria-label="Confirm logout" className="w-full max-w-sm rounded-2xl bg-slate-800 p-6 text-slate-100">
                        <h2 className="mb-2 text-lg font-semibold">Logout from Chatify?</h2>
                        <p className="mb-6 text-sm text-slate-400">You'll need to sign in again to access your chats.</p>
                        <div className="flex justify-end gap-3">
                            <button onClick={() => setShowLogoutConfirm(false)} className="px-4 py-2 text-slate-300">Cancel</button>
                            <button onClick={() => { setShowLogoutConfirm(false); logout(); }} className="rounded-lg bg-red-600 px-4 py-2 font-medium text-white hover:bg-red-700">Logout</button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}

export default ProfilePage;
