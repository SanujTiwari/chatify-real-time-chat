import { BellIcon, ChevronDownIcon, SmartphoneIcon } from "lucide-react";
import { usePushStore } from "../store/usePushStore";

const options = [
  ["messages", "Messages"],
  ["voiceCalls", "Voice calls"],
  ["videoCalls", "Video calls"],
  ["sound", "Notification sound"],
  ["privacy", "Hide notification content"],
];

export default function NotificationSettings() {
  const { preferences, permission, endpoint, loading, enable, updatePreferences, installEvent, install } = usePushStore();
  const status = permission === "unsupported"
    ? "Not supported in this browser"
    : permission === "denied"
      ? "Blocked in browser settings"
      : preferences?.enabled && endpoint ? "Enabled on this device" : "Not enabled on this device";

  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl bg-slate-800/50 p-3 hover:bg-slate-800 transition-colors [&::-webkit-details-marker]:hidden">
        <span className="rounded-lg bg-emerald-500/10 p-2"><BellIcon className="size-4 text-emerald-400" /></span>
        <span className="font-semibold text-slate-200">Notifications</span>
        <ChevronDownIcon className="ml-auto size-4 text-slate-500 transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-3 pt-4">
        <p className="rounded-lg bg-slate-800/50 px-3 py-2 text-sm text-slate-400">{status}</p>
        {permission === "denied" && <p className="text-xs text-amber-300">Allow notifications for Chatify in your browser or device settings.</p>}
        {permission === "unsupported" && <p className="text-xs text-slate-400">On iPhone or iPad, use Share → Add to Home Screen to get notifications.</p>}
        {preferences && (
          <>
            <button disabled={loading} onClick={() => preferences.enabled ? updatePreferences({ enabled: false }) : enable()}
              className={`w-full rounded-lg px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50 ${preferences.enabled ? "bg-red-600 hover:bg-red-700" : "bg-cyan-600 hover:bg-cyan-500"}`}>
              {preferences.enabled ? "Disable Notifications" : "Enable Notifications"}
            </button>
            {preferences.enabled && !endpoint && permission !== "unsupported" && (
              <button disabled={loading} onClick={enable} className="w-full rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-200 disabled:opacity-50">Enable on this device</button>
            )}
            <p className="text-xs text-slate-500">The main setting applies to your account across devices.</p>
            <div className="space-y-1 rounded-lg bg-slate-800/50 p-3">
              {options.map(([key, label]) => (
                <label key={key} className="flex cursor-pointer items-center justify-between gap-3 rounded p-2 text-sm text-slate-300">
                  {label}
                  <input type="checkbox" checked={Boolean(preferences[key])} disabled={loading || !preferences.enabled}
                    onChange={(event) => updatePreferences({ [key]: event.target.checked })}
                    className="size-4 accent-cyan-500 disabled:opacity-50" />
                </label>
              ))}
            </div>
          </>
        )}
        {installEvent && <button onClick={install} className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-200"><SmartphoneIcon className="size-4" />Install Chatify App</button>}
      </div>
    </details>
  );
}
