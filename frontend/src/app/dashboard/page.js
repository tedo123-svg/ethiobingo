'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { FaCoins, FaArrowUp, FaArrowDown, FaTrophy, FaGamepad, FaHistory, FaUser } from 'react-icons/fa';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import useAuthStore from '../../store/authStore';
import Navbar from '../../components/layout/Navbar';
import api from '../../lib/api';
import { PageLoader } from '../../components/ui/LoadingSpinner';
import { formatDistanceToNow } from 'date-fns';

export default function DashboardPage() {
  const router = useRouter();
  const { user, balance, initialize, isInitialized, refreshBalance } = useAuthStore();
  const [wallet, setWallet] = useState(null);
  const [stats, setStats] = useState(null);
  const [recentGames, setRecentGames] = useState([]);
  const [recentTx, setRecentTx] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { initialize(); }, []);
  useEffect(() => {
    if (isInitialized && !user) router.push('/login');
    if (isInitialized && user) loadData();
  }, [isInitialized, user]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [walletRes, statsRes, gamesRes, txRes] = await Promise.all([
        api.get('/wallet'),
        api.get('/wallet/stats'),
        api.get('/profile/game-history?limit=5'),
        api.get('/wallet/transactions?limit=5'),
      ]);
      if (walletRes.data.success) setWallet(walletRes.data.data);
      if (statsRes.data.success) setStats(statsRes.data.data);
      if (gamesRes.data.success) setRecentGames(gamesRes.data.data.games || []);
      if (txRes.data.success) setRecentTx(txRes.data.data.transactions || []);
      refreshBalance();
    } catch (err) {
      toast.error('Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  };

  if (!isInitialized || !user) return <PageLoader />;
  if (loading) return <><Navbar /><PageLoader /></>;

  const tierOrder = ['bronze', 'silver', 'gold', 'diamond'];

  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Welcome */}
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="mb-8">
          <h1 className="text-3xl font-black text-white">
            Welcome back, <span className="text-gold-gradient">{user.full_name?.split(' ')[0]}!</span>
          </h1>
          <p className="text-gray-400 mt-1">Player ID: {user.player_id} · Let's play some Bingo!</p>
        </motion.div>

        {/* Wallet card */}
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}
          className="bg-gradient-to-br from-navy-800 to-navy-900 border border-gold-500/30 rounded-2xl p-6 mb-8 shadow-gold relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-gold-500/5 rounded-full -translate-y-32 translate-x-32" />
          <div className="relative">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <p className="text-gray-400 text-sm mb-1">Available Balance</p>
                <div className="text-5xl font-black text-gold-400">{parseFloat(balance || 0).toFixed(2)}</div>
                <div className="text-gold-600 text-lg font-medium">ETB</div>
                {wallet?.pending_deposit > 0 && (
                  <p className="text-xs text-yellow-400 mt-2">
                    + {parseFloat(wallet.pending_deposit).toFixed(2)} ETB pending deposit
                  </p>
                )}
              </div>
              <div className="flex gap-3">
                <Link href="/wallet#deposit" className="btn-primary flex items-center gap-2">
                  <FaArrowDown size={14} /> Deposit
                </Link>
                <Link href="/wallet#withdraw" className="btn-secondary flex items-center gap-2">
                  <FaArrowUp size={14} /> Withdraw
                </Link>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Stats grid */}
        {stats && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
            {[
              { label: 'Games Played', value: stats.games_played, icon: <FaGamepad />, color: 'text-blue-400' },
              { label: 'Games Won', value: stats.games_won, icon: <FaTrophy />, color: 'text-gold-400' },
              { label: 'Total Won (ETB)', value: parseFloat(stats.total_prize_won || 0).toFixed(2), icon: <FaCoins />, color: 'text-green-400' },
              { label: 'Total Deposited', value: parseFloat(wallet?.total_deposited || 0).toFixed(2), icon: <FaArrowDown />, color: 'text-purple-400' },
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
          {/* Quick play */}
          <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.3 }}
            className="lg:col-span-2">
            <div className="card">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-white">Quick Play</h2>
                <Link href="/rooms" className="text-gold-400 text-sm hover:text-gold-300">View all →</Link>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { name: 'Bronze Bingo', tier: 'bronze', fee: 20, color: '#CD7F32', border: 'border-amber-700/40' },
                  { name: 'Silver Bingo', tier: 'silver', fee: 50, color: '#C0C0C0', border: 'border-gray-500/40' },
                  { name: 'Gold Bingo', tier: 'gold', fee: 100, color: '#FFD700', border: 'border-yellow-600/40' },
                  { name: 'Diamond Bingo', tier: 'diamond', fee: 500, color: '#B9F2FF', border: 'border-cyan-600/40' },
                ].map((room) => (
                  <Link key={room.tier} href={`/rooms`}
                    className={`bg-navy-900 border ${room.border} rounded-xl p-4 hover:bg-navy-800 transition-all group`}>
                    <div className="text-2xl mb-2">🎱</div>
                    <div className="font-bold text-white group-hover:text-gold-400 transition-colors text-sm">{room.name}</div>
                    <div className="text-gold-400 font-black">{room.fee} ETB</div>
                    <div className="text-xs text-gray-500 mt-1">entry fee</div>
                  </Link>
                ))}
              </div>
            </div>

            {/* Recent games */}
            {recentGames.length > 0 && (
              <div className="card mt-4">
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
                        <p className="text-xs text-gray-500">
                          {game.total_players} players · {game.numbers_called_count || 0} numbers called
                        </p>
                      </div>
                      <div className="text-right">
                        {game.is_winner ? (
                          <div className="text-green-400 font-bold text-sm">+{parseFloat(game.prize_won).toFixed(2)} ETB</div>
                        ) : (
                          <div className="text-gray-500 text-sm">-{parseFloat(game.entry_fee_paid).toFixed(2)} ETB</div>
                        )}
                        <div className={`text-xs ${game.is_winner ? 'text-green-500' : 'text-gray-600'}`}>
                          {game.is_winner ? '🏆 Won' : 'Played'}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </motion.div>

          {/* Sidebar */}
          <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.4 }}
            className="space-y-4">
            {/* Profile */}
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
                  <span className="text-gray-400">KYC Status</span>
                  <span className={user.is_kyc_verified ? 'text-green-400' : 'text-yellow-400'}>
                    {user.is_kyc_verified ? '✓ Verified' : 'Pending'}
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-400">Account</span>
                  <span className="text-green-400">Active</span>
                </div>
              </div>
              <Link href="/profile" className="btn-secondary w-full mt-4 flex items-center justify-center gap-2 text-sm py-2">
                <FaUser size={12} /> Edit Profile
              </Link>
            </div>

            {/* Recent transactions */}
            {recentTx.length > 0 && (
              <div className="card">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-bold text-white text-sm">Transactions</h3>
                  <Link href="/wallet" className="text-gold-400 text-xs">View all →</Link>
                </div>
                <div className="space-y-2">
                  {recentTx.slice(0, 4).map((tx) => (
                    <div key={tx.id} className="flex justify-between items-center py-1.5 border-b border-navy-700 last:border-0">
                      <div>
                        <p className="text-xs font-medium text-white capitalize">{tx.transaction_type.replace('_', ' ')}</p>
                        <p className="text-xs text-gray-600">
                          {formatDistanceToNow(new Date(tx.created_at), { addSuffix: true })}
                        </p>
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
