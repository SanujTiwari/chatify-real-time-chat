import assert from "node:assert/strict";
import test from "node:test";

test("appearance persists on this device and synchronizes across tabs", async (t) => {
  const previous = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  t.after(() => {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  });

  const { useThemeStore, THEME_STORAGE_KEY } = await import("../src/store/useThemeStore.js?theme-test");
  assert.equal(useThemeStore.getState().theme, "dark");
  useThemeStore.getState().setTheme("light");
  assert.equal(values.get(THEME_STORAGE_KEY), "light");
  const reloaded = await import("../src/store/useThemeStore.js?theme-reload");
  assert.equal(reloaded.useThemeStore.getState().theme, "light");
  reloaded.useThemeStore.getState().syncTheme("dark");
  assert.equal(reloaded.useThemeStore.getState().theme, "dark");
  reloaded.useThemeStore.getState().syncTheme(null);
  assert.equal(reloaded.useThemeStore.getState().theme, "dark");

  const toast = (await import("react-hot-toast")).default;
  const notifications = [];
  t.mock.method(toast, "error", (message) => notifications.push(message));
  t.mock.method(console, "error", () => {});
  globalThis.localStorage.setItem = () => { throw new Error("Storage blocked"); };
  reloaded.useThemeStore.getState().setTheme("light");
  assert.equal(reloaded.useThemeStore.getState().theme, "light");
  assert.match(notifications[0], /could not be saved/i);
});
