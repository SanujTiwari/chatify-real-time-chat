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
      : preferences?.enabled && endpoint 
        ? "Enabled on this device" 
        : "Not enabled on this device";

  return (
    <section>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 p-3 rounded-lg hover:bg-slate-800/50 transition-colors [&::-webkit-details-marker]:hidden">
          <div className="p-2 bg-emerald-500/10 rounded-lg">
            <BellIcon className="size-4 text-emerald-400" />
          </div>
          <h2 className="font-semibold text-slate-200">Notifications</h2>
          <ChevronDownIcon className="ml-auto size-4 transition-transform group-open:rotate-180 text-slate-500" />
        </summary>

        <div className="space-y-4 pt-3 pl-3">
          {/* Status */}
          <div className={`text-sm px-3 py-2 rounded-lg ${
            permission === "denied" 
              ? "bg-amber-500/10 text-amber-300" 
              : permission === "unsupported"
                ? "bg-slate-700/50 text-slate-400"
                : "bg-cyan-500/10 text-cyan-300"
          }`}>
            {status}
          </div>

          {/* Warnings */}
          {permission === "denied" && (
            <p className="text-xs text-amber-300 bg-amber-500/10 px-3 py-2 rounded-lg">
              Allow notifications for Chatify in your browser or device settings.
            </p>
          )}

          {permission === "unsupported" && (
            <p className="text-xs text-slate-400 bg-slate-800/50 px-3 py-2 rounded-lg">
              On iPhone or iPad, use Share → Add to Home Screen to get notifications.
            </p>
          )}

          {/* Main Toggle */}
          {preferences && (
            <>
              <button 
                disabled={loading} 
                onClick={() => preferences.enabled ? updatePreferences({ enabled: false }) : enable()}
                className={`w-full rounded-lg px-4 py-2.5 text-sm font-medium transition-all duration-200 ${
                  preferences.enabled
                    ? "bg-red-600 hover:bg-red-700 text-white"
                    : "bg-cyan-600 hover:bg-cyan-500 text-white"
                } disabled:opacity-50`}
              >
                {preferences.enabled ? "Disable Notifications" : "Enable Notifications"}
              </button>

              {/* Device Specific */}
              {preferences.enabled && !endpoint && permission !== "unsupported" && (
                <button 
                  disabled={loading} 
                  onClick={enable} 
                  className="w-full rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800/50 transition-all disabled:opacity-50"
                >
                  Enable on this device
                </button>
              )}

              <p className="text-xs text-slate-500 px-3">Main toggle applies to your account across all devices.</p>

              {/* Individual Preferences */}
              <div className="space-y-2 bg-slate-800/30 rounded-lg p-3 border border-slate-700/30">
                {options.map(([key, label]) => (
                  <label 
                    key={key} 
                    className="flex items-center justify-between gap-3 p-2 rounded hover:bg-slate-800/50 cursor-pointer transition-colors group"
                  >
                    <span className="text-sm text-slate-300 group-hover:text-slate-200 transition-colors">
                      {label}
                    </span>
                    <input 
                      type="checkbox" 
                      checked={preferences[key]}
                      disabled={loading || !preferences.enabled}
                      onChange={(event) => updatePreferences({ [key]: event.target.checked })}
                      className="relative shrink-0 w-5 h-5 cursor-pointer appearance-none rounded bg-slate-700 checked:bg-cyan-600 border border-slate-600 transition-colors"
                      style={{
                        backgroundImage: "url(\"data:image/svg+xml,%3csvg viewBox='0 0 16 16' fill='white' xmlns='http://www.w3.org/2000/svg'%3e%3cpath d='M12.207 4.793a1 1 0 010 1.414l-5 5a1 1 0 01-1.414 0l-2-2a1 1 0 011.414-1.414L6.5 9.086l4.293-4.293a1 1 0 011.414 0z'/%3e%3c/svg%3e\")",
                        backgroundPosition: "center",
                        backgroundRepeat: "no-repeat",
                        backgroundSize: "100% 100%",
                      }}
                    />
                  </label>
                ))}
              </div>

              <p className="text-xs text-slate-500 px-3">Sound and notifications depend on your browser and device settings.</p>
            </>
          )}

          {/* App Install */}
          {installEvent && (
            <button 
              onClick={install} 
              className="w-full rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800/50 flex items-center justify-center gap-2 transition-all"
            >
              <SmartphoneIcon className="size-4" />
              Install Chatify App
            </button>
          )}
          
          {!installEvent && (
            <p className="text-xs text-slate-500 px-3">
              For iPhone: Use Safari's Share → Add to Home Screen.
            </p>
          )}
        </div>
      </details>
    </section>
  );
}
