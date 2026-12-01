'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import {
  FaCoins, FaBell, FaUser, FaBars, FaTimes,
  FaSignOutAlt, FaWallet, FaTachometerAlt, FaGamepad,
  FaShieldAlt
} from 'react-icons/fa';
import useAuthStore from '../../store/authStore';
import api from '../../lib/api';

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const { user, balance, logout, refreshBalance } = useAuthStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [platformRevenue, setPlatformRevenue] = useState(null);

  useEffect(() => {
    if (user) {
      refreshBalance();
      fetchNotifications();
      if (user.role === 'admin' || user.role === 'superadmin') {
        fetchPlatformRevenue();
      }
    }
  }, [user]);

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
        setNotifications(notifs.slice(0, 5));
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

  const isActive = (path) => pathname === path || pathname.startsWith(path + '/');

  const isAdmin = user.role === 'admin' || user.role === 'superadmin';
  const isAdminPage = pathname === '/admin' || pathname?.startsWith('/admin/');

  if (!user) return null;

  return (
    <nav className="sticky top-0 z-50 bg-navy-900/95 backdrop-blur-md border-b border-navy-700">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Logo */}
          <Link href="/dashboard" className="flex items-center gap-2">
            <div className="w-8 h-8 bg-gold-gradient rounded-lg flex items-center justify-center">
              <span className="text-navy-950 font-black text-sm">EB</span>
            </div>
            <span className="text-gold-gradient font-black text-xl hidden sm:block">ETHIO BINGO</span>
          </Link>

          {/* Desktop nav links */}
          <div className="hidden md:flex items-center gap-1">
            {!isAdminPage && (
              <>
                <Link href="/dashboard" className={isActive('/dashboard') ? 'nav-link-active' : 'nav-link'}>
                  <FaTachometerAlt size={14} /> Dashboard
                </Link>
                <Link href="/rooms" className={isActive('/rooms') ? 'nav-link-active' : 'nav-link'}>
                  <FaGamepad size={14} /> Game Rooms
                </Link>
                <Link href="/wallet" className={isActive('/wallet') ? 'nav-link-active' : 'nav-link'}>
                  <FaWallet size={14} /> Wallet
                </Link>
                {user.role === 'agent' && (
                  <Link href="/agent" className={isActive('/agent') ? 'nav-link-active' : 'nav-link'}>
                    <FaShieldAlt size={14} /> Agent Panel
                  </Link>
                )}
              </>
            )}
            {isAdmin && (
              <Link href="/admin" className={isActive('/admin') ? 'nav-link-active' : 'nav-link'}>
                <FaShieldAlt size={14} /> Admin
              </Link>
            )}
          </div>

          {/* Right side */}
          <div className="flex items-center gap-3">
            {/* Balance / Platform Revenue */}
            {isAdmin ? (
              <div className="hidden sm:flex items-center gap-2 bg-navy-800 border border-gold-500/30 rounded-xl px-3 py-2">
                <FaCoins className="text-gold-400" size={14} />
                <div className="flex flex-col leading-none">
                  <span className="text-xs text-gray-500">Revenue</span>
                  <span className="text-gold-400 font-bold text-sm">
                    {platformRevenue !== null ? platformRevenue.toFixed(2) : '...'} ETB
                  </span>
                </div>
              </div>
            ) : (
              <div className="hidden sm:flex items-center gap-2 bg-navy-800 border border-gold-500/30 rounded-xl px-3 py-2">
                <FaCoins className="text-gold-400" size={14} />
                <span className="text-gold-400 font-bold text-sm">{parseFloat(balance || 0).toFixed(2)} ETB</span>
              </div>
            )}

            {/* Notifications */}
            <div className="relative">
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
                  <div className="p-4 border-b border-navy-700">
                    <h3 className="font-bold text-white">Notifications</h3>
                  </div>
                  <div className="max-h-64 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="text-gray-500 text-sm p-4 text-center">No notifications</p>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className={`p-3 border-b border-navy-700 hover:bg-navy-700/50 ${!n.is_read ? 'bg-navy-700/30' : ''}`}>
                          <p className="text-sm font-medium text-white">{n.title}</p>
                          <p className="text-xs text-gray-400 mt-1">{n.message}</p>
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
              title="Logout"
            >
              <FaSignOutAlt size={18} />
            </button>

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
            {!isAdminPage && (
              <>
                <div className="flex items-center gap-2 px-3 py-2 bg-navy-800 rounded-lg mb-3">
                  <FaCoins className="text-gold-400" size={14} />
                  <span className="text-gold-400 font-bold">{parseFloat(balance || 0).toFixed(2)} ETB</span>
                </div>
                <Link href="/dashboard" className="nav-link" onClick={() => setMenuOpen(false)}>
                  <FaTachometerAlt size={14} /> Dashboard
                </Link>
                <Link href="/rooms" className="nav-link" onClick={() => setMenuOpen(false)}>
                  <FaGamepad size={14} /> Game Rooms
                </Link>
                <Link href="/wallet" className="nav-link" onClick={() => setMenuOpen(false)}>
                  <FaWallet size={14} /> Wallet
                </Link>
                {user.role === 'agent' && (
                  <Link href="/agent" className="nav-link" onClick={() => setMenuOpen(false)}>
                    <FaShieldAlt size={14} /> Agent Panel
                  </Link>
                )}
              </>
            )}
            {isAdmin && (
              <Link href="/admin" className="nav-link" onClick={() => setMenuOpen(false)}>
                <FaShieldAlt size={14} /> Admin Dashboard
              </Link>
            )}
          </div>
        )}
      </div>
    </nav>
  );
}
