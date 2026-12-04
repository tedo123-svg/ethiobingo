'use client';
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import {
  FaCoins, FaBars, FaTimes,
  FaSignOutAlt, FaWallet, FaTachometerAlt, FaGamepad,
  FaShieldAlt
} from 'react-icons/fa';
import useAuthStore from '../../store/authStore';
import { useLanguage } from '../../lib/LanguageContext';
import NotificationBell from './NotificationBell';
import api from '../../lib/api';

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const {
    user, balance, logout, refreshBalance, fetchNotifications,
  } = useAuthStore();
  const { lang, changeLang, t, languages } = useLanguage();
  const [menuOpen, setMenuOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [platformRevenue, setPlatformRevenue] = useState(null);
  const langRef = useRef(null);

  useEffect(() => {
    if (user?.id) {
      refreshBalance(false);
      fetchNotifications(false);
      if (user.role === 'admin' || user.role === 'superadmin') {
        fetchPlatformRevenue();
      }
    }
  }, [user?.id, user?.role]);

  useEffect(() => {
    const handler = (e) => {
      if (langRef.current && !langRef.current.contains(e.target)) setLangOpen(false);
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

  const isActive = (path) => pathname === path || pathname.startsWith(path + '/');

  if (!user) return null;

  const isAdmin = user.role === 'admin' || user.role === 'superadmin';
  const currentLang = languages.find(l => l.code === lang) || languages[0];

  return (
    <nav className="sticky top-0 z-50 bg-navy-900/95 border-b border-navy-700">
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
                <Link
                  href="/games"
                  className={
                    isActive('/games') || isActive('/rooms') || isActive('/keno') || isActive('/game')
                      ? 'nav-link-active'
                      : 'nav-link'
                  }
                >
                  <FaGamepad size={14} /> {t('nav.games') || 'Games'}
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
                <div className="fixed left-3 top-16 sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 w-44 bg-navy-800 border border-navy-600 rounded-2xl shadow-xl z-50 overflow-hidden">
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
            <NotificationBell />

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
                <Link href="/games" className={isActive('/games') || isActive('/rooms') || isActive('/keno') || isActive('/game') ? 'nav-link-active' : 'nav-link'} onClick={() => setMenuOpen(false)}>
                  <FaGamepad size={14} /> {t('nav.games') || 'Games'}
                </Link>
                <Link href="/wallet" className={isActive('/wallet') ? 'nav-link-active' : 'nav-link'} onClick={() => setMenuOpen(false)}>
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
              <p className="text-xs text-gray-500 px-3 mb-2">{t('nav.language')}</p>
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

