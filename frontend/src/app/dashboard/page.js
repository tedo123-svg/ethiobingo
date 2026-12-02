'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  FaCoins, FaArrowDown, FaTrophy, FaGamepad, FaHistory, FaUser,
  FaChevronLeft, FaChevronRight, FaExternalLinkAlt, FaTh
} from 'react-icons/fa';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { format, formatDistanceToNow } from 'date-fns';
import useAuthStore from '../../store/authStore';
import Navbar from '../../components/layout/Navbar';
import GamesShowcase from '../../components/game/GamesShowcase';
import api from '../../lib/api';
import { PageLoader } from '../../components/ui/LoadingSpinner';
import { useLanguage } from '../../lib/LanguageContext';

const HERO_SLIDES = [
  {
    id: 'bingo',
    eyebrow: 'NEW ERA OF',
    brandPrefix: 'ETHIO',
    brandAccent: 'BINGO',
    subtitle: '85% PRIZE POOL · BRONZE, SILVER, GOLD & DIAMOND ROOMS',
    detail: 'Pick your lucky card (1–80), watch live ball calls, and win instant ETB prizes.',
    ctaLabel: 'Play Now',
    href: '/rooms',
    bgStyle: 'radial-gradient(circle at 48% 45%, rgba(234, 179, 8, 0.25), rgba(8, 15, 34, 0.97) 70%), #070e1d',
    borderClass: 'border-amber-400/60',
    accentColor: 'text-amber-400',
    balls: [
      { label: 'B7', bg: 'from-blue-400 to-blue-700', top: '14%', left: '52%' },
      { label: 'N45', bg: 'from-emerald-400 to-emerald-700', top: '48%', left: '44%' },
      { label: 'G58', bg: 'from-amber-300 to-amber-600', top: '24%', left: '61%' },
      { label: 'O71', bg: 'from-rose-400 to-rose-700', top: '62%', left: '57%' },
    ],
  },
  {
    id: 'keno',
    eyebrow: 'EXCLUSIVE FOR HAHUBINGO PLAYERS',
    brandPrefix: 'FAST',
    brandAccent: 'KENO',
    subtitle: 'LIVE 1-MIN DRAWS · 2-SPOT 1 HIT RETURNS 1x · UP TO 10,000x',
    detail: 'Pick 1–10 numbers from 1–80, watch 20 balls drop live one by one every minute.',
    ctaLabel: 'Play Now',
    href: '/keno',
    bgStyle: 'radial-gradient(circle at 52% 45%, rgba(45, 168, 108, 0.36), rgba(10, 20, 22, 0.97) 70%), #091315',
    borderClass: 'border-[#49b675]/60',
    accentColor: 'text-[#52c97e]',
    balls: [
      { label: '80', bg: 'from-emerald-300 to-emerald-700', top: '26%', left: '52%' },
      { label: '11', bg: 'from-slate-400 to-slate-800', top: '55%', left: '45%' },
      { label: '29', bg: 'from-emerald-400 to-emerald-800', top: '16%', left: '61%' },
      { label: '64', bg: 'from-slate-500 to-slate-900', top: '58%', left: '60%' },
    ],
  },
  {
    id: 'jackpot',
    eyebrow: 'INSTANT TELEBIRR PAYOUTS',
    brandPrefix: 'HAHU',
    brandAccent: 'GAMES',
    subtitle: 'ALL GAMES IN ONE PLACE · FAST DEPOSIT & AGENT WITHDRAWALS',
    detail: 'Jump straight into FastKeno or any Bingo room and compete for daily top-winner spots.',
    ctaLabel: 'All Games',
    href: '/games',
    bgStyle: 'radial-gradient(circle at 50% 45%, rgba(190, 24, 45, 0.34), rgba(16, 10, 20, 0.97) 72%), #110912',
    borderClass: 'border-rose-500/50',
    accentColor: 'text-rose-400',
    balls: [
      { label: '777', bg: 'from-amber-300 to-orange-600', top: '24%', left: '54%' },
      { label: '10K', bg: 'from-rose-400 to-rose-700', top: '56%', left: '46%' },
      { label: '85%', bg: 'from-yellow-300 to-amber-600', top: '50%', left: '61%' },
    ],
  },
];

