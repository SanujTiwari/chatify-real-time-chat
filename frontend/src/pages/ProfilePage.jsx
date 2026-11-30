import { useState, useRef } from "react";
import { useNavigate } from "react-router";
import {
    ArrowLeftIcon, CameraIcon, CheckIcon, PencilIcon,
    UserIcon, MailIcon, FileTextIcon, XIcon, LogOutIcon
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
    const [isEditingBio, setIsEditingBio] = useState(false);
    const [fullName, setFullName] = useState(authUser?.fullName || "");
    const [bio, setBio] = useState(authUser?.bio || "");
    const [username, setUsername] = useState(authUser?.username || "");
    const [isEditingUsername, setIsEditingUsername] = useState(false);
    const [isUpdating, setIsUpdating] = useState(false);

    const fileInputRef = useRef(null);

    const handleImageUpload = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        e.target.value = "";
        if (!file.type.startsWith("image/")) return toast.error("Choose an image.");
        const reader = new FileReader();
        reader.readAsDataURL(file);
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

    const handleNameSave = async () => {
        if (!fullName.trim() || fullName === authUser?.fullName) {
            setIsEditingName(false);
            setFullName(authUser?.fullName || "");
            return;
        }
        setIsUpdating(true);
        await updateProfile({ fullName: fullName.trim() });
        setIsEditingName(false);
        setIsUpdating(false);
    };

    const handleBioSave = async () => {
        if (bio === authUser?.bio) {
            setIsEditingBio(false);
            return;
        }
        setIsUpdating(true);
        await updateProfile({ bio: bio.trim() });
        setIsEditingBio(false);
        setIsUpdating(false);
    };

    const handleUsernameSave = async () => {
        setIsUpdating(true);
        const saved = await updateProfile({ username });
        if (saved) setIsEditingUsername(false);
        setIsUpdating(false);
    };

    const currentProfilePic = authUser?.profilePic || "/avatar.png";
    const cropScale = cropSize ? Math.min(cropSize.width, cropSize.height) : 1;
    const cropWidth = cropSize ? cropSize.width / cropScale * zoom * 100 : 100;
    const cropHeight = cropSize ? cropSize.height / cropScale * zoom * 100 : 100;

    return (
        <div className="min-h-dvh-safe bg-slate-900 relative flex items-center justify-center p-4">
            {/* Background decorators */}
            <div className="absolute inset-0 bg-[linear-gradient(to_right,#4f4f4f2e_1px,transparent_1px),linear-gradient(to_bottom,#4f4f4f2e_1px,transparent_1px)] bg-[size:14px_24px]" />
            <div className="absolute top-0 -left-4 size-96 bg-pink-500 opacity-20 blur-[100px]" />
            <div className="absolute bottom-0 -right-4 size-96 bg-cyan-500 opacity-20 blur-[100px]" />

            <div className="relative w-full max-w-md">
                <div className="bg-slate-800/60 backdrop-blur-xl rounded-2xl border border-slate-700/50 overflow-hidden shadow-2xl">
                    {/* Header */}
                    <div className="bg-gradient-to-r from-cyan-500/20 to-pink-500/20 p-4 flex items-center gap-3 border-b border-slate-700/50">
                        <button
                            onClick={() => navigate("/")}
                            aria-label="Back to chats"
                            className="p-2 rounded-full hover:bg-slate-700/50 text-slate-300 hover:text-slate-100 transition-all"
                        >
                            <ArrowLeftIcon className="size-5" />
                        </button>
                        <h1 className="text-slate-100 font-semibold text-lg tracking-wide">Settings</h1>
                    </div>
                    {cropImage && (
                        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4">
                            <div role="dialog" aria-modal="true" aria-label="Crop profile photo"
                                className="w-full max-w-sm rounded-2xl bg-slate-800 p-5 text-slate-100">
                                <h2 className="font-semibold mb-4">Crop profile photo</h2>
                                <div className="relative w-full aspect-square overflow-hidden rounded-full bg-slate-950">
                                    <img src={cropImage.src} alt="Crop preview" className="absolute max-w-none"
                                        style={{ width: `${cropWidth}%`, height: `${cropHeight}%`,
                                            left: `${-(cropWidth - 100) * cropX / 100}%`,
                                            top: `${-(cropHeight - 100) * cropY / 100}%` }} />
                                </div>
                                {[["Zoom", zoom, setZoom, 1, 3, 0.01], ["Horizontal position", cropX, setCropX, 0, 100, 1],
                                    ["Vertical position", cropY, setCropY, 0, 100, 1]].map(([label, value, setter, min, max, step]) => (
                                    <label key={label} className="block text-sm mt-3">{label}
                                        <input className="w-full" type="range" min={min} max={max} step={step} value={value}
                                            onChange={(event) => setter(Number(event.target.value))} />
                                    </label>
                                ))}
                                <div className="flex justify-end gap-3 mt-4">
                                    <button disabled={isUpdating} onClick={() => setCropImage(null)} className="px-3 py-2 text-slate-300">Cancel</button>
                                    <button disabled={isUpdating} onClick={saveCrop} className="rounded-lg bg-cyan-600 px-4 py-2 disabled:opacity-50">Save</button>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Profile Picture */}
                    <div className="flex flex-col items-center pt-10 pb-6 px-6">
                        <h2 className="text-slate-200 font-semibold mb-4">Profile</h2>
                        <div className="relative group">
                            <div className="size-32 rounded-full overflow-hidden ring-4 ring-cyan-500/40 shadow-[0_0_30px_rgba(6,182,212,0.2)]">
                                <img src={currentProfilePic} alt="Profile" className="size-full object-cover" />
                            </div>
                            <button
                                onClick={() => fileInputRef.current.click()}
                                aria-label="Change profile photo"
                                className="absolute inset-0 rounded-full bg-black/50 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center transition-all duration-300 cursor-pointer"
                            >
                                <CameraIcon className="size-7 text-white mb-1" />
                                <span className="text-white text-xs font-medium">Change</span>
                            </button>
                            <button
                                onClick={() => fileInputRef.current.click()}
                                aria-label="Choose profile photo"
                                className="absolute bottom-1 right-1 bg-cyan-500 hover:bg-cyan-400 p-2 rounded-full shadow-lg transition-colors"
                            >
                                <CameraIcon className="size-4 text-white" />
                            </button>
                            <input type="file" accept="image/*" ref={fileInputRef} onChange={handleImageUpload} className="hidden" />
                        </div>
                        <p className="text-slate-400 text-xs mt-3">Tap the photo to change your profile picture</p>
                        <p className="text-slate-100 font-medium mt-2">{authUser?.fullName}</p>
                        {isUpdating && (
                            <div className="mt-2 flex items-center gap-2 text-cyan-400 text-xs">
                                <span className="inline-block size-3 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
                                Updating...
                            </div>
                        )}
                    </div>

                    <div className="mx-6 border-t border-slate-700/50" />

                    <div className="p-6 space-y-4">
                        <p className="text-xs text-slate-500 uppercase tracking-widest font-semibold mb-2">Account Info</p>

                        {/* Full Name */}
                        <div className="bg-slate-700/30 rounded-xl p-4 border border-slate-700/50">
                            <div className="flex items-start justify-between gap-3">
                                <div className="flex items-center gap-3 flex-1 min-w-0">
                                    <div className="p-2 bg-cyan-500/10 rounded-lg shrink-0">
                                        <UserIcon className="size-4 text-cyan-400" />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="text-xs text-slate-500 mb-1">Full Name</p>
                                        {isEditingName ? (
                                            <input
                                                type="text"
                                                value={fullName}
                                                autoFocus
                                                onChange={(e) => setFullName(e.target.value)}
                                                onKeyDown={(e) => {
                                                    if (e.key === "Enter") handleNameSave();
                                                    if (e.key === "Escape") { setIsEditingName(false); setFullName(authUser?.fullName || ""); }
                                                }}
                                                className="w-full bg-slate-800/60 border border-cyan-500/40 rounded-lg px-3 py-1.5 text-slate-100 text-sm outline-none focus:border-cyan-400 transition-all"
                                                maxLength={40}
                                            />
                                        ) : (
                                            <p className="text-slate-200 text-sm font-medium truncate">{authUser?.fullName}</p>
                                        )}
                                    </div>
                                </div>
                                <button
                                    onClick={() => isEditingName ? handleNameSave() : setIsEditingName(true)}
                                    disabled={isUpdating}
                                    className="p-2 rounded-lg text-slate-400 hover:text-cyan-400 hover:bg-cyan-400/10 transition-all disabled:opacity-50"
                                >
                                    {isEditingName ? <CheckIcon className="size-4 text-cyan-400" /> : <PencilIcon className="size-4" />}
                                </button>
                            </div>
                        </div>

                        <div className="bg-slate-700/30 rounded-xl p-4 border border-slate-700/50">
                            <div className="flex items-center gap-3">
                                <UserIcon className="size-4 text-cyan-400" />
                                <div className="flex-1 min-w-0">
                                    <p className="text-xs text-slate-500 mb-1">Unique username</p>
                                    {isEditingUsername ? (
                                        <input value={username} onChange={(e) => setUsername(e.target.value)}
                                            maxLength={30} placeholder="letters, numbers, underscores"
                                            className="w-full bg-slate-800 border border-cyan-500/40 rounded-lg px-3 py-1.5 text-slate-100 text-sm" />
                                    ) : (
                                        <p className="text-slate-200 text-sm">{authUser?.username ? `@${authUser.username}` : "Set a username"}</p>
                                    )}
                                </div>
                                <button onClick={() => isEditingUsername ? handleUsernameSave() : setIsEditingUsername(true)}
                                    disabled={isUpdating} title={isEditingUsername ? "Save username" : "Edit username"}
                                    className="p-2 text-slate-400 hover:text-cyan-400">
                                    {isEditingUsername ? <CheckIcon className="size-4" /> : <PencilIcon className="size-4" />}
                                </button>
                            </div>
                        </div>

                        {/* Email */}
                        <div className="bg-slate-700/30 rounded-xl p-4 border border-slate-700/50">
                            <div className="flex items-center gap-3">
                                <div className="p-2 bg-pink-500/10 rounded-lg">
                                    <MailIcon className="size-4 text-pink-400" />
                                </div>
                                <div>
                                    <p className="text-xs text-slate-500 mb-1">Email</p>
                                    <p className="text-slate-200 text-sm font-medium">{authUser?.email}</p>
                                </div>
                                <span className="ml-auto text-xs text-slate-500 bg-slate-700/50 px-2 py-1 rounded-full">Read-only</span>
                            </div>
                        </div>

                        {/* Bio */}
                        <div className="bg-slate-700/30 rounded-xl p-4 border border-slate-700/50">
                            <div className="flex items-start justify-between gap-3">
                                <div className="flex items-start gap-3 flex-1 min-w-0">
                                    <div className="p-2 bg-violet-500/10 rounded-lg shrink-0 mt-0.5">
                                        <FileTextIcon className="size-4 text-violet-400" />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="text-xs text-slate-500 mb-1">Bio</p>
                                        {isEditingBio ? (
                                            <>
                                                <textarea
                                                    value={bio}
                                                    autoFocus
                                                    onChange={(e) => setBio(e.target.value)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === "Escape") { setIsEditingBio(false); setBio(authUser?.bio || ""); }
                                                    }}
                                                    rows={3}
                                                    maxLength={150}
                                                    placeholder="Write something about yourself…"
                                                    className="w-full bg-slate-800/60 border border-violet-500/40 rounded-lg px-3 py-2 text-slate-100 text-sm outline-none focus:border-violet-400 transition-all resize-none"
                                                />
                                                <p className="text-right text-xs text-slate-500 mt-1">{bio.length}/150</p>
                                            </>
                                        ) : (
                                            <p className={`text-sm ${authUser?.bio ? "text-slate-200" : "text-slate-500 italic"}`}>
                                                {authUser?.bio || "Add a bio…"}
                                            </p>
                                        )}
                                    </div>
                                </div>
                                <button
                                    onClick={() => isEditingBio ? handleBioSave() : setIsEditingBio(true)}
                                    disabled={isUpdating}
                                    className="p-2 rounded-lg text-slate-400 hover:text-violet-400 hover:bg-violet-400/10 transition-all disabled:opacity-50"
                                >
                                    {isEditingBio ? <CheckIcon className="size-4 text-violet-400" /> : <PencilIcon className="size-4" />}
                                </button>
                            </div>
                        </div>

                        <fieldset className="space-y-3 border-t border-slate-700/50 pt-5">
                            <legend className="font-semibold text-slate-200">Appearance</legend>
                            <p className="text-xs text-slate-400">Choose a theme for this device.</p>
                            <div className="flex gap-3">
                                {["light", "dark"].map((option) => (
                                    <label key={option} className={`flex items-center gap-2 rounded-lg border px-4 py-2 text-sm capitalize cursor-pointer ${
                                        theme === option ? "border-cyan-500 text-cyan-400 bg-cyan-500/10" : "border-slate-600 text-slate-200"
                                    }`}>
                                        <input type="radio" name="appearance" value={option} checked={theme === option}
                                            onChange={() => setTheme(option)} />
                                        {option}
                                    </label>
                                ))}
                            </div>
                        </fieldset>

                        <NotificationSettings />

                        {/* Member since */}
                        <div className="text-center pt-2">
                            <p className="text-xs text-slate-600">
                                Member since{" "}
                                {authUser?.createdAt
                                    ? new Date(authUser.createdAt).toLocaleDateString("en-US", { month: "long", year: "numeric" })
                                    : "—"}
                            </p>
                        </div>
                        <button onClick={logout}
                            className="flex w-full items-center justify-center gap-2 rounded-lg bg-red-500/10 px-4 py-3 font-medium text-red-400 hover:bg-red-500/20 transition-colors">
                            <LogOutIcon className="size-5" />
                            Logout
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default ProfilePage;
