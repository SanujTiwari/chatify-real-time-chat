import { PaletteIcon } from "lucide-react";
import { THEMES } from "./chatThemes";
import toast from "react-hot-toast";

/**
 * ThemePicker — a small popover with colour swatches.
 * Props:
 *  - open: boolean
 *  - onToggle: () => void — toggles the popover
 *  - currentTheme: string  — the active theme id
 *  - onSelect: (themeId) => void
 */
function ThemePicker({ open, onToggle, currentTheme, onSelect, onWallpaper }) {
    const uploadWallpaper = (event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 3 * 1024 * 1024) {
            toast.error("Choose a PNG, JPEG or WebP under 3 MB");
            return;
        }
        const reader = new FileReader();
        reader.onload = () => onWallpaper(reader.result);
        reader.onerror = () => toast.error("Could not read wallpaper");
        reader.readAsDataURL(file);
    };
    return (
        <div className="relative">
            <button
                onClick={onToggle}
                title="Change chat theme"
                className={`p-2 rounded-full transition-all ${open
                        ? "bg-slate-600 text-white"
                        : "text-slate-400 hover:text-slate-200 hover:bg-slate-700/50"
                    }`}
            >
                <PaletteIcon className="size-5" />
            </button>

            {open && (
                <>
                    {/* Backdrop to close on outside click */}
                    <div className="fixed inset-0 z-10" onClick={onToggle} />

                    {/* Popover */}
                    <div className="absolute right-0 top-11 z-20 bg-slate-800 border border-slate-700/60 rounded-2xl p-4 shadow-2xl w-64 animate-fade-in">
                        <p className="text-xs text-slate-400 font-semibold uppercase tracking-widest mb-3">
                            Chat Theme
                        </p>
                        <div className="grid grid-cols-3 gap-3">
                            {THEMES.map((t) => (
                                <button
                                    key={t.id}
                                    onClick={() => { onSelect(t.id); onToggle(); }}
                                    className={`flex flex-col items-center gap-1.5 p-2 rounded-xl transition-all ${currentTheme === t.id
                                            ? "bg-slate-700 ring-2 ring-white/30"
                                            : "hover:bg-slate-700/50"
                                        }`}
                                >
                                    {/* Swatch */}
                                    <span
                                        className="size-8 rounded-full shadow-lg ring-2 ring-white/10"
                                        style={{ background: t.preview }}
                                    />
                                    <span className="text-slate-300 text-[10px] font-medium">{t.label}</span>
                                </button>
                            ))}
                        </div>
                        <label className="block mt-4 text-sm text-cyan-400 cursor-pointer">
                            Upload shared wallpaper
                            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={uploadWallpaper} className="hidden" />
                        </label>
                        <button onClick={() => onWallpaper("")} className="mt-2 text-sm text-slate-300">Remove wallpaper</button>
                    </div>

                    <style>{`
            @keyframes fade-in {
              from { opacity: 0; transform: translateY(-6px) scale(0.97); }
              to   { opacity: 1; transform: translateY(0) scale(1); }
            }
            .animate-fade-in { animation: fade-in 0.18s ease both; }
          `}</style>
                </>
            )}
        </div>
    );
}

export default ThemePicker;
