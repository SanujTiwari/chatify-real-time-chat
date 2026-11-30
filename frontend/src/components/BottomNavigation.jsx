import { Link, useLocation } from "react-router";
import { createElement } from "react";
import { MessageCircleIcon, CircleDashedIcon, PhoneIcon, SettingsIcon } from "lucide-react";
import { useChatStore } from "../store/useChatStore";

const items = [
  { path: "/", label: "Chats", Icon: MessageCircleIcon },
  { path: "/updates", label: "Updates", Icon: CircleDashedIcon },
  { path: "/calls", label: "Calls", Icon: PhoneIcon },
  { path: "/profile", label: "Settings", Icon: SettingsIcon },
];

export default function BottomNavigation() {
  const { pathname } = useLocation();
  
  return (
    <nav 
      aria-label="Main navigation" 
      className="fixed bottom-0 inset-x-0 z-50 border-t border-slate-700/30 bg-slate-900/95 backdrop-blur-md pb-safe"
    >
      <div className="mx-auto flex max-w-lg justify-around">
        {items.map(({ path, label, Icon }) => {
          const active = pathname === path;
          const icon = createElement(Icon, { 
            className: `size-6 transition-all duration-300 ${active ? 'text-cyan-300' : 'text-slate-400'}` 
          });
          
          return (
            <Link 
              key={path} 
              to={path} 
              aria-label={label} 
              aria-current={active ? "page" : undefined}
              onClick={() => {
                if (path === "/") {
                  useChatStore.getState().setSelectedUser(null);
                  useChatStore.getState().setActiveTab("chats");
                }
              }}
              className={`group relative flex min-h-16 min-w-16 flex-col items-center justify-center px-3 text-xs font-medium transition-all duration-300 ${
                active 
                  ? "text-cyan-300" 
                  : "text-slate-400 hover:text-slate-300 focus-visible:text-cyan-300"
              }`}
            >
              {/* Active indicator background */}
              {active && (
                <div className="absolute inset-0 rounded-lg bg-cyan-500/5 -m-2" />
              )}
              
              {icon}
              
              <span 
                className={`transition-all duration-300 ease-out ${
                  active 
                    ? "opacity-100 mt-1" 
                    : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 mt-0"
                }`}
              >
                {label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
