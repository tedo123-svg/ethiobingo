'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { FaCoins, FaArrowDown, FaTrophy, FaGamepad, FaHistory, FaUser, FaStar, FaArrowRight, FaTh, FaClock } from 'react-icons/fa';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import useAuthStore from '../../store/authStore';
import Navbar from '../../components/layout/Navbar';
import RoomCard from '../../components/game/RoomCard';
import api from '../../lib/api';
import { PageLoader } from '../../components/ui/LoadingSpinner';
import { formatDistanceToNow } from 'date-fns';
import { useLanguage } from '../../lib/LanguageContext';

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

  const liveCount = rooms.filter(r => r.session_status === 'active').length;

  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* 1. Game Promotion Hero — First thing the player sees */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-gradient-to-br from-navy-800 via-navy-900 to-navy-950 border border-gold-500/40 rounded-2xl p-6 sm:p-8 mb-8 shadow-gold relative overflow-hidden"
        >
          <div className="absolute top-0 right-0 w-72 h-72 bg-gold-500/10 rounded-full -translate-y-32 translate-x-32 pointer-events-none" />
          <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <span className="inline-flex items-center gap-1.5 bg-gold-500/15 border border-gold-500/30 rounded-full px-3 py-1 text-xs font-semibold text-gold-400">
                  <FaStar size={11} /> {t('dashboard.promoBadge')}
                </span>
                {liveCount > 0 && (
                  <span className="inline-flex items-center gap-1.5 bg-green-500/15 border border-green-500/30 rounded-full px-3 py-1 text-xs font-semibold text-green-400">
                    <span className="w-2 h-2 bg-green-400 rounded-full animate-pulse" />
                    {liveCount} Live {liveCount === 1 ? 'Game' : 'Games'}
                  </span>
                )}
              </div>

              <p className="text-sm text-gray-400 mb-1">
                {t('dashboard.welcome')}, <span className="text-white font-semibold">{user.full_name?.split(' ')[0]}</span> · {user.player_id}
              </p>
              <h1 className="text-3xl sm:text-4xl font-black text-white leading-tight mb-3">
                {t('dashboard.promoTitle')}
              </h1>
              <p className="text-gray-300 text-sm sm:text-base mb-5">
                {t('dashboard.promoSubtitle')}
              </p>

              <div className="flex flex-wrap gap-2 text-xs text-gray-300">
                <span className="bg-navy-900/90 border border-navy-700 rounded-lg px-3 py-1.5">🎱 {t('dashboard.promoHighlight1')}</span>
                <span className="bg-navy-900/90 border border-navy-700 rounded-lg px-3 py-1.5">🏆 {t('dashboard.promoHighlight2')}</span>
                <span className="bg-navy-900/90 border border-navy-700 rounded-lg px-3 py-1.5">⚡ {t('dashboard.promoHighlight3')}</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row lg:flex-col gap-3 flex-shrink-0">
              <Link href="/rooms" className="btn-primary flex items-center justify-center gap-2 py-3 px-6 text-base whitespace-nowrap">
                <FaGamepad size={16} /> {t('dashboard.playNow')} <FaArrowRight size={13} />
              </Link>
              <Link href="/keno" className="btn-secondary flex items-center justify-center gap-2 py-2.5 px-6 text-sm whitespace-nowrap">
                <FaTh size={14} /> Play Keno (1–80)
              </Link>
              {wallet?.pending_deposit > 0 && (
                <Link href="/wallet" className="text-xs text-yellow-400 hover:underline text-center">
                  + {parseFloat(wallet.pending_deposit).toFixed(2)} ETB pending deposit
                </Link>
              )}
            </div>
          </div>
        </motion.div>

        {/* 2. Both Games Explained — Bingo & Keno */}
        <motion.section
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="mb-8"
        >
          <h2 className="text-xl font-black text-white mb-4 flex items-center gap-2">
            <FaStar className="text-gold-400" size={16} /> {t('dashboard.howGamesWork')}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="card border border-gold-500/30 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-2xl">🎱</span>
                    <h3 className="text-lg font-black text-white">{t('dashboard.bingoGuideTitle')}</h3>
                  </div>
                  <span className="text-xs font-semibold text-gold-400 bg-gold-500/10 border border-gold-500/30 rounded-full px-2.5 py-0.5">
                    {t('dashboard.bingoGuideEntry')}
                  </span>
                </div>
                <p className="text-sm text-gray-300 leading-relaxed">{t('dashboard.bingoGuideDesc')}</p>
              </div>
              <Link href="/rooms" className="btn-secondary inline-flex items-center justify-center gap-2 text-sm py-2 px-4 self-start">
                <FaGamepad size={13} /> {t('dashboard.bingoGuideBtn')} <FaArrowRight size={11} />
              </Link>
            </div>

            <div className="card border border-gold-500/30 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="w-8 h-8 rounded-lg bg-gold-gradient flex items-center justify-center text-navy-950">
                      <FaTh size={15} />
                    </span>
                    <h3 className="text-lg font-black text-white">{t('dashboard.kenoGuideTitle')}</h3>
                  </div>
                  <span className="text-xs font-semibold text-green-400 bg-green-500/10 border border-green-500/30 rounded-full px-2.5 py-0.5">
                    {t('dashboard.kenoGuideEntry')}
                  </span>
                </div>
                <p className="text-sm text-gray-300 leading-relaxed">{t('dashboard.kenoGuideDesc')}</p>
              </div>
              <Link href="/keno" className="btn-primary inline-flex items-center justify-center gap-2 text-sm py-2 px-4 self-start">
                <FaTh size={13} /> {t('dashboard.kenoGuideBtn')} <FaArrowRight size={11} />
              </Link>
            </div>
          </div>
        </motion.section>

        {/* 3. Available Games — Right below */}
        <motion.section
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="mb-8"
        >
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-2xl font-black text-white flex items-center gap-2">
              <FaGamepad className="text-gold-400" size={20} /> {t('dashboard.availableGames')}
            </h2>
            <Link href="/rooms" className="text-gold-400 text-sm font-medium hover:text-gold-300 flex items-center gap-1">
              {t('dashboard.viewAllRooms')} <FaArrowRight size={12} />
            </Link>
          </div>

          {/* Featured Live Keno Game Card */}
          <Link
            href="/keno"
            className="group block rounded-2xl overflow-hidden border border-[#2c5243] hover:border-[#49b675] transition-all mb-4 shadow-xl"
            style={{
              background:
                'radial-gradient(ellipse 75% 90% at 50% 15%, rgba(45, 165, 102, 0.42), rgba(10, 19, 21, 0.98) 72%), #0b1416',
            }}
          >
            <div className="p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-5">
              <div className="flex flex-col sm:flex-row items-center gap-5 text-center sm:text-left">
                {/* FastKeno 80 Ball emblem matching promo artwork */}
                <div className="relative flex flex-col items-center justify-center px-4 py-2 rounded-xl bg-[#0b1517]/70 border border-[#24473a] overflow-hidden flex-shrink-0">
                  <div className="text-xl sm:text-2xl font-black italic tracking-tight leading-none select-none flex items-center">
                    <span className="bg-gradient-to-b from-white via-gray-200 to-gray-400 bg-clip-text text-transparent">
                      FAST
                    </span>
                    <span className="text-[#52c97e] ml-0.5">KENO</span>
                  </div>
                  <div className="mt-2 w-12 h-12 rounded-full flex items-center justify-center text-white font-black text-lg relative bg-[radial-gradient(circle_at_30%_28%,#6ee7a0,#15803d_65%,#052e16)] shadow-[0_6px_18px_rgba(73,182,117,0.45)] border border-emerald-300/40">
                    <span className="absolute top-1.5 left-2.5 w-3 h-1.5 rounded-full bg-white/35 pointer-events-none" />
                    80
                  </div>
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-1.5">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-[#49b675]/20 text-[#6ee7a0] border border-[#49b675]/40">
                      FASTKENO
                    </span>
                    <span className="flex items-center gap-1 text-xs text-[#52c97e] font-semibold">
                      <span className="w-2 h-2 bg-[#49b675] rounded-full animate-pulse" />
                      LIVE 1-MIN ROUNDS
                    </span>
                    {kenoInfo?.currentRound && (
                      <span className="text-xs text-gray-400 flex items-center gap-1">
                        <FaClock size={10} /> Round #{kenoInfo.currentRound.round_number}
                      </span>
                    )}
                  </div>
                  <h3 className="text-xl font-black text-white">Keno (1–80)</h3>
                  <p className="text-sm text-gray-300 mt-0.5">
                    Pick 1–10 numbers · Stake 10–5,000 ETB · 2-spot 1 hit returns 1x · Win up to 10,000x!
                  </p>
                </div>
              </div>

              <span className="px-6 py-2.5 rounded-xl bg-[#49b675] group-hover:bg-[#3ca366] text-white font-black text-sm flex items-center justify-center gap-2 whitespace-nowrap shadow-[0_4px_16px_rgba(73,182,117,0.35)] transition-colors">
                <FaTh size={14} /> Play Keno <FaArrowRight size={12} />
              </span>
            </div>
          </Link>

          {loading && rooms.length === 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="card h-56 animate-pulse bg-navy-800/60" />
              ))}
            </div>
          ) : rooms.length === 0 ? (
            <div className="card text-center py-8 text-gray-400">
              {t('dashboard.noRooms')}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {rooms.map((room) => (
                <RoomCard
                  key={room.id}
                  room={room}
                  onJoin={handleJoinRoom}
                  onWatch={handleWatchRoom}
                  isJoining={false}
                  disabled={false}
                />
              ))}
            </div>
          )}
        </motion.section>

        {stats && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
            {[
              { label: t('dashboard.gamesPlayed'), value: stats.games_played, icon: <FaGamepad />, color: 'text-blue-400' },
              { label: 'Games Won', value: stats.games_won, icon: <FaTrophy />, color: 'text-gold-400' },
              { label: t('dashboard.totalWinnings'), value: parseFloat(stats.total_prize_won || 0).toFixed(2), icon: <FaCoins />, color: 'text-green-400' },
              { label: t('wallet.totalDeposited'), value: parseFloat(wallet?.total_deposited || 0).toFixed(2), icon: <FaArrowDown />, color: 'text-purple-400' },
            ].map((s, i) => (
              <motion.div key={s.label} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.2 + i * 0.05 }} className="stat-card">
                <div className={`text-lg ${s.color}`}>{s.icon}</div>
                <div className="stat-value text-lg">{s.value}</div>
                <div className="stat-label text-xs">{s.label}</div>
              </motion.div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.3 }} className="lg:col-span-2">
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
                <p className="text-gray-400 text-sm mb-3">No recent games yet. Join a room above to start playing!</p>
                <Link href="/rooms" className="btn-primary inline-flex items-center gap-2 text-sm py-2 px-4">
                  <FaGamepad size={14} /> {t('dashboard.playNow')}
                </Link>
              </div>
            )}
          </motion.div>

          <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.4 }} className="space-y-4">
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
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-400">KYC</span>
                  <span className={user.is_kyc_verified ? 'text-green-400' : 'text-yellow-400'}>
                    {user.is_kyc_verified ? '✓ Verified' : 'Pending'}
                  </span>
                </div>
              </div>
              <Link href="/profile" className="btn-secondary w-full mt-4 flex items-center justify-center gap-2 text-sm py-2">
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
          </motion.div>
        </div>
      </main>
    </div>
  );
}

