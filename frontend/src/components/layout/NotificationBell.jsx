'use client';
import { useState, useEffect, useRef } from 'react';
import { FaBell, FaTimes } from 'react-icons/fa';
import useAuthStore from '../../store/authStore';
import { useLanguage } from '../../lib/LanguageContext';
import api from '../../lib/api';

/**
 * Click-to-view notification bell + dropdown shared between Navbar and mobile game header.
 */
export default function NotificationBell({ buttonClassName = 'relative p-2 rounded-lg hover:bg-navy-700 transition-colors text-gray-400 hover:text-white', iconSize = 18 }) {
  const {
    user, notifications, unreadCount, fetchNotifications, setNotificationsState,
  } = useAuthStore();
  const { t } = useLanguage();
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  if (!user) return null;

  const markAllRead = async () => {
    try {
      await api.patch('/profile/notifications/read');
      setNotificationsState(notifications.map((n) => ({ ...n, is_read: true })), 0);
    } catch {}
  };

  const handleToggle = async () => {
    const opening = !notifOpen;
    setNotifOpen(opening);
    if (opening) {
      await fetchNotifications(true);
      if (useAuthStore.getState().unreadCount > 0) {
        markAllRead();
      }
    }
  };

  const deleteNotification = async (id, e) => {
    e.stopPropagation();
    const prev = notifications;
    const prevUnread = unreadCount;
    const removed = prev.find((n) => n.id === id);
    const nextUnread = removed && !removed.is_read ? Math.max(0, prevUnread - 1) : prevUnread;
    setNotificationsState(prev.filter((n) => n.id !== id), nextUnread);
    try {
      await api.delete(`/profile/notifications/${id}`);
    } catch {
      setNotificationsState(prev, prevUnread);
    }
  };

  const clearAllNotifications = async (e) => {
    if (e) e.stopPropagation();
    const prev = notifications;
    const prevUnread = unreadCount;
    setNotificationsState([], 0);
    try {
      await api.delete('/profile/notifications');
    } catch {
      setNotificationsState(prev, prevUnread);
    }
  };

  return (
    <div className="relative" ref={notifRef}>
      <button
        type="button"
        onClick={handleToggle}
        className={buttonClassName}
        aria-label={t('nav.notifications')}
        title={t('nav.notifications')}
      >
        <FaBell size={iconSize} />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs w-5 h-5 rounded-full flex items-center justify-center font-bold">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>
      {notifOpen && (
        <div className="fixed left-3 right-3 top-16 sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80 bg-navy-800 border border-navy-600 rounded-2xl shadow-xl z-50 overflow-hidden">
          <div className="p-3.5 sm:p-4 border-b border-navy-700 flex items-center justify-between gap-2">
            <h3 className="font-bold text-white text-sm sm:text-base">{t('nav.notifications')}</h3>
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={clearAllNotifications}
                className="text-xs text-red-400 hover:text-red-300 font-semibold px-2 py-1 rounded hover:bg-red-900/20"
              >
                {t('nav.clearAll')}
              </button>
            )}
          </div>
          <div className="max-h-64 overflow-y-auto">
            {notifications.length === 0 ? (
              <p className="text-gray-500 text-sm p-4 text-center">{t('nav.noNotifications')}</p>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-3 border-b border-navy-700 hover:bg-navy-700/50 flex items-start justify-between gap-2 ${
                    !n.is_read ? 'bg-navy-700/30' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-white">{n.title}</p>
                    <p className="text-xs text-gray-400 mt-1 break-words">{n.message}</p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => deleteNotification(n.id, e)}
                    className="p-1 rounded-md text-gray-500 hover:text-red-400 hover:bg-red-900/20 transition-colors flex-shrink-0"
                    title="Delete notification"
                    aria-label="Delete notification"
                  >
                    <FaTimes size={12} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
