'use client';
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import {
  FaCoins, FaBell, FaBars, FaTimes,
  FaSignOutAlt, FaWallet, FaTachometerAlt, FaGamepad,
  FaShieldAlt, FaGlobe, FaTh
} from 'react-icons/fa';
import useAuthStore from '../../store/authStore';
import { useLanguage } from '../../lib/LanguageContext';
import api from '../../lib/api';

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const { user, balance, logout, refreshBalance } = useAuthStore();
  const { lang, changeLang, t, languages } = useLanguage();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [platformRevenue, setPlatformRevenue] = useState(null);
  const langRef = useRef(null);
  const notifRef = useRef(null);

  useEffect(() => {
    if (user) {
      refreshBalance();
      fetchNotifications();
      if (user.role === 'admin' || user.role === 'superadmin') {
        fetchPlatformRevenue();
      }
    }
  }, [user]);

  useEffect(() => {
    const handler = (e) => {
      if (langRef.current && !langRef.current.contains(e.target)) setLangOpen(false);
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const fetchPlatformRevenue = async () => {
    try {
      const res = await api.get('/admin/dashboard');
      if (res.data.success) {
        setPlatformRevenue(parseFloat(res.data.data.stats?.total_platform_revenue || 0));
      }
    } catch {}
  };

  const fetchNotifications = async () => {
    try {
      const res = await api.get('/profile/notifications');
      if (res.data.success) {
        const notifs = res.data.data;
        setNotifications(notifs.slice(0, 20));
        setUnreadCount(notifs.filter(n => !n.is_read).length);
      }
    } catch {}
  };

  const markAllRead = async () => {
    try {
      await api.patch('/profile/notifications/read');
      setUnreadCount(0);
      setNotifications(notifications.map(n => ({ ...n, is_read: true })));
    } catch {}
  };

  const deleteNotification = async (id, e) => {
    e.stopPropagation();
    const prev = notifications;
    const removed = prev.find(n => n.id === id);
    setNotifications(prev.filter(n => n.id !== id));
    if (removed && !removed.is_read) {
      setUnreadCount(c => Math.max(0, c - 1));
    }
    try {
      await api.delete(`/profile/notifications/${id}`);
    } catch {
      setNotifications(prev);
      if (removed && !removed.is_read) setUnreadCount(c => c + 1);
    }
  };

  const clearAllNotifications = async () => {
    const prev = notifications;
    const prevUnread = unreadCount;
    setNotifications([]);
    setUnreadCount(0);
    try {
      await api.delete('/profile/notifications');
    } catch {
      setNotifications(prev);
      setUnreadCount(prevUnread);
    }
  };

  const isActive = (path) => pathname === path || pathname.startsWith(path + '/');

  if (!user) return null;

  const isAdmin = user.role === 'admin' || user.role === 'superadmin';
  const currentLang = languages.find(l => l.code === lang) || languages[0];

  return (
    <nav className="sticky top-0 z-50 bg-navy-900/95 backdrop-blur-md border-b border-navy-700">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">

          {/* Logo */}
          <Link href={isAdmin ? '/admin' : '/dashboard'} className="flex items-center gap-2">
            <div className="w-8 h-8 bg-gold-gradient rounded-lg flex items-center justify-center">
              <span className="text-navy-950 font-black text-sm">EB</span>
            </div>
            <span className="text-gold-gradient font-black text-xl hidden sm:block">HahuBingo</span>
          </Link>

          {/* Desktop nav links */}
          <div className="hidden md:flex items-center gap-1">
            {!isAdmin && (
              <>
                <Link href="/dashboard" className={isActive('/dashboard') ? 'nav-link-active' : 'nav-link'}>
                  <FaTachometerAlt size={14} /> {t('nav.dashboard')}
                </Link>
                <Link href="/rooms" className={isActive('/rooms') ? 'nav-link-active' : 'nav-link'}>
                  <FaGamepad size={14} /> {t('nav.gameRooms')}
                </Link>
                <Link href="/keno" className={isActive('/keno') ? 'nav-link-active' : 'nav-link'}>
                  <FaTh size={14} /> {t('nav.keno')}
                </Link>
                <Link href="/wallet" className={isActive('/wallet') ? 'nav-link-active' : 'nav-link'}>
                  <FaWallet size={14} /> {t('nav.wallet')}
                </Link>
                {user.role === 'agent' && (
                  <Link href="/agent" className={isActive('/agent') ? 'nav-link-active' : 'nav-link'}>
                    <FaShieldAlt size={14} /> {t('nav.agentPanel')}
                  </Link>
                )}
              </>
            )}
            {isAdmin && (
              <Link href="/admin" className={isActive('/admin') ? 'nav-link-active' : 'nav-link'}>
                <FaShieldAlt size={14} /> {t('nav.admin')}
              </Link>
            )}
          </div>

          {/* Right side */}
          <div className="flex items-center gap-2">

            {/* Admin Revenue */}
            {isAdmin && (
              <div className="hidden sm:flex items-center gap-2 bg-navy-800 border border-gold-500/30 rounded-xl px-3 py-2">
                <FaCoins className="text-gold-400" size={14} />
                <div className="flex flex-col leading-none">
                  <span className="text-xs text-gray-500">{t('nav.revenue')}</span>
                  <span className="text-gold-400 font-bold text-sm">
                    {platformRevenue !== null ? platformRevenue.toFixed(2) : '...'} ETB
                  </span>
                </div>
              </div>
            )}

            {/* Language switcher */}
            <div className="relative" ref={langRef}>
              <button
                onClick={() => setLangOpen(!langOpen)}
                className="flex items-center gap-1.5 p-2 rounded-lg hover:bg-navy-700 transition-colors text-gray-400 hover:text-white"
                title="Change language"
              >
                <span className="text-base">{currentLang.flag}</span>
                <span className="text-xs font-bold hidden sm:block">{currentLang.label}</span>
              </button>
              {langOpen && (
                <div className="absolute right-0 mt-2 w-44 bg-navy-800 border border-navy-600 rounded-2xl shadow-xl z-50 overflow-hidden">
                  {languages.map(l => (
                    <button
                      key={l.code}
                      onClick={() => { changeLang(l.code); setLangOpen(false); }}
                      className={`w-full flex items-center gap-3 px-4 py-3 text-sm hover:bg-navy-700 transition-colors
                        ${lang === l.code ? 'text-gold-400 font-bold' : 'text-gray-300'}`}
                    >
                      <span className="text-lg">{l.flag}</span>
                      <span>{l.name}</span>
                      {lang === l.code && <span className="ml-auto text-gold-400">✓</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Notifications */}
            <div className="relative" ref={notifRef}>
              <button
                onClick={() => { setNotifOpen(!notifOpen); if (unreadCount > 0) markAllRead(); }}
                className="relative p-2 rounded-lg hover:bg-navy-700 transition-colors text-gray-400 hover:text-white"
              >
                <FaBell size={18} />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs w-5 h-5 rounded-full flex items-center justify-center font-bold">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-navy-800 border border-navy-600 rounded-2xl shadow-xl z-50 overflow-hidden">
                  <div className="p-4 border-b border-navy-700 flex items-center justify-between">
                    <h3 className="font-bold text-white">Notifications</h3>
                    {notifications.length > 0 && (
                      <button
                        type="button"
                        onClick={clearAllNotifications}
                        className="text-xs text-red-400 hover:text-red-300 font-medium"
                      >
                        Clear all
                      </button>
                    )}
                  </div>
                  <div className="max-h-64 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="text-gray-500 text-sm p-4 text-center">No notifications</p>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className={`p-3 border-b border-navy-700 hover:bg-navy-700/50 flex items-start justify-between gap-2 ${!n.is_read ? 'bg-navy-700/30' : ''}`}>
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

            {/* Profile */}
            <Link href="/profile" className="flex items-center gap-2 p-2 rounded-lg hover:bg-navy-700 transition-colors">
              <div className="w-8 h-8 bg-gold-gradient rounded-full flex items-center justify-center">
                <span className="text-navy-950 font-bold text-xs">{user.full_name?.[0] || 'P'}</span>
              </div>
              <div className="hidden sm:block">
                <p className="text-xs font-medium text-white leading-none">{user.full_name?.split(' ')[0]}</p>
                <p className="text-xs text-gray-500">{user.player_id}</p>
              </div>
            </Link>

            {/* Logout */}
            <button
              onClick={logout}
              className="p-2 rounded-lg text-gray-400 hover:text-red-400 hover:bg-red-900/20 transition-colors"
              title={t('nav.logout')}
            >
              <FaSignOutAlt size={18} />
            </button>

            {/* Player Balance (top-right corner -> Wallet / Deposit & Withdraw) */}
            {!isAdmin && (
              <Link
                href="/wallet"
                title={`${t('dashboard.deposit')} & ${t('dashboard.withdraw')}`}
                className="flex items-center gap-1.5 sm:gap-2 bg-navy-800 hover:bg-navy-700 border border-gold-500/40 hover:border-gold-400 rounded-xl px-2.5 py-1.5 sm:px-3 sm:py-2 transition-colors whitespace-nowrap"
              >
                <FaCoins className="text-gold-400 flex-shrink-0" size={14} />
                <span className="text-gold-400 font-bold text-xs sm:text-sm">
                  {parseFloat(balance || 0).toFixed(2)} ETB
                </span>
              </Link>
            )}

            {/* Mobile menu toggle */}
            <button
              className="md:hidden p-2 rounded-lg hover:bg-navy-700 transition-colors"
              onClick={() => setMenuOpen(!menuOpen)}
            >
              {menuOpen ? <FaTimes size={20} /> : <FaBars size={20} />}
            </button>
          </div>
        </div>

        {/* Mobile menu */}
        {menuOpen && (
          <div className="md:hidden border-t border-navy-700 py-3 space-y-1">
            {!isAdmin && (
              <>
                <Link
                  href="/wallet"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center justify-between px-3 py-2 bg-navy-800 hover:bg-navy-700 border border-gold-500/30 rounded-lg mb-3 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <FaCoins className="text-gold-400" size={14} />
                    <span className="text-gold-400 font-bold">{parseFloat(balance || 0).toFixed(2)} ETB</span>
                  </span>
                  <span className="text-xs text-gray-400">{t('dashboard.deposit')} / {t('dashboard.withdraw')} →</span>
                </Link>
                <Link href="/dashboard" className="nav-link" onClick={() => setMenuOpen(false)}>
                  <FaTachometerAlt size={14} /> {t('nav.dashboard')}
                </Link>
                <Link href="/rooms" className="nav-link" onClick={() => setMenuOpen(false)}>
                  <FaGamepad size={14} /> {t('nav.gameRooms')}
                </Link>
                <Link href="/keno" className="nav-link" onClick={() => setMenuOpen(false)}>
                  <FaTh size={14} /> {t('nav.keno')}
                </Link>
                <Link href="/wallet" className="nav-link" onClick={() => setMenuOpen(false)}>
                  <FaWallet size={14} /> {t('nav.wallet')}
                </Link>
                {user.role === 'agent' && (
                  <Link href="/agent" className="nav-link" onClick={() => setMenuOpen(false)}>
                    <FaShieldAlt size={14} /> {t('nav.agentPanel')}
                  </Link>
                )}
              </>
            )}
            {isAdmin && (
              <Link href="/admin" className="nav-link" onClick={() => setMenuOpen(false)}>
                <FaShieldAlt size={14} /> {t('nav.admin')}
              </Link>
            )}
            {/* Mobile language switcher */}
            <div className="pt-2 border-t border-navy-700 mt-2">
              <p className="text-xs text-gray-500 px-3 mb-2">Language</p>
              <div className="flex gap-2 px-3">
                {languages.map(l => (
                  <button
                    key={l.code}
                    onClick={() => { changeLang(l.code); setMenuOpen(false); }}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm transition-colors
                      ${lang === l.code ? 'bg-gold-500/20 text-gold-400 font-bold' : 'bg-navy-800 text-gray-400'}`}
                  >
                    <span>{l.flag}</span>
                    <span>{l.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </nav>
  );
}

