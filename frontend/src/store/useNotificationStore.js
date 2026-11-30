import { create } from "zustand";

export const useNotificationStore = create((set) => ({
  // Notification counts
  friendRequestCount: 0,
  messageCount: 0,
  statusUpdateCount: 0,
  
  // Notifications list
  friendRequests: [],
  
  // Notification preferences
  preferences: {
    enabled: false,
    messages: true,
    friendRequests: true,
    statusUpdates: true,
    sound: true,
    hideContent: false,
  },

  // Actions
  addFriendRequestNotification: (friendRequest) =>
    set((state) => ({
      friendRequests: [friendRequest, ...state.friendRequests],
      friendRequestCount: state.friendRequestCount + 1,
    })),

  removeFriendRequestNotification: (friendId) =>
    set((state) => ({
      friendRequests: state.friendRequests.filter((req) => req.id !== friendId),
      friendRequestCount: Math.max(0, state.friendRequestCount - 1),
    })),

  clearFriendRequestCount: () =>
    set({
      friendRequestCount: 0,
    }),

  setNotificationPreferences: (newPreferences) =>
    set((state) => ({
      preferences: { ...state.preferences, ...newPreferences },
    })),

  incrementMessageCount: () =>
    set((state) => ({
      messageCount: state.messageCount + 1,
    })),

  clearMessageCount: () =>
    set({
      messageCount: 0,
    }),

  incrementStatusUpdateCount: () =>
    set((state) => ({
      statusUpdateCount: state.statusUpdateCount + 1,
    })),

  clearStatusUpdateCount: () =>
    set({
      statusUpdateCount: 0,
    }),

  getTotalNotifications: () => {
    // This should be called as a computed value
    return 0; // Will be computed in component
  },
}));
