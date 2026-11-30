# Chatify 2.0 - Quick Reference Guide

## 🚀 Quick Start

```bash
# Start development server
cd frontend
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview
```

**Development Server**: https://localhost:5173/

---

## 🎨 Color Palette Quick Reference

| Color | Hex | Usage | Tailwind |
|-------|-----|-------|----------|
| Primary BG | #0B1220 | Main background | `bg-chatify-primary` |
| Secondary BG | #111F35 | Alternative background | `bg-chatify-secondary` |
| Card BG | #192A42 | Cards and containers | `bg-chatify-card` |
| Cyan (Primary Accent) | #00D4E8 | Active states, accents | `text-cyan-400`, `bg-cyan-500` |
| Purple (Secondary) | #9B7BFF | Gradient accents | `text-purple-400` |
| Success/Green | #22C55E | Online, positive actions | `text-green-500` |
| Danger/Red | #FF647C | Errors, missed calls | `text-red-400` |
| Primary Text | #F8FAFC | Main text | `text-chatify-primary` |
| Secondary Text | #94A3B8 | Descriptions | `text-chatify-secondary` |
| Border | #293A52 | Dividers | `border-chatify` |

---

## 📄 Pages Overview

### ChatPage (`src/pages/ChatPage.jsx`)
- Main messaging interface
- Sidebar with chat list
- Main chat panel
- Modern header with branding
- FAB for new chats
- Tab navigation (Chats/New Chat)

**Key Elements**:
- Header (lines 25-39)
- Search bar (lines 41-45)
- Tab navigation (lines 48-66)
- FAB button (lines 110-120)

### CallsPage (`src/pages/CallsPage.jsx`)
- Call history display
- Incoming/outgoing/missed calls
- Call duration
- Contact info

**Key Styling**:
- Incoming: Green down arrow
- Outgoing: Green up arrow
- Missed: Red icon

### UpdatesPage (`src/pages/UpdatesPage.jsx`)
- Status display and creation
- My Status section
- Status list with previews
- Full-screen status viewer

### ProfilePage (`src/pages/ProfilePage.jsx`)
- User profile and settings
- Account information
- Appearance settings
- Notification settings
- Logout with confirmation

**Sections**:
1. Profile header with avatar
2. Account info cards
3. Appearance options
4. Notification toggles
5. Additional settings
6. Logout button

### BottomNavigation (`src/components/BottomNavigation.jsx`)
- 4 navigation tabs
- Fixed at bottom
- Cyan active indicator
- Safe area padding

**Tabs**:
1. Chats (MessageCircle icon)
2. Updates (Image icon)
3. Calls (Phone icon)
4. Settings (Settings icon)

---

## 🧩 Key Components

### ChatsList
- Displays chat conversations
- Shows last message and timestamp
- Unread badges
- Online indicators
- Hover effects

```jsx
import ChatsList from '@/components/ChatsList';
<ChatsList chats={chats} />
```

### ContactList
- Friend discovery
- User search results
- Friend request flow
- Status badges

```jsx
import ContactList from '@/components/ContactList';
<ContactList users={users} />
```

### NotificationSettings
- Toggle switches for notifications
- Organized by type
- Icon-based layout

```jsx
import NotificationSettings from '@/components/NotificationSettings';
<NotificationSettings />
```

### NoChatsFound / NoConversationPlaceholder
- Empty state displays
- Helpful messages
- Call to action buttons

---

## 🎨 Common Class Patterns

### Backgrounds
```jsx
// Primary background
className="bg-chatify-primary"

// Card background
className="bg-chatify-card"

// Secondary background
className="bg-chatify-secondary"
```

### Text
```jsx
// Primary text
className="text-chatify-primary"

// Secondary text
className="text-chatify-secondary"

// Accent
className="text-cyan-400"
```

### Spacing
```jsx
// Standard padding
className="p-4"

// Responsive padding
className="p-3 md:p-4 lg:p-6"

// Safe area padding
className="px-safe py-safe"
```

### Borders & Dividers
```jsx
// Border
className="border border-chatify"

// Rounded corners
className="rounded-lg"

// Shadow
className="shadow-lg"
```

### Interactions
```jsx
// Hover effect
className="hover:bg-opacity-80 transition-opacity"

// Active state
className={active ? 'bg-cyan-500/20' : ''}

// Scale on click
className="active:scale-95 transition-transform"
```

---

## 🎬 Animation Classes

### Fade In
```jsx
className="animate-fadeIn"
// Or inline: "opacity-0 animation: fadeIn 300ms ease-in"
```

### Smooth Transition
```jsx
className="transition-all duration-200"
// 200ms, 300ms, 500ms common
```

### Scale
```jsx
// Hover scale
className="hover:scale-105 transition-transform"

// Click scale
className="active:scale-95"
```

### Hover Effects
```jsx
className="hover:bg-opacity-80 hover:shadow-lg transition-all"
```

---

## 🔧 State Management (Zustand)

### Common Stores

```javascript
// Chat store
import { useChatStore } from '@/stores/chatStore';
const { chats, messages, sendMessage } = useChatStore();

// Auth store
import { useAuthStore } from '@/stores/authStore';
const { user, logout } = useAuthStore();

// Theme store
import { useThemeStore } from '@/stores/themeStore';
const { theme, setTheme } = useThemeStore();

// Call store
import { useCallStore } from '@/stores/callStore';
const { calls, callHistory } = useCallStore();
```

---

## 🔗 Socket.io Events