export default function DashboardPage() {
  const router = useRouter();
  const { user, balance, initialize, isInitialized, updateBalance } = useAuthStore();
  const { t } = useLanguage();
  const [wallet, setWallet] = useState(null);
  const [stats, setStats] = useState(null);
  const [recentGames, setRecentGames] = useState([]);
  const [recentTx, setRecentTx] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [kenoInfo, setKenoInfo] = useState(null);
  const [topWinners, setTopWinners] = useState({ daily: [], monthly: [] });
  const [winnersTab, setWinnersTab] = useState('daily');
  const [slideIdx, setSlideIdx] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => { initialize(); }, []);
  useEffect(() => {
    if (isInitialized && !user) router.push('/login');
    if (isInitialized && user) {
      if (['admin', 'superadmin'].includes(user.role)) {
        router.replace('/admin');
        return;
      }
      loadData();
    }
  }, [isInitialized, user?.id]);

  // Auto-advance hero banner carousel
  useEffect(() => {
    if (isPaused) return;
    const timer = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 5500);
    return () => clearInterval(timer);
  }, [isPaused]);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await api.get('/profile/dashboard');
      if (res.data.success) {
        const d = res.data.data;
        setWallet(d.wallet);
        setStats(d.stats);
        setRecentGames(d.recentGames || []);
        setRecentTx(d.recentTx || []);
        setRooms(d.rooms || []);
        setKenoInfo(d.keno || null);
        if (d.topWinners) setTopWinners(d.topWinners);
        if (d.wallet?.available_balance !== undefined) {
          updateBalance(d.wallet.available_balance);
        }
      }
    } catch { toast.error('Failed to load dashboard data'); }
    finally { setLoading(false); }
  };

  const handleJoinRoom = (room) => {
    if (parseFloat(balance) < parseFloat(room.entry_fee)) {
      toast.error(`Insufficient balance. You need ${room.entry_fee} ETB.`);
      return;
    }
    router.push(`/rooms/select-card?roomId=${room.id}&name=${encodeURIComponent(room.name)}&tier=${room.tier}&fee=${room.entry_fee}`);
  };

  const handleWatchRoom = (room) => {
    if (!room.active_session_id) return;
    router.push(`/game/watch?sessionId=${room.active_session_id}`);
  };

  if (!isInitialized || !user) return <PageLoader />;

  const activeSlide = HERO_SLIDES[slideIdx];
  const winnerList = winnersTab === 'daily' ? (topWinners.daily || []) : (topWinners.monthly || []);

  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">

        {/* 1. Animated Hero Carousel + Floating Top Winners Panel */}
        <div
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
          className={`relative rounded-2xl border-2 ${activeSlide.borderClass} overflow-hidden mb-6 shadow-2xl transition-colors duration-500`}
        >
          <div className="relative min-h-[300px] sm:min-h-[330px] flex flex-col lg:flex-row items-stretch">
            {/* Animated Slide Background & Content */}
            <div className="relative flex-1 overflow-hidden">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeSlide.id}
                  initial={{ opacity: 0, x: 40 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -40 }}
                  transition={{ duration: 0.45, ease: 'easeOut' }}
                  style={{ background: activeSlide.bgStyle }}
                  className="relative h-full p-6 sm:p-8 flex flex-col justify-between min-h-[290px]"
                >
                  {/* Animated radial rays */}
                  <div className="pointer-events-none absolute inset-0 opacity-20 bg-[repeating-conic-gradient(from_0deg_at_55%_50%,rgba(255,255,255,0.12)_0deg_8deg,transparent_8deg_20deg)]" />

                  {/* Floating animated balls/orbs */}
                  <div className="pointer-events-none hidden sm:block">
                    {activeSlide.balls.map((b, i) => (
                      <motion.div
                        key={b.label}
                        animate={{
                          y: [0, i % 2 === 0 ? -12 : 12, 0],
                          rotate: [0, i % 2 === 0 ? 6 : -6, 0],
                        }}
                        transition={{ duration: 3.2 + i * 0.4, repeat: Infinity, ease: 'easeInOut' }}
                        style={{ top: b.top, left: b.left }}
                        className={`absolute w-14 h-14 rounded-full bg-gradient-to-br ${b.bg} flex items-center justify-center font-black text-white text-sm shadow-[0_10px_28px_rgba(0,0,0,0.55)] border border-white/25`}
                      >
                        <span className="absolute top-1.5 left-3 w-3 h-1.5 rounded-full bg-white/35" />
                        {b.label}
                      </motion.div>
                    ))}
                  </div>

                  {/* Top welcome & quick controls */}
                  <div className="relative z-10 flex items-center justify-between gap-2 mb-3">
                    <span className="text-xs text-gray-300 bg-black/30 backdrop-blur-sm border border-white/10 rounded-full px-3 py-1">
                      {t('dashboard.welcome')}, <strong className="text-white">{user.full_name?.split(' ')[0]}</strong> · {user.player_id}
                    </span>

                    <div className="flex items-center gap-1.5 lg:hidden">
                      <button
                        type="button"
                        onClick={() => setSlideIdx((s) => (s - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)}
                        className="w-8 h-8 rounded-lg bg-black/50 hover:bg-black/80 border border-white/15 flex items-center justify-center text-white"
                        aria-label="Previous slide"
                      >
                        <FaChevronLeft size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setSlideIdx((s) => (s + 1) % HERO_SLIDES.length)}
                        className="w-8 h-8 rounded-lg bg-black/50 hover:bg-black/80 border border-white/15 flex items-center justify-center text-white"
                        aria-label="Next slide"
                      >
                        <FaChevronRight size={12} />
                      </button>
                    </div>
                  </div>

                  {/* Main Hero Text & CTA */}
                  <div className="relative z-10 max-w-xl my-auto">
                    <p className="text-xs sm:text-sm font-black tracking-widest text-white/80 uppercase mb-1">
                      {activeSlide.eyebrow}
                    </p>
                    <h1 className="text-4xl sm:text-5xl font-black italic tracking-tight leading-none mb-2">
                      <span className="bg-gradient-to-b from-white via-gray-100 to-gray-400 bg-clip-text text-transparent">
                        {activeSlide.brandPrefix}
                      </span>{' '}
                      <span className={activeSlide.accentColor}>{activeSlide.brandAccent}</span>
                    </h1>
                    <p className={`text-xs sm:text-sm font-extrabold uppercase tracking-wide mb-2 ${activeSlide.accentColor}`}>
                      {activeSlide.subtitle}
                    </p>
                    <p className="text-gray-200 text-xs sm:text-sm mb-5 max-w-md">
                      {activeSlide.detail}
                    </p>

                    <div className="flex flex-wrap items-center gap-3">
                      <Link
                        href={activeSlide.href}
                        className="px-6 py-2.5 rounded-xl bg-[#49b675] hover:bg-[#3aa466] text-white font-black text-sm shadow-[0_6px_20px_rgba(73,182,117,0.45)] transition-all hover:scale-105 inline-flex items-center gap-2"
                      >
                        {activeSlide.ctaLabel}
                      </Link>
                      <Link
                        href="/games"
                        className="px-5 py-2.5 rounded-xl bg-black/45 hover:bg-black/70 border border-white/20 text-white font-bold text-sm transition-colors inline-flex items-center gap-2"
                      >
                        <FaGamepad size={14} /> {t('nav.games') || 'Games'}
                      </Link>
                      {wallet?.pending_deposit > 0 && (
                        <Link href="/wallet" className="text-xs text-yellow-300 hover:underline">
                          + {parseFloat(wallet.pending_deposit).toFixed(2)} ETB pending
                        </Link>
                      )}
                    </div>
                  </div>

                  {/* Slide dots */}
                  <div className="relative z-10 flex items-center gap-2 mt-4">
                    {HERO_SLIDES.map((s, idx) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSlideIdx(idx)}
                        aria-label={`Slide ${idx + 1}`}
                        className={`h-1.5 rounded-full transition-all ${
                          idx === slideIdx ? 'w-7 bg-[#49b675]' : 'w-2 bg-white/30 hover:bg-white/60'
                        }`}
                      />
                    ))}
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Right Overlay: Top Winners Panel (Daily / Monthly) */}
            <aside className="lg:w-80 bg-[#0b1320]/95 backdrop-blur-md border-t lg:border-t-0 lg:border-l border-white/10 flex flex-col">
              {/* Prev / Next arrows + DAILY / MONTHLY tabs */}
              <div className="flex items-center justify-between px-3 pt-2.5 pb-1 border-b border-white/10">
                <div className="grid grid-cols-2 flex-1 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setWinnersTab('daily')}
                    className={`py-2 border-b-2 transition-colors ${
                      winnersTab === 'daily'
                        ? 'text-white border-[#49b675]'
                        : 'text-gray-400 border-transparent hover:text-gray-200'
                    }`}
                  >
                    DAILY
                  </button>
                  <button
                    type="button"
                    onClick={() => setWinnersTab('monthly')}
                    className={`py-2 border-b-2 transition-colors ${
                      winnersTab === 'monthly'
                        ? 'text-white border-[#49b675]'
                        : 'text-gray-400 border-transparent hover:text-gray-200'
                    }`}
                  >
                    MONTHLY
                  </button>
                </div>
                <div className="hidden lg:flex items-center gap-1 ml-2">
                  <button
                    type="button"
                    onClick={() => setSlideIdx((s) => (s - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)}
                    className="w-7 h-7 rounded bg-[#142033] hover:bg-[#1e2f4a] border border-white/10 flex items-center justify-center text-gray-300"
                    aria-label="Previous banner"
                  >
                    <FaChevronLeft size={10} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSlideIdx((s) => (s + 1) % HERO_SLIDES.length)}
                    className="w-7 h-7 rounded bg-[#142033] hover:bg-[#1e2f4a] border border-white/10 flex items-center justify-center text-gray-300"
                    aria-label="Next banner"
                  >
                    <FaChevronRight size={10} />
                  </button>
                </div>
              </div>

              <div className="px-3 py-1.5 text-[11px] font-bold text-gray-400 border-b border-white/5">
                Top Winners
              </div>

              <div className="flex-1 max-h-60 overflow-y-auto divide-y divide-white/5">
                {winnerList.length === 0 ? (
                  <div className="p-6 text-center text-xs text-gray-500">
                    No winners recorded in this period yet. Play to claim the top spot!
                  </div>
                ) : (
                  winnerList.map((w) => (
                    <Link
                      key={w.id}
                      href={w.route || '/games'}
                      className="flex items-center justify-between gap-2.5 px-3 py-2 hover:bg-white/5 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-11 h-8 rounded-lg flex items-center justify-center text-[10px] font-black flex-shrink-0 ${
                            w.game_type === 'Keno'
                              ? 'bg-[#173629] border border-[#49b675]/50 text-[#6ee7a0]'
                              : 'bg-navy-800 border border-gold-500/40 text-gold-400'
                          }`}
                        >
                          {w.game_type === 'Keno' ? 'KENO' : 'BINGO'}
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11px] text-gray-300 font-mono truncate">{w.player_label}</p>
                          <p className="text-xs font-black text-[#4ade80]">
                            {parseFloat(w.amount || 0).toLocaleString()} ETB
                          </p>
                          {w.created_at && (
                            <p className="text-[10px] text-gray-500">
                              {format(new Date(w.created_at), 'dd/MM/yyyy, HH:mm')}
                            </p>
                          )}
                        </div>
                      </div>
                      <FaExternalLinkAlt size={10} className="text-gray-400 flex-shrink-0" />
                    </Link>
                  ))
                )}
              </div>
            </aside>
          </div>
        </div>

        {/* 2. Unified Games Lobby (Category Filter + Search + Direct Play Cards) */}
        <GamesShowcase
          rooms={rooms}
          kenoInfo={kenoInfo}
          onJoinRoom={handleJoinRoom}
          onWatchRoom={handleWatchRoom}
          loading={loading}
          noRoomsText={t('dashboard.noRooms')}
        />

        {/* 3. Player Stats */}
        {stats && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
            {[
              { label: t('dashboard.gamesPlayed'), value: stats.games_played, icon: <FaGamepad />, color: 'text-blue-400' },
              { label: 'Games Won', value: stats.games_won, icon: <FaTrophy />, color: 'text-gold-400' },
              { label: t('dashboard.totalWinnings'), value: parseFloat(stats.total_prize_won || 0).toFixed(2), icon: <FaCoins />, color: 'text-green-400' },
              { label: t('wallet.totalDeposited'), value: parseFloat(wallet?.total_deposited || 0).toFixed(2), icon: <FaArrowDown />, color: 'text-purple-400' },
            ].map((s, i) => (
              <motion.div key={s.label} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.1 + i * 0.04 }} className="stat-card">
                <div className={`text-lg ${s.color}`}>{s.icon}</div>
                <div className="stat-value text-lg">{s.value}</div>
                <div className="stat-label text-xs">{s.label}</div>
              </motion.div>
            ))}
          </div>
        )}

        {/* 4. Recent Games & Profile / Transactions */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2">
            {recentGames.length > 0 ? (
              <div className="card">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-bold text-white flex items-center gap-2">
                    <FaHistory size={16} className="text-gray-400" /> Recent Games
                  </h2>
                  <Link href="/profile" className="text-gold-400 text-sm hover:text-gold-300">View all →</Link>
                </div>
                <div className="space-y-2">
                  {recentGames.map((game) => (
                    <div key={game.id} className="flex items-center justify-between py-2 border-b border-navy-700 last:border-0">
                      <div>
                        <p className="text-sm font-medium text-white">{game.room_name}</p>
                        <p className="text-xs text-gray-500">{game.total_players} {t('rooms.players')} · {game.numbers_called_count || 0} {t('game.numbersCalled')}</p>
                      </div>
                      <div className="text-right">
                        {game.is_winner
                          ? <div className="text-green-400 font-bold text-sm">+{parseFloat(game.prize_won).toFixed(2)} ETB</div>
                          : <div className="text-gray-500 text-sm">-{parseFloat(game.entry_fee_paid).toFixed(2)} ETB</div>}
                        <div className={`text-xs ${game.is_winner ? 'text-green-500' : 'text-gray-600'}`}>
                          {game.is_winner ? '🏆 Won' : 'Played'}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="card text-center py-8">
                <p className="text-gray-400 text-sm mb-3">No recent games yet. Pick any game above to start playing!</p>
                <Link href="/games" className="btn-primary inline-flex items-center gap-2 text-sm py-2 px-4">
                  <FaTh size={14} /> Browse Games
                </Link>
              </div>
            )}
          </div>

          <div className="space-y-4">
            <div className="card">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-12 h-12 bg-gold-gradient rounded-full flex items-center justify-center">
                  <span className="text-navy-950 font-black text-lg">{user.full_name?.[0]}</span>
                </div>
                <div>
                  <p className="font-bold text-white">{user.full_name}</p>
                  <p className="text-xs text-gray-400">{user.player_id}</p>
                </div>
              </div>
              <Link href="/profile" className="btn-secondary w-full flex items-center justify-center gap-2 text-sm py-2">
                <FaUser size={12} /> {t('profile.editProfile')}
              </Link>
            </div>

            {recentTx.length > 0 && (
              <div className="card">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-bold text-white text-sm">{t('wallet.transactions')}</h3>
                  <Link href="/wallet" className="text-gold-400 text-xs">View all →</Link>
                </div>
                <div className="space-y-2">
                  {recentTx.slice(0, 4).map((tx) => (
                    <div key={tx.id} className="flex justify-between items-center py-1.5 border-b border-navy-700 last:border-0">
                      <div>
                        <p className="text-xs font-medium text-white capitalize">{tx.transaction_type.replace('_', ' ')}</p>
                        <p className="text-xs text-gray-600">{formatDistanceToNow(new Date(tx.created_at), { addSuffix: true })}</p>
                      </div>
                      <span className={`text-xs font-bold ${['deposit','prize_win','refund','bonus','demo_credit','platform_commission'].includes(tx.transaction_type) ? 'text-green-400' : 'text-red-400'}`}>
                        {['deposit','prize_win','refund','bonus','demo_credit','platform_commission'].includes(tx.transaction_type) ? '+' : '-'}
                        {parseFloat(tx.amount).toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
