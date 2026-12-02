import { create } from 'zustand';
import api from '../lib/api';

let initPromise = null;
const BALANCE_TTL_MS = 15000;
const NOTIF_TTL_MS = 30000;

const useAuthStore = create((set, get) => ({
  user: null,
  token: null,
  balance: 0,
  lastBalanceFetch: 0,
  notifications: [],
  unreadCount: 0,
  lastNotificationsFetch: 0,
  isLoading: false,
  isInitialized: false,

  initialize: async () => {
    if (typeof window === 'undefined') return;
    if (get().isInitialized) return;
    if (initPromise) return initPromise;

    initPromise = (async () => {
      const token = localStorage.getItem('hahu_bingo_token');
      const userStr = localStorage.getItem('hahu_bingo_user');

      if (token && userStr) {
        try {
          const user = JSON.parse(userStr);
          set({
            token,
            user,
            balance: parseFloat(user.available_balance || 0),
            isInitialized: true,
          });
          const res = await api.get('/auth/me');
          if (res.data.success) {
            localStorage.setItem('hahu_bingo_user', JSON.stringify(res.data.data));
            set({
              user: res.data.data,
              balance: parseFloat(res.data.data.available_balance || 0),
              lastBalanceFetch: Date.now(),
            });
          }
        } catch {
          localStorage.removeItem('hahu_bingo_token');
          localStorage.removeItem('hahu_bingo_user');
          set({ user: null, token: null, balance: 0, isInitialized: true });
        }
      } else if (token) {
        try {
          set({ token, isInitialized: true });
          const res = await api.get('/auth/me');
          if (res.data.success) {
            localStorage.setItem('hahu_bingo_user', JSON.stringify(res.data.data));
            set({
              user: res.data.data,
              balance: parseFloat(res.data.data.available_balance || 0),
              lastBalanceFetch: Date.now(),
            });
          }
        } catch {
          localStorage.removeItem('hahu_bingo_token');
          localStorage.removeItem('hahu_bingo_user');
          set({ user: null, token: null, balance: 0, isInitialized: true });
        }
      } else {
        set({ isInitialized: true });
      }
      initPromise = null;
    })();

    return initPromise;
  },

  login: async (phone_number, password) => {
    set({ isLoading: true });
    try {
      const res = await api.post('/auth/login', { phone_number, password });
      const { token, user, balance } = res.data.data;
      localStorage.setItem('hahu_bingo_token', token);
      localStorage.setItem('hahu_bingo_user', JSON.stringify(user));
      set({ token, user, balance: parseFloat(balance || 0), isLoading: false, isInitialized: true });
      return { success: true };
    } catch (error) {
      set({ isLoading: false });
      return { success: false, message: error.response?.data?.message || 'Login failed' };
    }
  },

  register: async (data) => {
    set({ isLoading: true });
    try {
      const res = await api.post('/auth/register', data);
      const { token, player_id, full_name, user, balance } = res.data.data;
      const userObj = user || { full_name, player_id, role: 'player' };
      localStorage.setItem('hahu_bingo_token', token);
      localStorage.setItem('hahu_bingo_user', JSON.stringify(userObj));
      set({ token, user: userObj, balance: parseFloat(balance || 0), isLoading: false, isInitialized: true });
      return { success: true };
    } catch (error) {
      set({ isLoading: false });
      return { success: false, message: error.response?.data?.message || 'Registration failed' };
    }
  },

  logout: () => {
    localStorage.removeItem('hahu_bingo_token');
    localStorage.removeItem('hahu_bingo_user');
    initPromise = null;
    set({
      user: null,
      token: null,
      balance: 0,
      lastBalanceFetch: 0,
      notifications: [],
      unreadCount: 0,
      lastNotificationsFetch: 0,
    });
    window.location.href = '/';
  },

  refreshBalance: async (force = false) => {
    const now = Date.now();
    if (!force && now - get().lastBalanceFetch < BALANCE_TTL_MS) return;
    try {
      const res = await api.get('/wallet');
      if (res.data.success) {
        const nextBalance = parseFloat(res.data.data.available_balance || 0);
        set({ balance: nextBalance, lastBalanceFetch: Date.now() });
      }
    } catch {}
  },

  updateBalance: (newBalance) => {
    const nextBalance = parseFloat(newBalance || 0);
    set({ balance: nextBalance, lastBalanceFetch: Date.now() });
  },

  fetchNotifications: async (force = false) => {
    const now = Date.now();
    if (!force && now - get().lastNotificationsFetch < NOTIF_TTL_MS) return;
    try {
      const res = await api.get('/profile/notifications');
      if (res.data.success) {
        const notifs = res.data.data;
        set({
          notifications: notifs.slice(0, 20),
          unreadCount: notifs.filter(n => !n.is_read).length,
          lastNotificationsFetch: Date.now(),
        });
      }
    } catch {}
  },

  setNotificationsState: (notifications, unreadCount) => set({
    notifications,
    unreadCount,
    lastNotificationsFetch: Date.now(),
  }),
}));

export default useAuthStore;

