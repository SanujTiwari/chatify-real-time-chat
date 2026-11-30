import { create } from "zustand";
import { axiosInstance } from "../lib/axios";
import toast from "react-hot-toast";
import { useAuthStore } from "./useAuthStore";

export const useChatStore = create((set, get) => ({
  allContacts: [],
  chats: [],
  messages: [],
  activeTab: "chats",
  selectedUser: null,
  isUsersLoading: false,
  isMessagesLoading: false,
  chatTheme: "cyan",
  chatWallpaper: "",
  typingUsers: {},
  ownerId: null,
  selectionVersion: 0,
  deletedMessageIds: [],
  receipts: {},
  chatVisible: false,

  resetForUser: (ownerId) => {
    if (get().ownerId === ownerId) return;
    set((state) => ({ ownerId, allContacts: [], chats: [], messages: [], selectedUser: null, typingUsers: {}, chatTheme: "cyan", chatWallpaper: "", deletedMessageIds: [], receipts: {}, chatVisible: false, selectionVersion: state.selectionVersion + 1 }));
  },

  acknowledgeMessages: async (ids, read) => {
    try {
      for (let i = 0; i < ids.length; i += 100) {
        await axiosInstance.post("/messages/receipts", { ids: ids.slice(i, i + 100), read });
      }
    } catch (error) {
      console.error("Could not update message receipts:", error);
      toast.error("Could not update message receipts. They will retry when you reconnect.");
    }
  },
  syncDelivery: async () => {
    try {
      const { data } = await axiosInstance.get("/messages/receipts/pending");
      await get().acknowledgeMessages(data.map((message) => message._id), false);
      get().markOpenChatRead();
    } catch (error) {
      console.error("Could not sync message receipts:", error);
      toast.error("Could not sync message receipts.");
    }
  },
  markOpenChatRead: () => {
    const { chatVisible, messages, selectedUser } = get();
    const userId = useAuthStore.getState().authUser?._id;
    if (!chatVisible || document.hidden || !selectedUser || !userId) return;
    const ids = messages.filter((message) => message.receiverId === userId && !message.readAt && !message.isOptimistic)
      .map((message) => message._id);
    if (ids.length) get().acknowledgeMessages(ids, true);
  },

  getChatSettings: async (userId) => {
    try {
      const res = await axiosInstance.get(`/messages/settings/${userId}`);
      if (get().selectedUser?._id === userId) {
        set({ chatTheme: res.data.theme, chatWallpaper: res.data.wallpaper });
      }
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not load chat settings");
    }
  },
  updateChatSettings: async (settings) => {
    const userId = get().selectedUser?._id;
    if (!userId) return;
    try {
      const res = await axiosInstance.put(`/messages/settings/${userId}`, settings);
      if (get().selectedUser?._id === userId) {
        set({ chatTheme: res.data.theme, chatWallpaper: res.data.wallpaper });
      }
      toast.success("Chat settings updated for both friends");
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not update chat settings");
    }
  },
  deleteMessage: async (messageId, scope) => {
    try {
      await axiosInstance.delete(`/messages/message/${messageId}`, { data: { scope } });
      set((state) => ({
        messages: state.messages.filter((message) => message._id !== messageId),
        deletedMessageIds: [...state.deletedMessageIds, messageId],
      }));
      get().getMyChatPartners();
      toast.success("Message deleted");
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not delete message");
    }
  },

  setActiveTab: (tab) => set({ activeTab: tab }),
  setSelectedUser: (selectedUser) => set((state) => ({
    selectedUser, messages: [], chatTheme: "cyan", chatWallpaper: "", deletedMessageIds: [], selectionVersion: state.selectionVersion + 1,
  })),

  getAllContacts: async () => {
    set({ isUsersLoading: true });
    try {
      const res = await axiosInstance.get("/messages/contacts");
      set({ allContacts: res.data });
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not load contacts");
    } finally {
      set({ isUsersLoading: false });
    }
  },
  getMyChatPartners: async ({ silent = false } = {}) => {
    if (!silent) set({ isUsersLoading: true });
    try {
      const res = await axiosInstance.get("/messages/chats");
      set({ chats: res.data });
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not load chats");
    } finally {
      if (!silent) set({ isUsersLoading: false });
    }
  },

  getMessagesByUserId: async (userId) => {
    const ownerId = get().ownerId;
    const selectionVersion = get().selectionVersion;
    set({ isMessagesLoading: true });
    try {
      const res = await axiosInstance.get(`/messages/${userId}`);
      if (get().ownerId === ownerId && get().selectionVersion === selectionVersion && get().selectedUser?._id === userId) {
        set((state) => {
          const loaded = res.data.filter((message) => !state.deletedMessageIds.includes(message._id))
            .map((message) => ({ ...message, ...state.receipts[message._id] }));
          const ids = new Set(loaded.map((message) => message._id));
          return { messages: [...loaded, ...state.messages.filter((message) => !ids.has(message._id))] };
        });
        get().markOpenChatRead();
      }
    } catch (error) {
      toast.error(error.response?.data?.message || "Something went wrong");
    } finally {
      if (get().ownerId === ownerId && get().selectionVersion === selectionVersion && get().selectedUser?._id === userId) set({ isMessagesLoading: false });
    }
  },

  sendMessage: async (messageData) => {
    const { selectedUser } = get();
    const { authUser } = useAuthStore.getState();

    const tempId = `temp-${Date.now()}`;

    const optimisticMessage = {
      _id: tempId,
      senderId: authUser._id,
      receiverId: selectedUser._id,
      text: messageData.text,
      image: messageData.image,
      createdAt: new Date().toISOString(),
      isOptimistic: true, // flag to identify optimistic messages (optional)
    };
    // immidetaly update the ui by adding the message
    set((state) => ({ messages: [...state.messages, optimisticMessage] }));

    try {
      const res = await axiosInstance.post(`/messages/send/${selectedUser._id}`, messageData);
      // Functional update: read the *current* messages so anything that
      // arrived while the request was in flight (e.g. a socket message)
      // is preserved. Drop the optimistic copy and de-duplicate in case
      // the same message already arrived over the socket.
      set((state) => {
        if (state.ownerId !== authUser._id || state.selectedUser?._id !== selectedUser._id) return {};
        const withoutOptimistic = state.messages.filter((m) => m._id !== tempId);
        if (withoutOptimistic.some((m) => m._id === res.data._id)) {
          return { messages: withoutOptimistic };
        }
        return { messages: [...withoutOptimistic, { ...res.data, ...state.receipts[res.data._id] }] };
      });
      get().getMyChatPartners({ silent: true });
    } catch (error) {
      // remove optimistic message on failure (again against live state)
      set((state) => ({
        messages: state.messages.filter((m) => m._id !== tempId),
      }));
      toast.error(error.response?.data?.message || "Something went wrong");
    }
  },

  toggleReaction: async (messageId, emoji) => {
    try {
      const res = await axiosInstance.post(`/messages/react/${messageId}`, { emoji });
      set((state) => ({
        messages: state.messages.map((msg) =>
          msg._id === messageId ? { ...msg, reactions: res.data } : msg
        ),
      }));
    } catch (error) {
      console.error("Error reacting to message:", error);
      toast.error(error.response?.data?.message || "Failed to add reaction");
    }
  },

  subscribeToMessages: () => {
    const socket = useAuthStore.getState().socket;
    if (!socket) return;

    socket.on("connect", get().syncDelivery);
    if (socket.connected) get().syncDelivery();
    socket.on("newMessage", (newMessage) => {
      const { selectedUser } = get();
      const { authUser } = useAuthStore.getState();
      if (!authUser) return;
      if (newMessage.receiverId === authUser._id) get().acknowledgeMessages([newMessage._id], false);

      // Always refresh chats list so sidebar updates in real-time
      get().getMyChatPartners({ silent: true });
      if (!selectedUser) return;

      // Does this message belong to the currently open conversation? Either
      // it came from the other person, or it's our OWN message echoed back
      // from a different device (multi-device sync).
      const belongsToOpenChat =
        newMessage.senderId === selectedUser._id ||
        (newMessage.senderId === authUser._id && newMessage.receiverId === selectedUser._id);
      if (!belongsToOpenChat) return;

      // Ignore duplicates: the optimistic message we already replaced with
      // the REST response, or a redelivery after a reconnect.
      if (get().messages.some((m) => m._id === newMessage._id)) return;

      set((state) => ({ messages: [...state.messages, newMessage] }));
      get().markOpenChatRead();

    });

    socket.on("messageReceipt", ({ messageId, deliveredAt, readAt }) => {
      set((state) => {
        const previous = state.receipts[messageId] || {};
        const receipt = { deliveredAt: previous.deliveredAt || deliveredAt, readAt: previous.readAt || readAt };
        return {
          receipts: { ...state.receipts, [messageId]: receipt },
          messages: state.messages.map((message) => message._id === messageId ? { ...message, ...receipt } : message),
        };
      });
    });

    socket.on("typing", ({ senderId }) => {
      set((state) => ({
        typingUsers: { ...state.typingUsers, [senderId]: true },
      }));
    });

    socket.on("stopTyping", ({ senderId }) => {
      set((state) => ({
        typingUsers: { ...state.typingUsers, [senderId]: false },
      }));
    });

    socket.on("messageReaction", ({ messageId, reactions }) => {
      set((state) => ({
        messages: state.messages.map((msg) =>
          msg._id === messageId ? { ...msg, reactions } : msg
        ),
      }));
    });

    socket.on("chatSettings", ({ peerId, theme, wallpaper }) => {
      if (get().selectedUser?._id === peerId) set({ chatTheme: theme, chatWallpaper: wallpaper });
    });

    socket.on("messageDeleted", ({ messageId }) => {
      set((state) => ({
        messages: state.messages.filter((message) => message._id !== messageId),
        deletedMessageIds: [...state.deletedMessageIds, messageId],
      }));
      get().getMyChatPartners();
    });
  },

  unsubscribeFromMessages: () => {
    const socket = useAuthStore.getState().socket;
    if (socket) {
      socket.off("newMessage");
      socket.off("connect", get().syncDelivery);
      socket.off("messageReceipt");
      socket.off("typing");
      socket.off("stopTyping");
      socket.off("messageReaction");
      socket.off("chatSettings");
      socket.off("messageDeleted");
    }
  },
}));