### Common Emit Events
```javascript
// Send message
socket.emit('message:send', { text, recipientId });

// Update online status
socket.emit('user:online', userId);

// Start call
socket.emit('call:start', { calleeId });

// Accept call
socket.emit('call:accept', callId);
```

### Common Listen Events
```javascript
// Receive message
socket.on('message:received', (message) => {});

// User online
socket.on('user:online', (userId) => {});

// Call incoming
socket.on('call:incoming', (callData) => {});

// Call status
socket.on('call:status', (status) => {});
```

---

## 📱 Responsive Breakpoints

| Breakpoint | Width | Usage |
|-----------|-------|-------|
| Mobile (default) | < 640px | Phones |
| Tablet (sm:) | 640px+ | Small tablets |
| Medium (md:) | 768px+ | Tablets |
| Large (lg:) | 1024px+ | Desktops |
| XL (xl:) | 1280px+ | Large screens |

### Examples
```jsx
// Stack on mobile, side-by-side on tablet+
className="flex flex-col md:flex-row"

// Full width on mobile, constrained on desktop
className="w-full lg:w-2/3"

// Different text size per breakpoint
className="text-sm md:text-base lg:text-lg"
```

---

## 🎯 Icon Reference (Lucide React)

### Common Icons Used

| Icon | Import | Usage |
|------|--------|-------|
| MessageCircle | `MessageCircle` | Chat tab |
| Image | `Image` | Updates tab |
| Phone | `Phone` | Calls tab |
| Settings | `Settings` | Settings tab |
| Plus | `Plus` | New chat button |
| Search | `Search` | Search bar |
| Send | `Send` | Send message |
| Paperclip | `Paperclip` | Attachment |
| PhoneIncoming | `PhoneIncoming` | Incoming call |
| PhoneOutgoing | `PhoneOutgoing` | Outgoing call |
| PhoneMissed | `PhoneMissed` | Missed call |
| Heart | `Heart` | Like/reaction |
| Camera | `Camera` | Take photo |
| Edit | `Edit` | Edit action |
| Trash | `Trash` | Delete action |
| LogOut | `LogOut` | Logout |
| Moon | `Moon` | Dark theme |
| Sun | `Sun` | Light theme |
| Bell | `Bell` | Notifications |
| Lock | `Lock` | Security |

```jsx
import { MessageCircle, Plus, Search } from 'lucide-react';

<MessageCircle size={24} />
<Plus className="text-cyan-400" />
<Search strokeWidth={1.5} />
```

---

## 🔍 Common Debugging

### Console Errors
1. Check browser console (F12)
2. Check terminal for Vite errors
3. Verify imports are correct
4. Check Tailwind classes exist

### Build Errors
```bash
# Clear node_modules and reinstall
rm -rf node_modules
npm install

# Clear build cache
rm -rf dist

# Rebuild
npm run build
```

### Socket.io Connection Issues
1. Verify backend server is running
2. Check CORS configuration
3. Verify correct backend URL
4. Check firewall/network

### Styling Issues
1. Verify color class names
2. Check Tailwind config
3. Clear browser cache
4. Hard refresh (Ctrl+Shift+R)

---

## 📝 Adding New Features

### New Component
```jsx
// src/components/NewComponent.jsx
import React from 'react';
import { Icon } from 'lucide-react';

export default function NewComponent({ prop1, prop2 }) {
  return (
    <div className="bg-chatify-card p-4 rounded-lg">
      <Icon className="text-cyan-400" size={24} />
      {/* Content */}
    </div>
  );
}
```

### New Page
```jsx
// src/pages/NewPage.jsx
import React from 'react';
import BottomNavigation from '@/components/BottomNavigation';

export default function NewPage() {
  return (
    <div className="bg-chatify-primary min-h-screen pb-16">
      {/* Page content */}
      <BottomNavigation active="new-tab" />
    </div>
  );
}
```

### New Color
Add to `src/index.css`:
```css
:root {
  --chatify-new-color: 255 255 255;
}
```

Then use:
```jsx
className="text-[rgb(var(--chatify-new-color))]"
```

---

## 🚨 Important Notes

### DO ✅
- Use Tailwind utilities for styling
- Keep components small and focused
- Use custom hooks for logic
- Handle loading and error states
- Test on mobile devices

### DON'T ❌
- Use inline styles (use Tailwind)
- Create large components (break into smaller ones)
- Hardcode values (use constants/config)
- Skip error handling
- Forget mobile responsiveness

---

## 📚 Documentation Files

- **REDESIGN_SUMMARY.md** - Complete implementation summary
- **DESIGN_BEFORE_AFTER.md** - Detailed before/after comparison
- **IMPLEMENTATION_GUIDE.md** - Comprehensive technical guide
- **QUICK_REFERENCE.md** - This file!

---

## 🔗 Useful Links

- **Tailwind CSS**: https://tailwindcss.com/docs
- **Lucide Icons**: https://lucide.dev/
- **React**: https://react.dev/
- **Vite**: https://vitejs.dev/
- **Zustand**: https://github.com/pmndrs/zustand
- **Socket.io**: https://socket.io/docs/

---

## 📞 Support & Feedback

For issues, feature requests, or improvements:
1. Check documentation files first
2. Review existing code for similar patterns
3. Test on mobile and desktop
4. Verify backend integration
5. Submit detailed bug reports with steps to reproduce

---

**Last Updated**: 2024
**Version**: Chatify 2.0
**Status**: Production Ready ✅

