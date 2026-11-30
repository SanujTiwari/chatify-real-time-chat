import { create } from "zustand";
import toast from "react-hot-toast";

export const THEME_STORAGE_KEY = "chatify-theme";
const isTheme = (value) => value === "light" || value === "dark";

const loadTheme = () => {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === null) return "dark";
    if (isTheme(saved)) return saved;
    console.warn("Ignoring invalid saved appearance preference.");
  } catch (error) {
    console.warn("Could not load appearance preference:", error);
  }
  return "dark";
};

export const useThemeStore = create((set) => ({
  theme: loadTheme(),
  setTheme: (theme) => {
    if (!isTheme(theme)) {
      console.error("Invalid appearance preference:", theme);
      return;
    }
    set({ theme });
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch (error) {
      console.error("Could not save appearance preference:", error);
      toast.error("Theme changed, but could not be saved on this device.");
    }
  },
  syncTheme: (value) => {
    if (value === null || isTheme(value)) set({ theme: value || "dark" });
    else console.warn("Ignoring invalid appearance preference from another tab.");
  },
}));
