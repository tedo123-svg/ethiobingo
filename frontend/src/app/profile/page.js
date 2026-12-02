'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { FaUser, FaGamepad, FaTrophy, FaHistory, FaShieldAlt, FaBan, FaChevronDown, FaChevronUp } from 'react-icons/fa';
import toast from 'react-hot-toast';
import { formatDistanceToNow } from 'date-fns';
import useAuthStore from '../../store/authStore';
import Navbar from '../../components/layout/Navbar';
import Modal from '../../components/ui/Modal';
import api from '../../lib/api';
import { PageLoader } from '../../components/ui/LoadingSpinner';
import { useLanguage } from '../../lib/LanguageContext';

// ── Mini card preview ──────────────────────────────────────────────────────
const COLS = ['B','I','N','G','O'];
const colBg = { B:'bg-blue-600', I:'bg-purple-600', N:'bg-green-600', G:'bg-amber-500', O:'bg-red-600' };

function getWinCells(card, pattern, calledNumbers) {
  if (!card || !pattern) return new Set();
  const called = new Set(calledNumbers || []);
  const ok = n => n === 0 || called.has(n);
  const cells = new Set();
  if (pattern === 'horizontal') {
    for (let r = 0; r < 5; r++) {
      if (COLS.every(c => ok(card[c]?.[r]))) { COLS.forEach(c => cells.add(`${c}-${r}`)); break; }
    }
  } else if (pattern === 'vertical') {
    for (const c of COLS) {
      if (card[c]?.every(ok)) { card[c].forEach((_,r) => cells.add(`${c}-${r}`)); break; }
    }
  } else if (pattern === 'diagonal') {
    if ([0,1,2,3,4].every(i => ok(card[COLS[i]]?.[i]))) {
      [0,1,2,3,4].forEach(i => cells.add(`${COLS[i]}-${i}`));
    } else {
      [0,1,2,3,4].forEach(i => cells.add(`${COLS[4-i]}-${i}`));
    }
  } else if (pattern === 'four_corners') {
    ['B-0','O-0','B-4','O-4'].forEach(c => cells.add(c));
  } else {
    COLS.forEach(c => [0,1,2,3,4].forEach(r => cells.add(`${c}-${r}`)));
  }
  return cells;
}

function CardPreview({ card, calledNumbers, pattern, isWinner }) {
  if (!card) return <p className="text-xs text-gray-600 italic">Card data not available</p>;
  const called = new Set(calledNumbers || []);
  const winCells = isWinner ? getWinCells(card, pattern, calledNumbers) : new Set();

  return (
    <div className="inline-block">
      <div className="grid grid-cols-5 gap-0.5 mb-0.5">
        {COLS.map(c => (
          <div key={c} className={`${colBg[c]} text-white text-[9px] font-black h-5 flex items-center justify-center rounded-sm`}>{c}</div>
        ))}
      </div>
      <div className="grid grid-cols-5 gap-0.5">
        {Array.from({length:5},(_,r) => COLS.map(c => {
          const num = card[c]?.[r];
          const isFree = num === 0;
          const isWin = winCells.has(`${c}-${r}`);
          const isCalled = isFree || called.has(num);
          return (
            <div key={`${c}-${r}`}
              className={`w-6 h-6 flex items-center justify-center text-[9px] font-bold rounded-sm
                ${isFree ? 'bg-green-500 text-white' :
                  isWin ? 'bg-gold-500 text-navy-950 ring-1 ring-gold-300' :
                  isCalled ? 'bg-navy-700 text-gray-300' : 'bg-navy-900 text-gray-600'}`}>
              {isFree ? '★' : num}
            </div>
          );
        }))}
      </div>
      {isWinner && pattern && (
        <p className="text-center text-[9px] text-gold-400 font-bold mt-0.5 capitalize">★ {pattern.replace('_',' ')}</p>
      )}
      {!isWinner && (
        <p className="text-center text-[9px] text-gray-600 mt-0.5">Lost</p>
      )}
    </div>
  );
}

