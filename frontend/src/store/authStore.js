import { create } from 'zustand';
import api from '../lib/api';

let initPromise = null;

const useAuthStore = create((set, get) => ({
  user: null,
  token: null,
  balance: 0,
  isLoading: false,
  isInitialized: false,

  initialize: async () => {
    if (typeof window === 'undefined') return;
    if (get().isInitialized) return;
    if (initPromise) return initPromise;

    initPromise = (async () => {
      const token = localStorage.getItem('ethio_bingo_token');
      const userStr = localStorage.getItem('ethio_bingo_user');

      if (token && userStr) {
        try {
          const user = JSON.parse(userStr);
          set({ token, user, isInitialized: true });
          const res = await api.get('/auth/me');
          if (res.data.success) {
            localStorage.setItem('ethio_bingo_user', JSON.stringify(res.data.data));
            set({
              user: res.data.data,
              balance: parseFloat(res.data.data.available_balance || 0),
            });
          }
        } catch {
          localStorage.removeItem('ethio_bingo_token');
          localStorage.removeItem('ethio_bingo_user');
          set({ user: null, token: null, balance: 0, isInitialized: true });
        }
      } else if (token) {
        try {
          set({ token, isInitialized: true });
          const res = await api.get('/auth/me');
          if (res.data.success) {
            localStorage.setItem('ethio_bingo_user', JSON.stringify(res.data.data));
            set({
              user: res.data.data,
              balance: parseFloat(res.data.data.available_balance || 0),
            });
          }
        } catch {
          localStorage.removeItem('ethio_bingo_token');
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
      localStorage.setItem('ethio_bingo_token', token);
      localStorage.setItem('ethio_bingo_user', JSON.stringify(user));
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
      localStorage.setItem('ethio_bingo_token', token);
      localStorage.setItem('ethio_bingo_user', JSON.stringify(userObj));
      set({ token, user: userObj, balance: parseFloat(balance || 0), isLoading: false, isInitialized: true });
      return { success: true };
    } catch (error) {
      set({ isLoading: false });
      return { success: false, message: error.response?.data?.message || 'Registration failed' };
    }
  },

  logout: () => {
    localStorage.removeItem('ethio_bingo_token');
    localStorage.removeItem('ethio_bingo_user');
    initPromise = null;
    set({ user: null, token: null, balance: 0 });
    window.location.href = '/';
  },

  refreshBalance: async () => {
    try {
      const res = await api.get('/wallet');
      if (res.data.success) {
        set({ balance: parseFloat(res.data.data.available_balance || 0) });
      }
    } catch {}
  },

  updateBalance: (newBalance) => set({ balance: parseFloat(newBalance) }),
}));

export default useAuthStore;
