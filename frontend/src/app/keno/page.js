'use client';
import { useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import {
  FaTh, FaClock, FaCoins, FaRandom, FaTrash,
  FaTrophy, FaHistory, FaShieldAlt
} from 'react-icons/fa';
import { formatDistanceToNow } from 'date-fns';
import useAuthStore from '../../store/authStore';
import { useSocket } from '../../hooks/useSocket';
import Navbar from '../../components/layout/Navbar';
import api from '../../lib/api';
import { PageLoader } from '../../components/ui/LoadingSpinner';

const STAKE_PRESETS = [10, 20, 50, 100, 500, 1000];
const BOARD_NUMBERS = Array.from({ length: 80 }, (_, i) => i + 1);

function formatCountdown(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function KenoPage() {
  const router = useRouter();
  const { user, balance, isInitialized, initialize, refreshBalance } = useAuthStore();
  const socket = useSocket();

  const [loading, setLoading] = useState(true);
  const [currentRound, setCurrentRound] = useState(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [revealedNumbers, setRevealedNumbers] = useState([]);
  const [recentRounds, setRecentRounds] = useState([]);
  const [myTickets, setMyTickets] = useState([]);
  const [paytable, setPaytable] = useState({});
  const [limits, setLimits] = useState({ minStake: 10, maxStake: 5000, maxSpots: 10, drawCount: 20 });

  const [selectedNumbers, setSelectedNumbers] = useState([]);
  const [quickPickCount, setQuickPickCount] = useState(5);
  const [stake, setStake] = useState('20');
  const [placing, setPlacing] = useState(false);

  useEffect(() => { initialize(); }, []);

  useEffect(() => {
    if (!isInitialized) return;
    if (!user) {
      router.push('/login');
      return;
    }
    loadState();
  }, [isInitialized, user]);

  const applyState = (data) => {
    if (!data) return;
    setCurrentRound(data.currentRound || null);
    setRemainingSeconds(data.remainingSeconds || 0);
    setRevealedNumbers(data.revealedNumbers || []);
    if (data.recentRounds) setRecentRounds(data.recentRounds);
    if (data.myTickets) setMyTickets(data.myTickets);
    if (data.paytable) setPaytable(data.paytable);
    if (data.limits) setLimits(data.limits);
  };

  const loadState = async () => {
    try {
      const res = await api.get('/keno/state');
      if (res.data.success) {
        applyState(res.data.data);
      }
    } catch {
      toast.error('Failed to load Keno state');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!socket || !user) return;

    const joinKeno = () => socket.emit('keno:join');
    if (socket.connected) joinKeno();

    const onState = (data) => applyState(data);
    const onCountdown = (data) => {
      if (typeof data.remainingSeconds === 'number') {
        setRemainingSeconds(data.remainingSeconds);
      }
    };
    const onRoundStats = (data) => {
      if (data.round) setCurrentRound(data.round);
    };
    const onDrawingStarted = (data) => {
      setRevealedNumbers([]);
      setCurrentRound((prev) => prev ? {
        ...prev,
        id: data.roundId,
        round_number: data.roundNumber,
        status: 'drawing',
        total_tickets: data.totalTickets,
        total_staked: data.totalStaked,
      } : prev);
      toast(`Keno Round #${data.roundNumber} draw starting!`, { duration: 3000 });
    };
    const onBallDrawn = (data) => {
      setRevealedNumbers(data.drawnNumbers || []);
    };
    const onRoundCompleted = (data) => {
      if (data.round) {
        setCurrentRound(data.round);
        if (data.round.drawn_numbers) setRevealedNumbers(data.round.drawn_numbers);
        setRecentRounds((prev) => [
          {
            id: data.round.id,
            round_number: data.round.round_number,
            drawn_numbers: data.round.drawn_numbers,
            total_tickets: data.round.total_tickets,
            total_staked: data.round.total_staked,
            total_payout: data.round.total_payout,
            completed_at: data.round.completed_at || new Date().toISOString(),
          },
          ...prev.filter((r) => r.id !== data.round.id),
        ].slice(0, 10));
      }
    };
    const onTicketsSettled = (data) => {
      refreshBalance();
      if (data.totalWon > 0) {
        toast.success(`🏆 Keno Win! +${parseFloat(data.totalWon).toFixed(2)} ETB on Round #${data.roundNumber}`, { duration: 7000 });
      }
      if (Array.isArray(data.tickets)) {
        setMyTickets((prev) => {
          const settledMap = new Map(data.tickets.map((t) => [t.id, t]));
          return prev.map((t) => settledMap.has(t.id) ? { ...t, ...settledMap.get(t.id), round_status: 'completed' } : t);
        });
      }
    };
    const onNewRound = (data) => {
      setRevealedNumbers([]);
      if (data.round) setCurrentRound(data.round);
      if (typeof data.remainingSeconds === 'number') setRemainingSeconds(data.remainingSeconds);
    };

    socket.on('connect', joinKeno);
    socket.on('keno:state', onState);
    socket.on('keno:countdown', onCountdown);
    socket.on('keno:round_stats', onRoundStats);
    socket.on('keno:drawing_started', onDrawingStarted);
    socket.on('keno:ball_drawn', onBallDrawn);
    socket.on('keno:round_completed', onRoundCompleted);
    socket.on('keno:tickets_settled', onTicketsSettled);
    socket.on('keno:new_round', onNewRound);

    return () => {
      socket.emit('keno:leave');
      socket.off('connect', joinKeno);
      socket.off('keno:state', onState);
      socket.off('keno:countdown', onCountdown);
      socket.off('keno:round_stats', onRoundStats);
      socket.off('keno:drawing_started', onDrawingStarted);
      socket.off('keno:ball_drawn', onBallDrawn);
      socket.off('keno:round_completed', onRoundCompleted);
      socket.off('keno:tickets_settled', onTicketsSettled);
      socket.off('keno:new_round', onNewRound);
    };
  }, [socket, user]);

  const isAdmin = user && ['admin', 'superadmin'].includes(user.role);
  const selectedSet = useMemo(() => new Set(selectedNumbers), [selectedNumbers]);
  const drawnSet = useMemo(() => new Set(revealedNumbers), [revealedNumbers]);

  const toggleNumber = (num) => {
    if (selectedSet.has(num)) {
      setSelectedNumbers((prev) => prev.filter((n) => n !== num));
      return;
    }
    if (selectedNumbers.length >= limits.maxSpots) {
      toast.error(`Maximum ${limits.maxSpots} numbers per ticket`);
      return;
    }
    setSelectedNumbers((prev) => [...prev, num].sort((a, b) => a - b));
  };

  const handleQuickPick = () => {
    const count = Math.min(Math.max(1, quickPickCount), limits.maxSpots);
    const pool = [...BOARD_NUMBERS];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    setSelectedNumbers(pool.slice(0, count).sort((a, b) => a - b));
  };

  const handlePlaceBet = async () => {
    if (isAdmin) {
      toast.error('Administrators cannot place Keno bets.');
      return;
    }
    if (currentRound?.status !== 'betting') {
      toast.error('Wait for the next betting round to open.');
      return;
    }
    if (selectedNumbers.length < 1) {
      toast.error('Pick at least 1 number.');
      return;
    }
    const numStake = parseFloat(stake);
    if (!Number.isFinite(numStake) || numStake < limits.minStake || numStake > limits.maxStake) {
      toast.error(`Stake must be between ${limits.minStake} and ${limits.maxStake} ETB.`);
      return;
    }
    if (parseFloat(balance || 0) < numStake) {
      toast.error(`Insufficient balance. Need ${numStake.toFixed(2)} ETB.`);
      return;
    }

    setPlacing(true);
    try {
      const res = await api.post('/keno/bet', {
        numbers: selectedNumbers,
        stake: numStake,
      });
      if (res.data.success) {
        const { ticket, round } = res.data.data;
        toast.success(`Ticket placed on Round #${round.round_number}!`);
        setCurrentRound(round);
        setMyTickets((prev) => [{ ...ticket, round_number: round.round_number, round_status: round.status }, ...prev]);
        refreshBalance();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to place Keno ticket');
    } finally {
      setPlacing(false);
    }
  };

  if (!isInitialized || !user) return <PageLoader />;
  if (loading) return <><Navbar /><PageLoader /></>;

  const spots = selectedNumbers.length;
  const activePaytable = spots > 0 ? (paytable[spots] || {}) : {};
  const numericStake = Number.isFinite(parseFloat(stake)) ? Math.max(0, parseFloat(stake)) : 0;
  const maxMultiplier = Object.values(activePaytable).reduce((max, m) => Math.max(max, m), 0);
  const currentRoundTickets = myTickets.filter((t) => t.round_id === currentRound?.id);

  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {isAdmin && (
          <div className="mb-6 bg-red-950/40 border border-red-800/50 rounded-2xl p-4 flex items-center gap-3">
            <FaShieldAlt className="text-red-400 flex-shrink-0" size={20} />
            <p className="text-red-300 text-sm">
              Administrators cannot place Keno bets. Use the <Link href="/admin" className="text-gold-400 hover:underline">Admin Dashboard</Link> to manage the platform.
            </p>
          </div>
        )}

        {/* Top Live Round Header */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-gradient-to-br from-navy-800 to-navy-900 border border-gold-500/40 rounded-2xl p-5 mb-6 shadow-gold"
        >
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="inline-flex items-center gap-1.5 bg-gold-500/15 border border-gold-500/30 rounded-full px-3 py-0.5 text-xs font-bold text-gold-400">
                  <FaTh size={11} /> ETHIO KENO · 1–80
                </span>
                {currentRound?.status === 'betting' && (
                  <span className="inline-flex items-center gap-1.5 bg-green-500/15 border border-green-500/30 rounded-full px-3 py-0.5 text-xs font-bold text-green-400">
                    <span className="w-2 h-2 bg-green-400 rounded-full animate-pulse" /> BETTING OPEN
                  </span>
                )}
                {currentRound?.status === 'drawing' && (
                  <span className="inline-flex items-center gap-1.5 bg-yellow-500/15 border border-yellow-500/30 rounded-full px-3 py-0.5 text-xs font-bold text-yellow-400">
                    <span className="w-2 h-2 bg-yellow-400 rounded-full animate-ping" /> DRAWING {revealedNumbers.length}/20
                  </span>
                )}
                {currentRound?.status === 'completed' && (
                  <span className="inline-flex items-center gap-1.5 bg-blue-500/15 border border-blue-500/30 rounded-full px-3 py-0.5 text-xs font-bold text-blue-300">
                    ROUND COMPLETE · NEXT STARTING
                  </span>
                )}
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-white">
                Keno Round #{currentRound?.round_number || '—'}
              </h1>
              <p className="text-xs sm:text-sm text-gray-400 mt-0.5">
                Pick 1–{limits.maxSpots} numbers · 20 balls drawn every 3 minutes · Stake {limits.minStake}–{limits.maxStake} ETB
              </p>
            </div>

            <div className="flex items-center gap-4 flex-wrap">
              <div className="bg-navy-950/80 border border-navy-700 rounded-xl px-4 py-2.5 text-center min-w-[115px]">
                <p className="text-[11px] text-gray-400 flex items-center justify-center gap-1">
                  <FaClock size={10} /> {currentRound?.status === 'betting' ? 'Draw In' : 'Draw Status'}
                </p>
                <p className="text-2xl font-black font-mono text-gold-400">
                  {currentRound?.status === 'betting'
                    ? formatCountdown(remainingSeconds)
                    : currentRound?.status === 'drawing'
                      ? `${revealedNumbers.length}/20`
                      : '00:00'}
                </p>
              </div>
              <div className="bg-navy-950/80 border border-navy-700 rounded-xl px-4 py-2.5 text-center">
                <p className="text-[11px] text-gray-400">Round Tickets</p>
                <p className="text-xl font-black text-white">{currentRound?.total_tickets || 0}</p>
              </div>
              <div className="bg-navy-950/80 border border-navy-700 rounded-xl px-4 py-2.5 text-center">
                <p className="text-[11px] text-gray-400">Round Pool</p>
                <p className="text-xl font-black text-green-400">{parseFloat(currentRound?.total_staked || 0).toFixed(0)} ETB</p>
              </div>
            </div>
          </div>

          {/* Live Drawn Balls Strip */}
          {revealedNumbers.length > 0 && (
            <div className="mt-4 pt-4 border-t border-navy-700">
              <p className="text-xs font-semibold text-gray-400 mb-2">
                Drawn Numbers ({revealedNumbers.length} / 20)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {revealedNumbers.map((num) => {
                  const isHit = selectedSet.has(num);
                  return (
                    <motion.span
                      key={num}
                      initial={{ scale: 0.5, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-black ${
                        isHit
                          ? 'bg-green-500 text-navy-950 ring-2 ring-gold-400'
                          : 'bg-gold-gradient text-navy-950'
                      }`}
                    >
                      {num}
                    </motion.span>
                  );
                })}
              </div>
            </div>
          )}
        </motion.div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
          {/* 1-80 Number Board */}
          <div className="lg:col-span-2 card">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-lg font-bold text-white">Select 1–{limits.maxSpots} Numbers</h2>
                <p className="text-xs text-gray-400">
                  Selected: <span className="text-gold-400 font-bold">{spots} / {limits.maxSpots}</span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={quickPickCount}
                  onChange={(e) => setQuickPickCount(Number(e.target.value))}
                  className="bg-navy-900 border border-navy-600 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  aria-label="Quick pick count"
                >
                  {Array.from({ length: limits.maxSpots }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>{n} {n === 1 ? 'Spot' : 'Spots'}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleQuickPick}
                  className="btn-secondary text-xs py-1.5 px-3 flex items-center gap-1.5"
                >
                  <FaRandom size={11} /> Quick Pick
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedNumbers([])}
                  disabled={spots === 0}
                  className="bg-navy-900 hover:bg-navy-700 border border-navy-600 text-gray-300 text-xs py-1.5 px-3 rounded-xl flex items-center gap-1.5 disabled:opacity-40"
                >
                  <FaTrash size={10} /> Clear
                </button>
              </div>
            </div>

            <div className="grid grid-cols-8 sm:grid-cols-10 gap-1.5 sm:gap-2">
              {BOARD_NUMBERS.map((num) => {
                const isSelected = selectedSet.has(num);
                const isDrawn = drawnSet.has(num);
                const isMatch = isSelected && isDrawn;

                let tileClass = 'bg-navy-900 border-navy-700 text-gray-300 hover:border-gold-500/60 hover:text-white';
                if (isMatch) {
                  tileClass = 'bg-green-500 border-green-300 text-navy-950 font-black ring-2 ring-gold-400 scale-105';
                } else if (isDrawn) {
                  tileClass = 'bg-gold-500/25 border-gold-400 text-gold-300 font-bold';
                } else if (isSelected) {
                  tileClass = 'bg-gold-gradient border-gold-300 text-navy-950 font-black shadow-gold';
                }

                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => toggleNumber(num)}
                    className={`aspect-square rounded-lg sm:rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center transition-all ${tileClass}`}
                  >
                    {num}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-4 mt-4 pt-3 border-t border-navy-700 text-xs text-gray-400">
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-gold-gradient inline-block" /> Selected
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-gold-500/25 border border-gold-400 inline-block" /> Drawn
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-green-500 ring-1 ring-gold-400 inline-block" /> Matched
              </span>
            </div>
          </div>

          {/* Bet Slip & Paytable */}
          <div className="space-y-4">
            <div className="card border border-gold-500/30">
              <h2 className="text-lg font-bold text-white mb-3 flex items-center gap-2">
                <FaCoins className="text-gold-400" size={16} /> Your Ticket
              </h2>

              <div className="mb-4">
                <p className="text-xs text-gray-400 mb-2">Picked Numbers ({spots}/{limits.maxSpots})</p>
                {spots === 0 ? (
                  <p className="text-xs text-gray-500 bg-navy-900 rounded-xl p-3 text-center">
                    Tap numbers on the board or use Quick Pick
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 bg-navy-900 rounded-xl p-3">
                    {selectedNumbers.map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => toggleNumber(n)}
                        title="Click to remove"
                        className="px-2.5 py-1 rounded-lg bg-gold-gradient text-navy-950 font-black text-xs"
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="mb-4">
                <label className="label">Stake ({limits.minStake} – {limits.maxStake} ETB)</label>
                <input
                  type="number"
                  min={limits.minStake}
                  max={limits.maxStake}
                  value={stake}
                  onChange={(e) => setStake(e.target.value)}
                  className="input-field mb-2"
                />
                <div className="grid grid-cols-3 gap-1.5">
                  {STAKE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setStake(String(preset))}
                      className={`py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                        Number(stake) === preset
                          ? 'bg-gold-500/20 border-gold-400 text-gold-300'
                          : 'bg-navy-900 border-navy-700 text-gray-300 hover:border-navy-500'
                      }`}
                    >
                      {preset} ETB
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-navy-900 rounded-xl p-3 mb-4 space-y-1 text-xs">
                <div className="flex justify-between text-gray-400">
                  <span>Your Balance</span>
                  <span className="text-gold-400 font-bold">{parseFloat(balance || 0).toFixed(2)} ETB</span>
                </div>
                <div className="flex justify-between text-gray-400">
                  <span>Max Potential Win</span>
                  <span className="text-green-400 font-bold">
                    {spots > 0 ? `${(numericStake * maxMultiplier).toFixed(2)} ETB (${maxMultiplier}x)` : '—'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={placing || isAdmin || currentRound?.status !== 'betting' || spots === 0}
                onClick={handlePlaceBet}
                className="btn-primary w-full py-3 disabled:opacity-50"
              >
                {currentRound?.status !== 'betting'
                  ? 'Drawing in Progress…'
                  : placing
                    ? 'Placing Ticket…'
                    : `Place Bet · ${numericStake.toFixed(0)} ETB`}
              </button>

              {parseFloat(balance || 0) < numericStake && (
                <p className="text-xs text-yellow-400 text-center mt-2">
                  Low balance? <Link href="/wallet" className="underline font-semibold">Deposit via TeleBirr →</Link>
                </p>
              )}
            </div>

            {/* Paytable */}
            <div className="card">
              <h3 className="font-bold text-white text-sm mb-2 flex items-center gap-2">
                <FaTrophy className="text-gold-400" size={14} />
                Paytable {spots > 0 ? `(${spots} ${spots === 1 ? 'Spot' : 'Spots'})` : ''}
              </h3>
              {spots === 0 ? (
                <p className="text-xs text-gray-500">Select numbers to preview multipliers and payouts.</p>
              ) : (
                <div className="space-y-1.5">
                  {Object.entries(activePaytable).map(([matches, mult]) => (
                    <div key={matches} className="flex items-center justify-between text-xs py-1 border-b border-navy-700 last:border-0">
                      <span className="text-gray-300">{matches} {Number(matches) === 1 ? 'Match' : 'Matches'}</span>
                      <span className="text-gold-400 font-bold">{mult}x</span>
                      <span className="text-green-400 font-bold">{(numericStake * mult).toFixed(2)} ETB</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Active Round Tickets + Ticket History & Recent Draws */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="card">
            <h2 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
              <FaHistory className="text-gray-400" size={16} /> My Keno Tickets
              {currentRoundTickets.length > 0 && (
                <span className="text-xs bg-gold-500/20 text-gold-400 px-2 py-0.5 rounded-full">
                  {currentRoundTickets.length} active this round
                </span>
              )}
            </h2>
            {myTickets.length === 0 ? (
              <p className="text-sm text-gray-500 text-center py-6">No Keno tickets yet.</p>
            ) : (
              <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                {myTickets.map((t) => {
                  const isCurrent = t.round_id === currentRound?.id;
                  const liveMatched = isCurrent
                    ? (t.selected_numbers || []).filter((n) => drawnSet.has(n))
                    : (t.matched_numbers || []);
                  return (
                    <div key={t.id} className="bg-navy-900 border border-navy-700 rounded-xl p-3">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-xs font-bold text-white">
                          Round #{t.round_number} · {t.spots} Spots · {parseFloat(t.stake).toFixed(0)} ETB
                        </span>
                        <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                          t.status === 'won'
                            ? 'bg-green-500/20 text-green-400'
                            : t.status === 'lost'
                              ? 'bg-gray-700/60 text-gray-400'
                              : t.status === 'refunded'
                                ? 'bg-blue-500/20 text-blue-300'
                                : 'bg-yellow-500/20 text-yellow-300'
                        }`}>
                          {t.status === 'won'
                            ? `+${parseFloat(t.payout).toFixed(2)} ETB (${t.multiplier}x)`
                            : t.status === 'pending'
                              ? `Pending (${liveMatched.length} hits)`
                              : t.status.toUpperCase()}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {(t.selected_numbers || []).map((n) => {
                          const hit = liveMatched.includes(n);
                          return (
                            <span
                              key={n}
                              className={`px-2 py-0.5 rounded text-xs font-bold ${
                                hit ? 'bg-green-500 text-navy-950' : 'bg-navy-800 text-gray-300'
                              }`}
                            >
                              {n}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="card">
            <h2 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
              <FaTrophy className="text-gold-400" size={16} /> Recent Draws
            </h2>
            {recentRounds.length === 0 ? (
              <p className="text-sm text-gray-500 text-center py-6">First draw results will appear here.</p>
            ) : (
              <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                {recentRounds.map((r) => (
                  <div key={r.id} className="bg-navy-900 border border-navy-700 rounded-xl p-3">
                    <div className="flex items-center justify-between text-xs mb-2">
                      <span className="font-bold text-white">Round #{r.round_number}</span>
                      <span className="text-gray-500">
                        {r.completed_at ? formatDistanceToNow(new Date(r.completed_at), { addSuffix: true }) : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {(r.drawn_numbers || []).map((n) => (
                        <span key={n} className="w-6 h-6 rounded-full bg-gold-500/20 border border-gold-500/30 text-gold-300 text-[11px] font-bold flex items-center justify-center">
                          {n}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
