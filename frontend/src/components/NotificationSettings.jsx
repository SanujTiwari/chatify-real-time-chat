import { BellIcon, ChevronDownIcon } from "lucide-react";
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
  const status = permission === "unsupported" ? "Not supported in this browser"
    : permission === "denied" ? "Blocked in browser settings"
      : preferences?.enabled && endpoint ? "Enabled on this device" : "Not enabled on this device";
  return (
    <section className="border-t border-slate-700/50 pt-5">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-2 text-slate-200 [&::-webkit-details-marker]:hidden">
          <BellIcon className="size-4 text-cyan-400" />
          <h2 className="font-semibold">Notifications</h2>
          <ChevronDownIcon className="ml-auto size-4 transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-3 pt-3">
          <p className="text-xs text-slate-400">{status}</p>
          {permission === "denied" && <p className="text-xs text-amber-300">Allow notifications for Chatify in your browser or device settings, then return here.</p>}
          {permission === "unsupported" && <p className="text-xs text-slate-400">On a supported iPhone or iPad, use Share → Add to Home Screen and open Chatify from there.</p>}
          {preferences && (
            <>
              <button disabled={loading} onClick={() => preferences.enabled ? updatePreferences({ enabled: false }) : enable()}
                className="rounded-lg bg-cyan-500 px-3 py-2 text-sm font-medium text-[#020617] disabled:opacity-50">
                {preferences.enabled ? "Disable notifications" : "Enable notifications"}
              </button>
              {preferences.enabled && !endpoint && permission !== "unsupported" && (
                <button disabled={loading} onClick={enable} className="ml-2 rounded-lg border border-slate-600 px-3 py-2 text-sm text-slate-200 disabled:opacity-50">Enable on this device</button>
              )}
              <p className="text-xs text-slate-500">The main switch applies to your account on all devices.</p>
              <div className="space-y-2">
                {options.map(([key, label]) => (
                  <label key={key} className="flex items-center justify-between gap-3 rounded-lg bg-slate-700/30 px-3 py-2 text-sm text-slate-200">
                    <span>{label}</span>
                    <input type="checkbox" className="toggle toggle-sm toggle-info" checked={preferences[key]}
                      disabled={loading || !preferences.enabled} onChange={(event) => updatePreferences({ [key]: event.target.checked })} />
                  </label>
                ))}
              </div>
              <p className="text-xs text-slate-500">Sound and notification actions depend on your browser and device settings.</p>
            </>
          )}
          {installEvent && <button onClick={install} className="rounded-lg border border-slate-600 px-3 py-2 text-sm text-slate-200">Install Chatify</button>}
          {!installEvent && <p className="text-xs text-slate-500">To install on iPhone or iPad, use Safari’s Share → Add to Home Screen.</p>}
        </div>
      </details>
    </section>
  );
}
