import axios from 'axios';
import { getApiUrl } from './config';

const api = axios.create({
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
});

// Attach dynamic baseURL and token to every request
api.interceptors.request.use(
  (config) => {
    config.baseURL = `${getApiUrl()}/api`;
    if (typeof window !== 'undefined') {
      const token = localStorage.getItem('ethio_bingo_token');
      if (token) config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Global response error handling
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && typeof window !== 'undefined') {
      const reqUrl = error.config?.url || '';
      const isAuthRequest = reqUrl.includes('/auth/login') || reqUrl.includes('/auth/register');
      const isAuthPage = window.location.pathname === '/login' || window.location.pathname === '/register';

      if (!isAuthRequest) {
        localStorage.removeItem('ethio_bingo_token');
        localStorage.removeItem('ethio_bingo_user');
        if (!isAuthPage) {
          window.location.href = '/login';
        }
      }
    }
    return Promise.reject(error);
  }
);

export default api;