export default function ProfilePage() {
  const router = useRouter();
  const { user, isInitialized, initialize, balance } = useAuthStore();
  const { t } = useLanguage();
  const [gameHistory, setGameHistory] = useState([]);
  const [ghPage, setGhPage] = useState(1);
  const [ghPagination, setGhPagination] = useState({});
  const [loading, setLoading] = useState(true);
  const [expandedRow, setExpandedRow] = useState(null); // game id with expanded card
  const [profileForm, setProfileForm] = useState({ email: '' });
  const [saving, setSaving] = useState(false);
  const [showSelfExclude, setShowSelfExclude] = useState(false);
  const [exDays, setExDays] = useState(30);
  const [submittingEx, setSubmittingEx] = useState(false);
  const [walletStats, setWalletStats] = useState(null);

  useEffect(() => { initialize(); }, []);
  useEffect(() => {
    if (isInitialized && !user) router.push('/login');
    if (isInitialized && user) {
      setProfileForm({ email: user.email || '' });
      loadAll();
    }
  }, [isInitialized, user]);

  useEffect(() => { if (user) loadGameHistory(); }, [ghPage]);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [statsRes] = await Promise.all([api.get('/wallet/stats')]);
      if (statsRes.data.success) setWalletStats(statsRes.data.data);
      await loadGameHistory();
    } catch {}
    finally { setLoading(false); }
  };

  const loadGameHistory = async () => {
    try {
      const res = await api.get(`/profile/game-history?page=${ghPage}&limit=10`);
      if (res.data.success) {
        setGameHistory(res.data.data.games);
        setGhPagination(res.data.data.pagination);
      }
    } catch {}
  };

  const handleSaveProfile = async () => {
    setSaving(true);
    try {
      const res = await api.patch('/profile/update', profileForm);
      if (res.data.success) toast.success('Profile updated');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update profile');
    } finally { setSaving(false); }
  };

  const handleSelfExclude = async () => {
    setSubmittingEx(true);
    try {
      const res = await api.patch('/profile/self-exclude', { days: exDays });
      if (res.data.success) {
        toast.success(`Self-exclusion active for ${exDays} days`);
        setShowSelfExclude(false);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed');
    } finally { setSubmittingEx(false); }
  };

  if (!isInitialized || !user) return <PageLoader />;
  if (loading) return <><Navbar /><PageLoader /></>;

  const winRate = walletStats?.games_played > 0
    ? ((walletStats.games_won / walletStats.games_played) * 100).toFixed(1)
    : '0.0';

  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="text-3xl font-black text-white mb-8">{t('profile.title')}</h1>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left: profile info */}
          <div className="space-y-5">
            {/* Avatar + info */}
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="card text-center">
              <div className="w-20 h-20 bg-gold-gradient rounded-full flex items-center justify-center mx-auto mb-4 shadow-gold">
                <span className="text-navy-950 font-black text-3xl">{user.full_name?.[0]}</span>
              </div>
              <h2 className="text-xl font-black text-white">{user.full_name}</h2>
              <p className="text-gold-400 font-medium">{user.player_id}</p>
              <p className="text-gray-500 text-sm mt-1">{user.phone_number}</p>
              <div className="flex justify-center gap-2 mt-3">
                <span className={`status-badge ${user.is_kyc_verified ? 'status-approved' : 'status-pending'}`}>
                  {user.is_kyc_verified ? t('profile.kycVerified') : t('profile.kycPending')}
                </span>
                <span className="status-badge status-active">{t('profile.active')}</span>
              </div>
            </motion.div>

            {/* Stats */}
            {walletStats && (
              <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="card">
                <h3 className="font-bold text-white mb-4">{t('profile.gameStats')}</h3>
                <div className="space-y-3">
                  {[
                    { label: t('profile.gamesPlayed'), value: walletStats.games_played, icon: <FaGamepad className="text-blue-400" /> },
                    { label: t('profile.gamesWon'), value: walletStats.games_won, icon: <FaTrophy className="text-gold-400" /> },
                    { label: t('profile.winRate'), value: `${winRate}%`, icon: <FaShieldAlt className="text-green-400" /> },
                    { label: t('profile.totalPrizes'), value: `${parseFloat(walletStats.total_prize_won || 0).toFixed(2)} ${t('etb')}`, icon: <FaHistory className="text-purple-400" /> },
                  ].map((s) => (
                    <div key={s.label} className="flex items-center justify-between py-2 border-b border-navy-700 last:border-0">
                      <span className="flex items-center gap-2 text-sm text-gray-400">{s.icon} {s.label}</span>
                      <span className="font-bold text-white text-sm">{s.value}</span>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}

            {/* Edit profile */}
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="card">
              <h3 className="font-bold text-white mb-4">{t('profile.editProfile')}</h3>
              <div className="space-y-3">
                <div>
                  <label className="label text-xs">{t('profile.emailAddress')}</label>
                  <input
                    type="email" placeholder="your@email.com"
                    value={profileForm.email}
                    onChange={(e) => setProfileForm({ email: e.target.value })}
                    className="input-field"
                  />
                </div>
                <button onClick={handleSaveProfile} disabled={saving} className="btn-primary w-full text-sm py-2.5">
                  {saving ? t('profile.saving') : t('profile.saveChanges')}
                </button>
              </div>
            </motion.div>

            {/* Responsible gaming */}
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} className="card border-red-900/50">
              <h3 className="font-bold text-white mb-3 flex items-center gap-2">
                <FaBan className="text-red-400" size={14} /> {t('profile.responsibleGaming')}
              </h3>
              <p className="text-xs text-gray-400 mb-3">
                {t('profile.selfExcludeDesc')}
              </p>
              <button onClick={() => setShowSelfExclude(true)} className="btn-danger w-full text-sm py-2.5">
                {t('profile.selfExclude')}
              </button>
            </motion.div>
          </div>

          {/* Right: game history */}
          <div className="lg:col-span-2">
            <div className="card">
              <h2 className="text-lg font-bold text-white mb-5 flex items-center gap-2">
                <FaHistory className="text-gray-400" /> {t('profile.gameHistory')}
              </h2>

              {gameHistory.length === 0 ? (
                <div className="text-center py-16">
                  <FaGamepad className="text-gray-700 mx-auto mb-3" size={40} />
                  <p className="text-gray-500">{t('profile.noGamesPlayed')}</p>
                  <Link href="/rooms" className="text-gold-400 text-sm mt-2 hover:text-gold-300 inline-block">{t('profile.browseRooms')}</Link>
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead>
                        <tr className="border-b border-navy-700">
                          <th className="table-header text-left">{t('profile.room')}</th>
                          <th className="table-header text-center">{t('profile.players')}</th>
                          <th className="table-header text-right">{t('profile.entry')}</th>
                          <th className="table-header text-right">{t('profile.result')}</th>
                          <th className="table-header text-right hidden sm:table-cell">{t('profile.date')}</th>
                          <th className="table-header text-center">{t('profile.card')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {gameHistory.map((game) => (
                          <>
                            <tr key={game.id} className="table-row cursor-pointer hover:bg-navy-700/50"
                              onClick={() => setExpandedRow(expandedRow === game.id ? null : game.id)}>
                              <td className="table-cell">
                                <div>
                                  <p className="font-medium text-white">{game.room_name}</p>
                                  <span className={`text-xs capitalize tier-badge ${
                                    game.tier === 'bronze' ? 'badge-bronze' :
                                    game.tier === 'silver' ? 'badge-silver' :
                                    game.tier === 'gold' ? 'badge-gold' : 'badge-diamond'
                                  }`}>{game.tier}</span>
                                </div>
                              </td>
                              <td className="table-cell text-center">{game.total_players}</td>
                              <td className="table-cell text-right text-red-400 font-medium">
                                -{parseFloat(game.entry_fee_paid).toFixed(2)}
                              </td>
                              <td className="table-cell text-right">
                                {game.is_winner ? (
                                  <span className="text-green-400 font-bold">+{parseFloat(game.prize_won).toFixed(2)} ETB 🏆</span>
                                ) : (
                                  <span className="text-gray-500">—</span>
                                )}
                              </td>
                              <td className="table-cell text-right text-gray-500 text-xs hidden sm:table-cell">
                                {formatDistanceToNow(new Date(game.joined_at), { addSuffix: true })}
                              </td>
                              <td className="table-cell text-center">
                                <button className="text-gray-500 hover:text-gold-400 transition-colors">
                                  {expandedRow === game.id ? <FaChevronUp size={12} /> : <FaChevronDown size={12} />}
                                </button>
                              </td>
                            </tr>
                            <AnimatePresence>
                              {expandedRow === game.id && (
                                <motion.tr key={`${game.id}-card`}
                                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                                  <td colSpan={6} className="px-4 py-4 bg-navy-900/50">
                                    <div className="flex flex-wrap items-start gap-6">
                                      <CardPreview
                                        card={game.card}
                                        calledNumbers={game.called_numbers}
                                        pattern={game.winning_pattern}
                                        isWinner={game.is_winner}
                                      />
                                      <div className="text-sm space-y-1">
                                        {game.card_number && <p className="text-gray-400">Card <span className="text-white font-bold">#{game.card_number}</span></p>}
                                        {game.numbers_called_count > 0 && <p className="text-gray-400">{game.numbers_called_count} numbers called</p>}
                                        {game.is_winner && game.winning_pattern && (
                                          <p className="text-gold-400 font-bold capitalize">🏆 Won with {game.winning_pattern.replace('_',' ')}</p>
                                        )}
                                        {!game.is_winner && <p className="text-gray-500">Did not win this round</p>}
                                      </div>
                                    </div>
                                  </td>
                                </motion.tr>
                              )}
                            </AnimatePresence>
                          </>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination */}
                  {ghPagination.pages > 1 && (
                    <div className="flex items-center justify-between mt-4 pt-4 border-t border-navy-700">
                      <button disabled={ghPage <= 1} onClick={() => setGhPage(p => p - 1)}
                        className="btn-secondary text-sm py-1.5 px-3 disabled:opacity-40">{t('wallet.prev')}</button>
                      <span className="text-sm text-gray-400">
                        {t('wallet.pageOf').replace('{page}', ghPage).replace('{pages}', ghPagination.pages)}
                      </span>
                      <button disabled={ghPage >= ghPagination.pages} onClick={() => setGhPage(p => p + 1)}
                        className="btn-secondary text-sm py-1.5 px-3 disabled:opacity-40">{t('wallet.next')}</button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Self-exclude modal */}
      <Modal isOpen={showSelfExclude} onClose={() => setShowSelfExclude(false)} title={t('profile.selfExclude')}>
        <div className="space-y-5">
          <div className="bg-red-950/30 border border-red-800/50 rounded-xl p-4">
            <p className="text-red-300 text-sm">
              {t('profile.selfExcludeModalDesc')}
            </p>
          </div>
          <div>
            <label className="label">{t('profile.excludeDuration')}</label>
            <select value={exDays} onChange={(e) => setExDays(Number(e.target.value))} className="input-field">
              <option value={7}>{t('profile.days7')}</option>
              <option value={30}>{t('profile.days30')}</option>
              <option value={90}>{t('profile.days90')}</option>
              <option value={365}>{t('profile.days365')}</option>
            </select>
          </div>
          <button onClick={handleSelfExclude} disabled={submittingEx} className="btn-danger w-full">
            {submittingEx ? t('profile.saving') : `${t('profile.confirmSelfExclude')} (${exDays})`}
          </button>
        </div>
      </Modal>
    </div>
  );
}

