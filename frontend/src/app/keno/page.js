'use client';
import { useEffect, useState, useMemo, useCallback, useRef, memo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FaPlay, FaHistory, FaCheckCircle, FaChartBar, FaCrown,
  FaRandom, FaTrash, FaShieldAlt, FaClock, FaCoins, FaBars, FaTimes
} from 'react-icons/fa';
import { format } from 'date-fns';
import useAuthStore from '../../store/authStore';
import { useSocket } from '../../hooks/useSocket';
import { useLanguage } from '../../lib/LanguageContext';
import Navbar from '../../components/layout/Navbar';
import NotificationBell from '../../components/layout/NotificationBell';
import api from '../../lib/api';
import { PageLoader } from '../../components/ui/LoadingSpinner';

const STAKE_PRESETS = [2, 10, 20, 50, 100, 500];
const BOARD_NUMBERS = Array.from({ length: 80 }, (_, i) => i + 1);
const TEN_SLOTS = Array.from({ length: 10 }, (_, i) => i);
const ELEVEN_HITS = Array.from({ length: 11 }, (_, i) => i);
const EMPTY_SET = new Set();

function formatCountdown(seconds, spaced = false) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  const sep = spaced ? ' : ' : ':';
  return `${String(mins).padStart(2, '0')}${sep}${String(secs).padStart(2, '0')}`;
}

const KenoCountdownValue = memo(function KenoCountdownValue({ socket, roundId, initialSeconds, spaced = false }) {
  const [seconds, setSeconds] = useState(initialSeconds || 0);

  useEffect(() => {
    setSeconds(initialSeconds || 0);
  }, [roundId, initialSeconds]);

  useEffect(() => {
    if (!socket) return;
    const onCountdown = (data) => {
      if (typeof data.remainingSeconds === 'number') {
        setSeconds(data.remainingSeconds);
      }
    };
    socket.on('keno:countdown', onCountdown);
    return () => socket.off('keno:countdown', onCountdown);
  }, [socket]);

  return <>{formatCountdown(seconds, spaced)}</>;
});

const KenoBoardCell = memo(function KenoBoardCell({ num, isSelected, isDrawn, isHot, isCold, onToggle }) {
  const isMatch = isSelected && isDrawn;
  let cellClasses = 'bg-[#0e1618] border-transparent lg:bg-[#1b2629] lg:border-[#263438] text-gray-200 hover:bg-[#1a272a] lg:hover:bg-[#233236] lg:hover:border-[#49b675]/60';
  if (isMatch) {
    cellClasses = 'bg-[#34d399] border-white text-[#062217] font-black ring-2 ring-white z-10';
  } else if (isSelected) {
    cellClasses = 'bg-[#49b675] border-[#6ee7a0] text-white font-black ring-1 ring-[#6ee7a0]';
  } else if (isDrawn) {
    cellClasses = 'bg-[#3e8e60] border-[#5cc98a] text-white font-bold';
  }

  return (
    <button
      type="button"
      onClick={() => onToggle(num)}
      className={`relative aspect-square rounded border text-[15px] sm:text-base font-bold flex items-center justify-center touch-manipulation select-none active:scale-95 ${cellClasses}`}
    >
      {(isHot || isCold) && !isSelected && !isDrawn && (
        <span
          className={`absolute top-1 left-1 w-1.5 h-1.5 rounded-full ${
            isHot ? 'bg-red-400' : 'bg-sky-400'
          }`}
        />
      )}
      {num}
    </button>
  );
});

function FastKenoLogo({ size = 'md' }) {
  const textSize = size === 'lg' ? 'text-3xl sm:text-4xl' : 'text-xl sm:text-2xl';
  return (
    <span className={`inline-flex items-center font-black italic tracking-tight select-none ${textSize}`}>
      <span className="bg-gradient-to-b from-white via-gray-200 to-gray-400 bg-clip-text text-transparent">
        FAST
      </span>
      <span className="text-[#52c97e] ml-0.5">KEN</span>
      <span className="inline-flex items-center justify-center rounded-full bg-[#52c97e] text-[#0c1718] w-[0.82em] h-[0.82em] ml-0.5 shadow-[0_0_12px_rgba(82,201,126,0.45)]">
        <FaPlay className="w-[0.42em] h-[0.42em] ml-[0.06em]" />
      </span>
    </span>
  );
}

function KenoBall({ number, isHit = false, large = false }) {
  return (
    <motion.div
      initial={large ? { scale: 0.3, y: -16, opacity: 0 } : { scale: 0.5, opacity: 0 }}
      animate={{ scale: 1, y: 0, opacity: 1 }}
      exit={large ? { scale: 0.65, opacity: 0, transition: { duration: 0.12 } } : undefined}
      transition={large ? { type: 'spring', stiffness: 380, damping: 22 } : { duration: 0.25 }}
      className={`rounded-full flex items-center justify-center font-black select-none relative ${
        large ? 'w-16 h-16 text-2xl' : 'w-8 h-8 sm:w-9 sm:h-9 text-xs sm:text-sm'
      } ${
        isHit
          ? 'bg-[radial-gradient(circle_at_30%_28%,#4ade80,#15803d_68%,#052e16)] text-white ring-2 ring-emerald-300 shadow-[0_0_20px_rgba(74,222,128,0.7)]'
          : large
            ? 'bg-[radial-gradient(circle_at_30%_28%,#255c44,#0f2a20_68%,#06130e)] text-[#4ade80] ring-1 ring-[#49b675]/60 shadow-[0_0_18px_rgba(73,182,117,0.35)]'
            : 'bg-[radial-gradient(circle_at_30%_28%,#475569,#16222f_68%,#070d14)] text-white border border-slate-500/40 shadow-[0_4px_12px_rgba(0,0,0,0.6)]'
      }`}
    >
      <span className="absolute top-1.5 left-2.5 w-2.5 h-1 rounded-full bg-white/30 pointer-events-none" />
      {number}
    </motion.div>
  );
}

const TicketCard = memo(function TicketCard({ ticket, playerLabel, drawnSet, isCurrentRound, t }) {
  const nums = ticket.selected_numbers || [];
  const matchedList = isCurrentRound
    ? nums.filter((n) => drawnSet.has(n))
    : (ticket.matched_numbers || []);
  const matchedSet = new Set(matchedList);
  const stake = parseFloat(ticket.stake || 0);
  const payout = parseFloat(ticket.payout || 0);
  const isWon = ticket.status === 'won' && payout > 0;

  return (
    <div
      className={`rounded-xl border p-2.5 ${
        isWon
          ? 'bg-[#193529]/70 border-[#49b675]/60'
          : 'bg-[#172225] border-[#26363a]'
      }`}
    >
      <div className="flex items-center justify-between text-[11px] mb-2">
        <span className="font-semibold text-[#6bd492]">{playerLabel}</span>
        <span className="text-gray-400 font-mono">
          {ticket.round_number
            ? `#${ticket.round_number}`
            : `${ticket.spots} ${Number(ticket.spots) === 1 ? t('keno.spot') : t('keno.spots')}`}
        </span>
      </div>

      {/* 10-slot mini number row */}
      <div className="grid grid-cols-10 gap-1 mb-2">
        {TEN_SLOTS.map((idx) => {
          const val = nums[idx];
          if (val === undefined) {
            return <div key={idx} className="aspect-square rounded bg-[#10181a] border border-[#1f2d30]" />;
          }
          const isHit = matchedSet.has(val);
          return (
            <div
              key={idx}
              className={`aspect-square rounded flex items-center justify-center text-[10px] font-bold ${
                isHit
                  ? 'bg-[#49b675] text-white ring-1 ring-[#6ee7a0]/60'
                  : 'bg-[#2a3a3e] text-gray-200 border border-[#3a4d52]'
              }`}
            >
              {val}
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-[#233236]">
        <span className="text-gray-300 font-medium">
          {t('keno.bet')} <span className="text-white font-bold">{stake.toLocaleString()}</span>
        </span>
        {ticket.status === 'pending' ? (
          <span className="text-amber-400 font-semibold">
            {matchedList.length > 0
              ? `${matchedList.length} ${matchedList.length > 1 ? t('keno.hits') : t('keno.hit')}`
              : t('keno.waiting')}
          </span>
        ) : isWon ? (
          <span className="text-[#52c97e] font-black">
            {payout.toLocaleString()} ({parseFloat(ticket.multiplier || 0)}x)
          </span>
        ) : ticket.status === 'refunded' ? (
          <span className="text-sky-400 font-semibold">{t('keno.refunded')}</span>
        ) : (
          <span className="text-gray-500 font-medium">0</span>
        )}
      </div>
    </div>
  );
});

const KenoTicketFeed = memo(function KenoTicketFeed({
  feedTab,
  liveTickets,
  myTickets,
  paytable,
  drawnSet,
  currentRoundId,
  playerId,
  expanded = false,
  t,
}) {
  const myCurrentRoundTickets = useMemo(
    () => myTickets.filter((ticket) => ticket.round_id === currentRoundId),
    [myTickets, currentRoundId]
  );
  const myCurrentIds = useMemo(
    () => new Set(myCurrentRoundTickets.map((ticket) => ticket.id)),
    [myCurrentRoundTickets]
  );
  const orderedMyTickets = useMemo(() => {
    const others = myTickets.filter((ticket) => ticket.round_id !== currentRoundId);
    return [...myCurrentRoundTickets, ...others].slice(0, 15);
  }, [myTickets, myCurrentRoundTickets, currentRoundId]);

  const myLabelCount = myCurrentRoundTickets.length;

  return (
    <div className={`space-y-2 overflow-y-auto pr-1 ${expanded ? 'max-h-[56vh] lg:max-h-[340px]' : 'max-h-[340px]'}`}>
      {feedTab === 'all' && (
        myCurrentRoundTickets.length === 0 && liveTickets.length === 0 ? (
          <p className="text-xs text-gray-500 text-center py-6">{t('keno.noRoundTickets')}</p>
        ) : (
          <>
            {myCurrentRoundTickets.map((ticket, idx) => (
              <TicketCard
                key={ticket.id}
                ticket={ticket}
                playerLabel={`${myLabelCount - idx} ${t('keno.myTicket')}`}
                drawnSet={drawnSet}
                isCurrentRound={true}
                t={t}
              />
            ))}
            {liveTickets
              .filter((ticket) => !myCurrentIds.has(ticket.id))
              .map((ticket) => (
                <TicketCard
                  key={ticket.id}
                  ticket={ticket}
                  playerLabel={ticket.player_label}
                  drawnSet={drawnSet}
                  isCurrentRound={ticket.round_id === currentRoundId}
                  t={t}
                />
              ))}
          </>
        )
      )}

      {feedTab === 'my' && (
        orderedMyTickets.length === 0 ? (
          <p className="text-xs text-gray-500 text-center py-6">{t('keno.noMyTickets')}</p>
        ) : (
          orderedMyTickets.map((ticket, idx) => {
            const isCurr = ticket.round_id === currentRoundId;
            const label = isCurr
              ? `${myLabelCount - idx} ${t('keno.myTicket')}`
              : (ticket.round_number ? `${playerId} · #${ticket.round_number}` : playerId);
            return (
              <TicketCard
                key={ticket.id}
                ticket={ticket}
                playerLabel={label}
                drawnSet={drawnSet}
                isCurrentRound={isCurr}
                t={t}
              />
            );
          })
        )
      )}

      {feedTab === 'paytable' && (
        <div className="space-y-1.5">
          {Object.entries(paytable).map(([sp, map]) => (
            <div key={sp} className="bg-[#172225] border border-[#243438] rounded-lg p-2">
              <p className="text-[11px] font-bold text-white mb-1">{sp} {Number(sp) === 1 ? t('keno.spot') : t('keno.spots')}</p>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(map).map(([hit, mult]) => (
                  <span key={hit} className="text-[10px] bg-[#0e1618] border border-[#233236] rounded px-1.5 py-0.5 text-gray-300">
                    {hit}→<span className="text-[#52c97e] font-bold">{mult}x</span>
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
});

const KenoHistoryFeed = memo(function KenoHistoryFeed({ myTickets, t }) {
  return (
    <div className="p-3 space-y-2 max-h-[640px] overflow-y-auto">
      {myTickets.length === 0 ? (
        <p className="text-xs text-gray-500 text-center py-10">{t('keno.noHistory')}</p>
      ) : (
        myTickets.map((ticket) => (
          <TicketCard
            key={ticket.id}
            ticket={ticket}
            playerLabel={`#${ticket.round_number}`}
            drawnSet={new Set(ticket.drawn_numbers || [])}
            isCurrentRound={false}
            t={t}
          />
        ))
      )}
    </div>
  );
});

const KenoLeadersFeed = memo(function KenoLeadersFeed({ leaders, t }) {
  return (
    <div className="p-3 space-y-2 max-h-[620px] overflow-y-auto">
      {leaders.length === 0 ? (
        <p className="text-xs text-gray-500 text-center py-8">{t('keno.noWinningTickets')}</p>
      ) : (
        leaders.map((l, idx) => (
          <div
            key={l.id}
            className="bg-[#172225] border border-[#243438] rounded-xl p-2.5 flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-black flex-shrink-0 ${
                idx === 0
                  ? 'bg-amber-400 text-black'
                  : idx === 1
                    ? 'bg-gray-300 text-black'
                    : idx === 2
                      ? 'bg-amber-700 text-white'
                      : 'bg-[#223135] text-gray-300'
              }`}>
                {idx + 1}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">
                  {l.player_label} <span className="text-gray-500 font-mono">#{l.round_number}</span>
                </p>
                <p className="text-[10px] text-gray-400">
                  {l.matches_count}/{l.spots} {t('keno.hits')} · {l.multiplier}x ({t('keno.bet')} {l.stake})
                </p>
              </div>
            </div>
            <span className="text-xs font-black text-[#52c97e] whitespace-nowrap">
              +{l.payout.toLocaleString()} {t('etb')}
            </span>
          </div>
        ))
      )}
    </div>
  );
});

const KenoResultsFeed = memo(function KenoResultsFeed({
  currentRound,
  revealedCount,
  recentRounds,
  selectedSet,
  t,
}) {
  return (
    <div className="p-2.5">
      <div className="flex items-center justify-between text-[11px] text-gray-400 px-2 pb-2 border-b border-[#1f2e32]">
        <span>{t('keno.drawId')}</span>
        <span>{t('keno.combination')}</span>
      </div>

      <div className="divide-y divide-[#1d2b2e] max-h-[600px] overflow-y-auto pr-0.5">
        {currentRound && currentRound.status !== 'completed' && (
          <div className="py-2 px-1.5 flex items-center justify-between gap-2 bg-[#162326]/60">
            <div className="flex items-center gap-1.5 min-w-[72px]">
              <FaCheckCircle className="text-[#49b675] flex-shrink-0" size={12} />
              <span className="text-xs font-mono text-[#6bd492] font-bold">
                #{currentRound.round_number}
              </span>
            </div>
            <div className="flex-1 bg-[#1e2d31] rounded py-1 text-center text-[11px] font-bold text-gray-200 tracking-wider">
              {currentRound.status === 'drawing'
                ? `${t('keno.drawing')} ${revealedCount}/20`
                : t('keno.wait')}
            </div>
          </div>
        )}

        {recentRounds.length === 0 ? (
          <p className="text-xs text-gray-500 text-center py-8">{t('keno.noCompletedDraws')}</p>
        ) : (
          recentRounds.map((r) => (
            <div key={r.id} className="py-2 px-1 flex items-center justify-between gap-2">
              <div className="min-w-[74px]">
                <div className="flex items-center gap-1">
                  <FaCheckCircle className="text-[#49b675] flex-shrink-0" size={11} />
                  <span className="text-[11px] font-mono text-[#6bd492] font-bold">
                    #{r.round_number}
                  </span>
                </div>
                {r.completed_at && (
                  <p className="text-[10px] text-gray-500 pl-4 font-mono">
                    {format(new Date(r.completed_at), 'HH:mm:ss')}
                  </p>
                )}
              </div>
              <div className="grid grid-cols-10 gap-0.5 flex-1">
                {(r.drawn_numbers || []).map((n) => {
                  const isPicked = selectedSet.has(n);
                  return (
                    <span
                      key={n}
                      className={`h-5 rounded flex items-center justify-center text-[10px] font-bold ${
                        isPicked
                          ? 'bg-[#49b675] text-white'
                          : 'bg-[#1e2b2e] text-gray-300'
                      }`}
                    >
                      {n}
                    </span>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
});

const KenoStatsFeed = memo(function KenoStatsFeed({
  hotNumbers,
  coldNumbers,
  recentCount,
  selectedSet,
  onToggle,
  t,
}) {
  return (
    <div className="p-3 space-y-4 max-h-[620px] overflow-y-auto">
      <div>
        <h3 className="text-xs font-bold text-red-400 uppercase tracking-wider mb-2">
          {t('keno.hotNumbers')} ({t('keno.lastDraws').replace('{count}', recentCount)})
        </h3>
        <div className="grid grid-cols-5 gap-1.5">
          {hotNumbers.map(([num, count]) => (
            <button
              key={num}
              type="button"
              onClick={() => onToggle(num)}
              className={`p-1.5 rounded-lg border text-center transition-colors ${
                selectedSet.has(num)
                  ? 'bg-[#49b675] border-[#6ee7a0] text-white'
                  : 'bg-[#182528] border-[#26383c] text-gray-200 hover:border-red-400/60'
              }`}
            >
              <p className="text-sm font-black">{num}</p>
              <p className="text-[10px] text-gray-400">{count}x</p>
            </button>
          ))}
        </div>
      </div>

      <div>
        <h3 className="text-xs font-bold text-sky-400 uppercase tracking-wider mb-2">
          {t('keno.coldNumbers')} ({t('keno.lastDraws').replace('{count}', recentCount)})
        </h3>
        <div className="grid grid-cols-5 gap-1.5">
          {coldNumbers.map(([num, count]) => (
            <button
              key={num}
              type="button"
              onClick={() => onToggle(num)}
              className={`p-1.5 rounded-lg border text-center transition-colors ${
                selectedSet.has(num)
                  ? 'bg-[#49b675] border-[#6ee7a0] text-white'
                  : 'bg-[#182528] border-[#26383c] text-gray-200 hover:border-sky-400/60'
              }`}
            >
              <p className="text-sm font-black">{num}</p>
              <p className="text-[10px] text-gray-400">{count}x</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
});

export default function KenoPage() {
  const router = useRouter();
  const { user, balance, isInitialized, initialize, refreshBalance, updateBalance, fetchNotifications, logout } = useAuthStore();
  const socket = useSocket();
  const { t, lang, changeLang, languages } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [currentRound, setCurrentRound] = useState(null);
  const [initialCountdown, setInitialCountdown] = useState(0);
  const [revealedNumbers, setRevealedNumbers] = useState([]);
  const [targetNumbers, setTargetNumbers] = useState([]);
  const [recentRounds, setRecentRounds] = useState([]);
  const [myTickets, setMyTickets] = useState([]);
  const [liveTickets, setLiveTickets] = useState([]);
  const [leaders, setLeaders] = useState([]);
  const [paytable, setPaytable] = useState({});
  const [limits, setLimits] = useState({ minStake: 2, maxStake: 5000, maxWin: 100000, maxSpots: 10, drawCount: 20 });

  const [selectedNumbers, setSelectedNumbers] = useState([]);
  const [queuedTickets, setQueuedTickets] = useState([]);
  const [keepNumbers, setKeepNumbers] = useState(false);
  const [quickPickCount, setQuickPickCount] = useState(2);
  const [stake, setStake] = useState('20');
  const [placing, setPlacing] = useState(false);

  // Panel tabs matching screenshot
  const [leftTab, setLeftTab] = useState('game'); // 'game' | 'history'
  const [feedTab, setFeedTab] = useState('all'); // 'all' | 'my' | 'paytable'
  const [rightTab, setRightTab] = useState('results'); // 'results' | 'statistics' | 'leaders'
  const [mobileTab, setMobileTab] = useState('game'); // 'game' | 'history' | 'results' | 'statistics' | 'leaders'
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const autoSwitchedToMyRef = useRef(false);

  useEffect(() => { initialize(); }, []);

  useEffect(() => {
    if (!isInitialized) return;
    if (!user) {
      router.push('/login');
      return;
    }
    loadState();
  }, [isInitialized, user?.id]);

  const applyState = useCallback((data) => {
    if (!data) return;
    setCurrentRound(data.currentRound || null);
    setInitialCountdown(data.remainingSeconds || 0);
    const initialRevealed = data.revealedNumbers || [];
    setTargetNumbers(initialRevealed);
    setRevealedNumbers(initialRevealed);
    if (data.recentRounds) setRecentRounds(data.recentRounds);
    if (data.myTickets) setMyTickets(data.myTickets);
    if (data.liveTickets) setLiveTickets(data.liveTickets);
    if (data.leaders) setLeaders(data.leaders);
    if (data.paytable) setPaytable(data.paytable);
    if (data.limits) setLimits(data.limits);
    if (data.currentRound?.status === 'drawing') {
      setMobileTab('game');
      setFeedTab((prev) => {
        if (prev === 'all') {
          autoSwitchedToMyRef.current = true;
          return 'my';
        }
        return prev;
      });
    }
  }, []);

  // Reveal queued balls strictly one by one even if socket frames arrive in bursts
  useEffect(() => {
    if (revealedNumbers.length >= targetNumbers.length) return;
    const backlog = targetNumbers.length - revealedNumbers.length;
    const delay = backlog === 1 ? 0 : 450;
    const timer = setTimeout(() => {
      setRevealedNumbers(targetNumbers.slice(0, revealedNumbers.length + 1));
    }, delay);
    return () => clearTimeout(timer);
  }, [revealedNumbers, targetNumbers]);

  const loadState = async () => {
    try {
      const res = await api.get('/keno/state');
      if (res.data.success) {
        applyState(res.data.data);
      }
    } catch {
      console.warn('Failed to load Keno state');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!socket || !user) return;

    const joinKeno = () => socket.emit('keno:join');
    if (socket.connected) joinKeno();

    const onState = (data) => applyState(data);
    const onRoundStats = (data) => {
      if (data.round) setCurrentRound(data.round);
      if (Array.isArray(data.liveTickets)) {
        setLiveTickets(data.liveTickets);
        return;
      }
      const incoming = Array.isArray(data.latestTickets)
        ? data.latestTickets
        : (data.latestTicket ? [data.latestTicket] : []);
      if (incoming.length > 0) {
        const incomingIds = new Set(incoming.map((item) => item.id));
        setLiveTickets((prev) => [
          ...incoming,
          ...prev.filter((item) => !incomingIds.has(item.id)),
        ].slice(0, 25));
      }
    };
    const onDrawingStarted = (data) => {
      setTargetNumbers([]);
      setRevealedNumbers([]);
      setMobileTab('game');
      setFeedTab((prev) => {
        if (prev === 'all') {
          autoSwitchedToMyRef.current = true;
          return 'my';
        }
        return prev;
      });
      setCurrentRound((prev) => prev ? {
        ...prev,
        id: data.roundId,
        round_number: data.roundNumber,
        status: 'drawing',
        total_tickets: data.totalTickets,
        total_staked: data.totalStaked,
      } : prev);
    };
    const onBallDrawn = (data) => {
      setTargetNumbers(data.drawnNumbers || []);
    };
    const onRoundCompleted = (data) => {
      if (data.round) {
        setCurrentRound(data.round);
        if (data.round.drawn_numbers) setTargetNumbers(data.round.drawn_numbers);
        if (Array.isArray(data.recentRounds)) {
          setRecentRounds(data.recentRounds);
        } else {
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
          ].slice(0, 5));
        }
      }
      if (Array.isArray(data.leaders)) {
        setLeaders(data.leaders);
      }
      if (Array.isArray(data.liveTickets)) {
        setLiveTickets(data.liveTickets);
      }
    };
    const onTicketsSettled = (data) => {
      if (typeof data.balanceAfter === 'number') {
        updateBalance(data.balanceAfter);
      } else if (data.totalWon > 0) {
        refreshBalance(true);
      }
      if (data.totalWon > 0) {
        fetchNotifications(true);
      }
      if (Array.isArray(data.tickets)) {
        setMyTickets((prev) => {
          const settledMap = new Map(data.tickets.map((item) => [item.id, item]));
          return prev.map((item) => settledMap.has(item.id) ? { ...item, ...settledMap.get(item.id), round_status: 'completed' } : item);
        });
      }
    };
    const onNewRound = (data) => {
      setTargetNumbers([]);
      setRevealedNumbers([]);
      setLiveTickets(Array.isArray(data.liveTickets) ? data.liveTickets : []);
      if (autoSwitchedToMyRef.current) {
        autoSwitchedToMyRef.current = false;
        setFeedTab((prev) => (prev === 'my' ? 'all' : prev));
      }
      if (data.round) setCurrentRound(data.round);
      if (typeof data.remainingSeconds === 'number') setInitialCountdown(data.remainingSeconds);
    };

    socket.on('connect', joinKeno);
    socket.on('keno:state', onState);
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
      socket.off('keno:round_stats', onRoundStats);
      socket.off('keno:drawing_started', onDrawingStarted);
      socket.off('keno:ball_drawn', onBallDrawn);
      socket.off('keno:round_completed', onRoundCompleted);
      socket.off('keno:tickets_settled', onTicketsSettled);
      socket.off('keno:new_round', onNewRound);
    };
  }, [socket, user?.id]);

  const isAdmin = user && ['admin', 'superadmin'].includes(user.role);
  const selectedSet = useMemo(() => new Set(selectedNumbers), [selectedNumbers]);
  const myRoundNumbersSet = useMemo(() => {
    if (!currentRound?.id) return EMPTY_SET;
    const s = new Set();
    for (const ticket of myTickets) {
      if (ticket.round_id === currentRound.id) {
        for (const n of (ticket.selected_numbers || [])) s.add(n);
      }
    }
    return s;
  }, [myTickets, currentRound?.id]);

  // Only shade/display numbers drawn in the active draw/completed pause; reset cleanly for new betting round
  const displayBalls = revealedNumbers;
  const drawnSet = useMemo(
    () => (revealedNumbers.length > 0 ? new Set(revealedNumbers) : EMPTY_SET),
    [revealedNumbers]
  );

  // Hot & Cold stats computed from recent completed rounds
  const { hotNumbers, coldNumbers, hotSet, coldSet } = useMemo(() => {
    const counts = new Map(BOARD_NUMBERS.map((n) => [n, 0]));
    for (const r of recentRounds) {
      for (const n of (r.drawn_numbers || [])) {
        counts.set(n, (counts.get(n) || 0) + 1);
      }
    }
    const sortedDesc = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    const hot = sortedDesc.slice(0, 10);
    const cold = [...counts.entries()].sort((a, b) => a[1] - b[1] || a[0] - b[0]).slice(0, 10);
    return {
      hotNumbers: hot,
      coldNumbers: cold,
      hotSet: new Set(hot.slice(0, 6).map(([n]) => n)),
      coldSet: new Set(cold.slice(0, 6).map(([n]) => n)),
    };
  }, [recentRounds]);

  const selectedRef = useRef(selectedNumbers);
  selectedRef.current = selectedNumbers;
  const maxSpotsRef = useRef(limits.maxSpots);
  maxSpotsRef.current = limits.maxSpots;

  const toggleNumber = useCallback((num) => {
    const current = selectedRef.current;
    if (current.includes(num)) {
      setSelectedNumbers((prev) => prev.filter((n) => n !== num));
      return;
    }
    if (current.length >= maxSpotsRef.current) {
      return;
    }
    setSelectedNumbers((prev) => (prev.includes(num) ? prev : [...prev, num].sort((a, b) => a - b)));
  }, []);

  const handleQuickPick = useCallback(() => {
    const count = Math.min(Math.max(1, quickPickCount), maxSpotsRef.current);
    const pool = [...BOARD_NUMBERS];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    setSelectedNumbers(pool.slice(0, count).sort((a, b) => a - b));
  }, [quickPickCount]);

  const handleAddToQueue = () => {
    if (selectedNumbers.length < 1) return;
    const numStake = parseFloat(stake);
    if (!Number.isFinite(numStake) || numStake < limits.minStake || numStake > limits.maxStake) return;
    if (queuedTickets.length >= 20) return;
    setQueuedTickets((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random()}`, numbers: [...selectedNumbers], stake: numStake },
    ]);
    if (!keepNumbers) setSelectedNumbers([]);
  };

  const handleRemoveFromQueue = (queueId) => {
    setQueuedTickets((prev) => prev.filter((item) => item.id !== queueId));
  };

  const submitBatchTickets = async (ticketsToSend, clearQueueAfter) => {
    const payload = ticketsToSend.map((item) => ({ numbers: item.numbers, stake: item.stake }));
    const totalStake = payload.reduce((sum, item) => sum + Number(item.stake || 0), 0);
    const prevBalance = parseFloat(balance || 0);
    const roundSnapshot = currentRound;
    const nowIso = new Date().toISOString();

    const tempTickets = payload.map((item, idx) => ({
      id: `temp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
      round_id: roundSnapshot?.id,
      round_number: roundSnapshot?.round_number,
      round_status: roundSnapshot?.status || 'betting',
      selected_numbers: item.numbers,
      spots: item.numbers.length,
      stake: item.stake,
      matched_numbers: [],
      matches_count: 0,
      multiplier: 0,
      payout: 0,
      status: 'pending',
      created_at: nowIso,
    }));
    const tempIds = new Set(tempTickets.map((t) => t.id));

    // Optimistic instant UI: clear board & update balance/tickets immediately without blocking next pick
    if (clearQueueAfter) {
      setQueuedTickets([]);
    } else if (!keepNumbers) {
      setSelectedNumbers([]);
    } else {
      setPlacing(true);
    }
    updateBalance(Math.max(0, +(prevBalance - totalStake).toFixed(2)));
    setMyTickets((prev) => [...tempTickets.slice().reverse(), ...prev]);

    const sendViaHttp = async () => {
      const res = payload.length === 1
        ? await api.post('/keno/bet', payload[0])
        : await api.post('/keno/bet-batch', { tickets: payload });
      return res.data;
    };

    const sendViaSocketOrHttp = () => {
      if (!socket?.connected) return sendViaHttp();
      return new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          sendViaHttp().then(resolve).catch(reject);
        }, 4000);
        socket.emit('keno:bet_batch', { tickets: payload }, (resp) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (resp?.success) resolve(resp);
          else reject(new Error(resp?.message || 'Failed to place Keno ticket'));
        });
      });
    };

    try {
      const resp = await sendViaSocketOrHttp();
      if (resp?.success) {
        const data = resp.data;
        const tickets = Array.isArray(data.tickets) ? data.tickets : (data.ticket ? [data.ticket] : []);
        const { round, balanceAfter } = data;
        setCurrentRound(round);
        const insertedIds = new Set(tickets.map((t) => t.id));
        const decorated = tickets
          .slice()
          .reverse()
          .map((t) => ({ ...t, round_number: round.round_number, round_status: round.status }));
        setMyTickets((prev) => [
          ...decorated,
          ...prev.filter((item) => !tempIds.has(item.id) && !insertedIds.has(item.id)),
        ]);
        if (typeof balanceAfter === 'number') {
          updateBalance(balanceAfter);
        }
      }
    } catch (err) {
      // Roll back optimistic state on failure
      setMyTickets((prev) => prev.filter((item) => !tempIds.has(item.id)));
      refreshBalance(true);
      if (clearQueueAfter) {
        setQueuedTickets((prev) => (prev.length === 0 ? ticketsToSend : prev));
      } else if (!keepNumbers && ticketsToSend.length === 1) {
        setSelectedNumbers((prev) => (prev.length === 0 ? ticketsToSend[0].numbers : prev));
      }
      console.warn(err.response?.data?.message || err.message || 'Failed to place Keno ticket');
    } finally {
      setPlacing(false);
    }
  };

  const handlePlaceBet = async () => {
    if (isAdmin) return;
    if (currentRound?.status !== 'betting') return;
    if (selectedNumbers.length < 1) return;
    const numStake = parseFloat(stake);
    if (!Number.isFinite(numStake) || numStake < limits.minStake || numStake > limits.maxStake) return;
    if (parseFloat(balance || 0) < numStake) return;

    await submitBatchTickets([{ numbers: selectedNumbers, stake: numStake }], false);
  };

  const handlePlaceQueue = async () => {
    if (isAdmin) return;
    if (currentRound?.status !== 'betting') return;
    if (queuedTickets.length === 0) return;
    const totalStake = queuedTickets.reduce((sum, item) => sum + item.stake, 0);
    if (parseFloat(balance || 0) < totalStake) return;
    await submitBatchTickets(queuedTickets, true);
  };

  const stepStake = (delta) => {
    const base = Number.isFinite(parseFloat(stake)) ? parseFloat(stake) : limits.minStake;
    const next = Math.min(limits.maxStake, Math.max(limits.minStake, Math.round(base + delta)));
    setStake(String(next));
  };

  const doubleStake = () => {
    const base = Number.isFinite(parseFloat(stake)) && parseFloat(stake) > 0 ? parseFloat(stake) : limits.minStake;
    const next = Math.min(limits.maxStake, Math.max(limits.minStake, Math.round(base * 2)));
    setStake(String(next));
  };

  const setMaxStake = () => {
    const avail = Math.floor(parseFloat(balance || 0));
    const next = avail >= limits.minStake ? Math.min(limits.maxStake, avail) : limits.maxStake;
    setStake(String(next));
  };

  if (!isInitialized || !user) return <PageLoader />;
  if (loading) return <><Navbar /><PageLoader /></>;

  const spots = selectedNumbers.length;
  const activePaytable = spots > 0 ? (paytable[spots] || {}) : {};
  const numericStake = Number.isFinite(parseFloat(stake)) ? Math.max(0, parseFloat(stake)) : 0;
  const maxMultiplier = Object.values(activePaytable).reduce((max, m) => Math.max(max, m), 0);
  const maxWinCap = limits.maxWin || 100000;
  const maxPotentialWin = Math.min(maxWinCap, +(numericStake * maxMultiplier).toFixed(2));
  const isDrawing = currentRound?.status === 'drawing' || revealedNumbers.length < targetNumbers.length;
  const isDrawView = isDrawing || currentRound?.status === 'drawing' || currentRound?.status === 'completed';
  const latestBall = isDrawing && revealedNumbers.length > 0 ? revealedNumbers[revealedNumbers.length - 1] : null;
  const trailBalls = isDrawing && revealedNumbers.length > 0 ? revealedNumbers.slice(0, -1) : displayBalls;

  return (
    <div
      className="min-h-screen text-gray-100"
      style={{
        background:
          'radial-gradient(ellipse 80% 45% at 50% 0%, rgba(44, 150, 96, 0.24), rgba(6, 12, 13, 0.99) 60%), #060c0d',
      }}
    >
      {/* Desktop site Navbar */}
      <div className="hidden lg:block">
        <Navbar />
      </div>

      {/* Phone-exact FastKeno Top Bar */}
      <header className="lg:hidden sticky top-0 z-40 bg-[#081011]/95 border-b border-[#162528] px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <Link href="/games" className="flex flex-col leading-[0.88] font-black italic tracking-tight select-none flex-shrink-0">
            <span className="text-white text-sm">FAST</span>
            <span className="text-[#49b675] text-sm">KENO</span>
          </Link>

          <div className="flex items-center gap-2 bg-[#0d1618] border border-[#223539] rounded-full px-3 py-1 text-[11px] min-w-0">
            <Link href="/wallet" className="text-gray-200 font-bold whitespace-nowrap hover:text-[#6ee7a0]">
              {parseFloat(balance || 0).toFixed(0)} <span className="text-[10px] text-gray-400">{t('etb')}</span>
            </Link>
            <span className="w-px h-3.5 bg-[#253a3f] flex-shrink-0" />
            <span className="font-mono text-gray-200 truncate">
              ID: {currentRound?.round_number || '—'}
            </span>
            <FaShieldAlt className="text-[#49b675] flex-shrink-0" size={11} />
          </div>

          <div className="flex items-center gap-1 flex-shrink-0">
            <NotificationBell
              buttonClassName="relative p-1.5 text-[#49b675] hover:text-[#6ee7a0]"
              iconSize={16}
            />
            <button
              type="button"
              onClick={() => setMobileMenuOpen((o) => !o)}
              className="p-1 text-[#49b675] hover:text-[#6ee7a0] flex-shrink-0"
              aria-label="Menu"
            >
              {mobileMenuOpen ? <FaTimes size={20} /> : <FaBars size={21} />}
            </button>
          </div>
        </div>

        {/* Compact mobile navigation drawer */}
        {mobileMenuOpen && (
          <div className="mt-2 pt-2 border-t border-[#18292c] space-y-1.5 text-xs">
            <div className="grid grid-cols-2 gap-1.5">
              <Link href="/dashboard" onClick={() => setMobileMenuOpen(false)} className="px-3 py-2 rounded-lg bg-[#101c1e] text-gray-200 font-bold">
                {t('nav.dashboard')}
              </Link>
              <Link href="/games" onClick={() => setMobileMenuOpen(false)} className="px-3 py-2 rounded-lg bg-[#101c1e] text-gray-200 font-bold">
                {t('nav.games')}
              </Link>
              <Link href="/wallet" onClick={() => setMobileMenuOpen(false)} className="px-3 py-2 rounded-lg bg-[#101c1e] text-[#6ee7a0] font-bold">
                {t('nav.wallet')} / {t('keno.deposit')}
              </Link>
              <Link href="/profile" onClick={() => setMobileMenuOpen(false)} className="px-3 py-2 rounded-lg bg-[#101c1e] text-gray-200 font-bold">
                {t('profile.title')}
              </Link>
            </div>
            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center gap-1.5">
                {languages.map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => { changeLang(l.code); setMobileMenuOpen(false); }}
                    className={`px-2 py-1 rounded text-[11px] font-bold ${
                      lang === l.code ? 'bg-[#49b675] text-white' : 'bg-[#101c1e] text-gray-400'
                    }`}
                  >
                    {l.flag} {l.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={logout}
                className="px-2.5 py-1 rounded bg-red-950/60 text-red-300 font-bold text-[11px]"
              >
                {t('nav.logout')}
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="max-w-[1440px] mx-auto px-2 sm:px-5 py-1.5 lg:py-4">
        {isAdmin && (
          <div className="mb-4 bg-red-950/50 border border-red-700/50 rounded-xl p-3 flex items-center gap-3">
            <FaShieldAlt className="text-red-400 flex-shrink-0" size={18} />
            <p className="text-red-200 text-xs sm:text-sm">
              {t('keno.adminNoBet')}{' '}
              <Link href="/admin" className="text-[#52c97e] hover:underline font-bold">{t('rooms.adminDashboard')}</Link>{' '}
              {t('rooms.adminBannerDesc2')}
            </p>
          </div>
        )}

        {/* 3-Column FastKeno Arena */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">

          {/* ═════════ LEFT PANEL (Desktop): Balance, Bet Slip, Live Feed / History ═════════ */}
          <section className="hidden lg:block lg:col-span-3 bg-[#121c1e]/95 border border-[#243438] rounded-2xl overflow-hidden shadow-xl lg:order-1">
            {/* Balance & Draw ID bar */}
            <div className="p-3 bg-[#152124] border-b border-[#223236] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="px-2.5 py-1 rounded-lg bg-[#0d1517] border border-amber-400/40 text-amber-300 font-bold text-xs">
                  {parseFloat(balance || 0).toFixed(2)} <span className="text-[10px] text-amber-400/80">{t('etb')}</span>
                </div>
                <Link
                  href="/wallet#deposit"
                  className="px-2.5 py-1 rounded-lg bg-[#49b675] hover:bg-[#3aa466] text-white font-bold text-[11px] transition-colors"
                >
                  {t('keno.deposit')}
                </Link>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-gray-300 font-mono">
                <span>ID: {currentRound?.round_number || '—'}</span>
                <FaCheckCircle className="text-[#49b675]" size={13} />
              </div>
            </div>

            {/* GAME | HISTORY toggle */}
            <div className="grid grid-cols-2 border-b border-[#223236] text-xs font-bold">
              <button
                type="button"
                onClick={() => setLeftTab('game')}
                className={`py-2.5 flex items-center justify-center gap-1.5 transition-colors border-b-2 ${
                  leftTab === 'game'
                    ? 'text-white border-[#49b675] bg-[#172528]'
                    : 'text-gray-400 border-transparent hover:text-gray-200'
                }`}
              >
                <FaPlay size={10} className="text-[#49b675]" /> {t('keno.gameTab')}
              </button>
              <button
                type="button"
                onClick={() => setLeftTab('history')}
                className={`py-2.5 flex items-center justify-center gap-1.5 transition-colors border-b-2 ${
                  leftTab === 'history'
                    ? 'text-white border-[#49b675] bg-[#172528]'
                    : 'text-gray-400 border-transparent hover:text-gray-200'
                }`}
              >
                <FaHistory size={11} /> {t('keno.historyTab')}
              </button>
            </div>

            {leftTab === 'game' ? (
              <div className="p-3 space-y-3">
                {/* Bet Slip Card */}
                <div className="bg-[#172326] border border-[#283a3e] rounded-xl p-3 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <FaCoins className="text-[#52c97e]" size={12} /> {t('keno.placeTicket')} ({spots}/{limits.maxSpots})
                    </span>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={quickPickCount}
                        onChange={(e) => setQuickPickCount(Number(e.target.value))}
                        className="bg-[#0e1618] border border-[#2a3c40] rounded-md px-1.5 py-1 text-[11px] text-gray-200"
                        aria-label="Quick pick spots"
                      >
                        {TEN_SLOTS.map((i) => (
                          <option key={i + 1} value={i + 1}>{i + 1}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={handleQuickPick}
                        className="bg-[#213337] hover:bg-[#2a4247] text-[#6ee7a0] text-[11px] font-bold px-2 py-1 rounded-md flex items-center gap-1"
                      >
                        <FaRandom size={10} /> {t('keno.pick')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedNumbers([])}
                        disabled={spots === 0}
                        className="bg-[#1b272a] hover:bg-[#253538] text-gray-300 text-[11px] px-2 py-1 rounded-md disabled:opacity-40"
                        title="Clear numbers"
                      >
                        <FaTrash size={10} />
                      </button>
                    </div>
                  </div>

                  {/* 10-slot visual selection bar */}
                  <div className="grid grid-cols-10 gap-1">
                    {TEN_SLOTS.map((idx) => {
                      const val = selectedNumbers[idx];
                      if (val === undefined) {
                        return <div key={idx} className="aspect-square rounded bg-[#0e1618] border border-[#223135]" />;
                      }
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => toggleNumber(val)}
                          title="Click to remove"
                          className="aspect-square rounded bg-[#49b675] hover:bg-[#3ea267] text-white font-black text-[11px] flex items-center justify-center shadow-[0_0_8px_rgba(73,182,117,0.4)]"
                        >
                          {val}
                        </button>
                      );
                    })}
                  </div>

                  {/* Stake input & presets */}
                  <div>
                    <div className="flex items-center justify-between text-[11px] text-gray-400 mb-1">
                      <span>{t('keno.stake')} ({limits.minStake}–{limits.maxStake} {t('etb')})</span>
                      <span className="text-[#52c97e] font-bold">
                        {spots > 0 ? `${t('keno.max')} ${maxPotentialWin.toLocaleString()} ${t('etb')}` : t('keno.pickNumbers')}
                      </span>
                    </div>
                    <input
                      type="number"
                      min={limits.minStake}
                      max={limits.maxStake}
                      value={stake}
                      onChange={(e) => setStake(e.target.value)}
                      className="w-full bg-[#0e1618] border border-[#2a3c40] focus:border-[#49b675] rounded-lg px-3 py-2 text-sm font-bold text-white outline-none mb-2"
                    />
                    <div className="grid grid-cols-6 gap-1">
                      {STAKE_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setStake(String(preset))}
                          className={`py-1 rounded text-[11px] font-bold border transition-colors ${
                            Number(stake) === preset
                              ? 'bg-[#49b675]/25 border-[#49b675] text-[#6ee7a0]'
                              : 'bg-[#0e1618] border-[#253438] text-gray-300 hover:border-[#3c555b]'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Live Payout Preview for selected spots */}
                  {spots > 0 && (
                    <div className="bg-[#0e1618] border border-[#223135] rounded-lg p-2">
                      <p className="text-[10px] uppercase tracking-wider text-gray-400 mb-1">
                        {t('keno.payoutMultipliers')} ({spots} {spots === 1 ? t('keno.spot') : t('keno.spots')})
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(activePaytable).map(([m, mult]) => (
                          <span
                            key={m}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#18272a] border border-[#2a3f43] text-[11px]"
                          >
                            <span className="text-gray-300">{m} {Number(m) > 1 ? t('keno.hits') : t('keno.hit')}:</span>
                            <span className="text-[#52c97e] font-black">{mult}x</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <label className="flex items-center gap-2 text-[11px] text-gray-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={keepNumbers}
                      onChange={(e) => setKeepNumbers(e.target.checked)}
                      className="rounded border-[#2a3c40] bg-[#0e1618] accent-[#49b675]"
                    />
                    <span>{t('keno.keepNumbers')}</span>
                  </label>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={placing || isAdmin || currentRound?.status !== 'betting' || spots === 0}
                      onClick={handlePlaceBet}
                      className="flex-1 py-2.5 rounded-xl bg-[#49b675] hover:bg-[#3ca366] text-white font-black text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {currentRound?.status !== 'betting'
                        ? t('keno.drawingInProgress')
                        : placing
                          ? t('keno.placingTicket')
                          : `${t('keno.placeBet')} · ${numericStake.toFixed(0)} ${t('etb')}`}
                    </button>
                    <button
                      type="button"
                      disabled={isAdmin || spots === 0 || queuedTickets.length >= 20}
                      onClick={handleAddToQueue}
                      className="px-3 py-2.5 rounded-xl bg-[#213337] hover:bg-[#2a4247] text-[#6ee7a0] font-bold text-xs whitespace-nowrap transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {t('keno.addQueue')}
                    </button>
                  </div>

                  {queuedTickets.length > 0 && (
                    <div className="bg-[#0e1618] border border-[#2a3c40] rounded-xl p-2.5 space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-[#6ee7a0]">
                          {t('keno.queued')} ({queuedTickets.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => setQueuedTickets([])}
                          className="text-gray-400 hover:text-red-400 font-semibold"
                        >
                          {t('keno.clearQueue')}
                        </button>
                      </div>
                      <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
                        {queuedTickets.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-2 text-[11px] bg-[#162225] border border-[#243539] rounded-lg px-2 py-1"
                          >
                            <span className="text-gray-200 font-mono truncate">
                              {item.numbers.join(', ')}
                            </span>
                            <div className="flex items-center gap-2 flex-shrink-0">
                              <span className="text-[#52c97e] font-bold">{item.stake}</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveFromQueue(item.id)}
                                className="text-gray-500 hover:text-red-400 font-bold"
                                aria-label="Remove queued ticket"
                              >
                                ×
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        disabled={placing || isAdmin || currentRound?.status !== 'betting'}
                        onClick={handlePlaceQueue}
                        className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        {t('keno.placeAll')} ({queuedTickets.length}) ·{' '}
                        {queuedTickets.reduce((s, item) => s + item.stake, 0).toFixed(0)} {t('etb')}
                      </button>
                    </div>
                  )}
                </div>

                {/* Sub-tabs: All | My Tickets | Paytable */}
                <div className="flex items-center justify-between text-xs border-b border-[#223236] pb-2">
                  <button
                    type="button"
                    onClick={() => setFeedTab('all')}
                    className={`font-bold transition-colors ${feedTab === 'all' ? 'text-white' : 'text-gray-500 hover:text-gray-300'}`}
                  >
                    {t('keno.allTab')} <span className="text-[#52c97e] ml-0.5">{currentRound?.total_tickets || liveTickets.length}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeedTab('my')}
                    className={`font-bold transition-colors ${feedTab === 'my' ? 'text-white' : 'text-gray-500 hover:text-gray-300'}`}
                  >
                    {t('keno.myTicketsTab')} <span className="text-[#52c97e] ml-0.5">{myTickets.length}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeedTab('paytable')}
                    className={`font-bold transition-colors ${feedTab === 'paytable' ? 'text-white' : 'text-gray-500 hover:text-gray-300'}`}
                  >
                    {t('keno.paytableTab')}
                  </button>
                </div>

                {/* Feed content */}
                <KenoTicketFeed
                  feedTab={feedTab}
                  liveTickets={liveTickets}
                  myTickets={myTickets}
                  paytable={paytable}
                  drawnSet={drawnSet}
                  currentRoundId={currentRound?.id}
                  playerId={user.player_id}
                  t={t}
                />
              </div>
            ) : (
              /* HISTORY tab */
              <KenoHistoryFeed myTickets={myTickets} t={t} />
            )}
          </section>

          {/* ═════════ CENTER PANEL: FastKeno Stage + 1–80 Board ═════════ */}
          <section className="lg:col-span-6 lg:bg-[#121c1e]/95 lg:border lg:border-[#243438] lg:rounded-2xl overflow-hidden lg:shadow-xl order-1 lg:order-2">
            {/* Phone Centered Digital Clock (hidden during live 20s draw when count moves inside radar corner) */}
            {!isDrawView && (
              <div className="lg:hidden text-center font-mono font-bold text-lg text-white tracking-[0.14em] py-1">
                <KenoCountdownValue socket={socket} roundId={currentRound?.id} initialSeconds={initialCountdown} spaced />
              </div>
            )}

            {/* Top Draw Stage with Emerald Sonar Rings */}
            <div
              className="relative px-3.5 sm:px-4 pt-3 pb-4 lg:pt-4 lg:pb-5 rounded-2xl lg:rounded-none border border-[#1a2e28] lg:border-0 lg:border-b lg:border-[#223236] overflow-hidden mb-2 lg:mb-0"
              style={{
                background:
                  'radial-gradient(circle at 50% 45%, rgba(73, 182, 117, 0.24), rgba(11, 20, 22, 0.96) 72%)',
              }}
            >
              {/* Concentric sonar rings */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-25">
                <div className="w-36 h-36 rounded-full border border-emerald-400/40" />
                <div className="w-56 h-56 rounded-full border border-emerald-400/25 absolute" />
                <div className="w-72 h-72 rounded-full border border-emerald-400/15 absolute" />
              </div>

              {/* Phone top-right: 07 / 20 counter during draw, or ? paytable icon while betting */}
              {isDrawView ? (
                <div className="lg:hidden absolute top-2.5 right-3 z-20 font-mono font-black text-base text-white tracking-wider">
                  {String(revealedNumbers.length).padStart(2, '0')} / 20
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowHelpModal(true)}
                  className="lg:hidden absolute top-2.5 right-3 z-20 text-[#52c97e] hover:text-white font-black text-sm w-6 h-6 flex items-center justify-center"
                  aria-label="Paytable"
                >
                  ?
                </button>
              )}

              {/* Desktop Logo + Counter Row */}
              <div className="hidden lg:flex relative z-10 items-center justify-between mb-4">
                <div className="flex items-center gap-2 text-xs">
                  {currentRound?.status === 'betting' ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0d1719]/80 border border-emerald-500/40 text-[#6ee7a0] font-bold">
                      <span className="w-2 h-2 rounded-full bg-[#49b675] animate-pulse" />
                      {t('keno.betting')} · <KenoCountdownValue socket={socket} roundId={currentRound?.id} initialSeconds={initialCountdown} />
                    </span>
                  ) : currentRound?.status === 'drawing' ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0d1719]/80 border border-amber-400/40 text-amber-300 font-bold">
                      <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                      {t('keno.drawing')}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0d1719]/80 border border-sky-400/40 text-sky-300 font-bold">
                      {t('keno.roundComplete')}
                    </span>
                  )}
                </div>

                <div className="text-center">
                  <FastKenoLogo size="md" />
                </div>

                <div className="text-right font-mono font-black text-xl sm:text-2xl text-white tracking-wider">
                  {isDrawing
                    ? `${String(revealedNumbers.length).padStart(2, '0')} / 20`
                    : currentRound?.status === 'betting'
                      ? <span className="text-[#52c97e] flex items-center gap-1 text-lg sm:text-xl"><FaClock size={14} /> <KenoCountdownValue socket={socket} roundId={currentRound?.id} initialSeconds={initialCountdown} /></span>
                      : '20 / 20'}
                </div>
              </div>

              {/* Drawn Balls Stage (or phone 3-ball radar prompt when idle) */}
              <div className="relative z-10 min-h-[82px] lg:min-h-[110px] flex flex-col items-center justify-center gap-2 lg:gap-3">
                <div className="flex items-center justify-center">
                  <AnimatePresence mode="wait">
                    {latestBall !== null && (
                      <KenoBall
                        key={latestBall}
                        number={latestBall}
                        isHit={myRoundNumbersSet.has(latestBall) || selectedSet.has(latestBall)}
                        large
                      />
                    )}
                  </AnimatePresence>
                </div>

                {trailBalls.length > 0 ? (
                  <div className="grid grid-cols-10 gap-1 sm:gap-2">
                    {trailBalls.map((num) => (
                      <KenoBall
                        key={num}
                        number={num}
                        isHit={myRoundNumbersSet.has(num) || selectedSet.has(num)}
                      />
                    ))}
                  </div>
                ) : (
                  latestBall === null && (
                    <>
                      {/* Phone 3-ball cluster + Choose 10 numbers / From 1 to 80 */}
                      <div className="lg:hidden w-full flex items-center gap-4 px-2 py-1">
                        <div className="relative w-24 h-20 flex-shrink-0 select-none">
                          <div className="absolute top-0 left-1 w-7 h-7 rounded-full bg-[radial-gradient(circle_at_30%_28%,#475569,#16222f_70%,#070d14)] border border-slate-500/40 flex items-center justify-center text-[10px] font-black text-gray-200">
                            80
                          </div>
                          <div className="absolute top-0 left-9 w-9 h-9 rounded-full bg-[radial-gradient(circle_at_30%_28%,#475569,#16222f_70%,#070d14)] border border-slate-500/40 flex items-center justify-center text-xs font-black text-gray-200">
                            10
                          </div>
                          <div className="absolute bottom-0 left-0 w-12 h-12 rounded-full bg-[radial-gradient(circle_at_30%_28%,#4ade80,#15803d_70%,#052e16)] ring-2 ring-[#49b675]/60 flex items-center justify-center text-xl font-black text-white shadow-[0_0_16px_rgba(73,182,117,0.4)]">
                            1
                          </div>
                        </div>
                        <div className="text-left">
                          <p className="text-base font-black text-white leading-tight">
                            {t('keno.chooseNumbers').replace('{max}', limits.maxSpots)}
                          </p>
                          <p className="text-xs font-bold text-[#49b675] mt-1">
                            {t('keno.from1To80')}
                          </p>
                        </div>
                      </div>

                      {/* Desktop prompt */}
                      <p className="hidden lg:block text-xs text-gray-400 py-4">
                        {t('keno.pickInstructions').replace('{max}', limits.maxSpots)}
                      </p>
                    </>
                  )
                )}
              </div>
            </div>

            {/* 1–80 Number Board (10 columns × 8 rows) — hidden on phone during live 20s draw */}
            <div className={`${isDrawView ? 'hidden lg:block ' : ''}p-1 sm:p-2 lg:p-4 bg-transparent lg:bg-[#111a1c]`}>
              <div className="grid grid-cols-10 gap-1">
                {BOARD_NUMBERS.map((num) => (
                  <KenoBoardCell
                    key={num}
                    num={num}
                    isSelected={selectedSet.has(num) || (isDrawView && myRoundNumbersSet.has(num))}
                    isDrawn={drawnSet.has(num)}
                    isHot={hotSet.has(num)}
                    isCold={coldSet.has(num)}
                    onToggle={toggleNumber}
                  />
                ))}
              </div>

              {/* Desktop Legend */}
              <div className="hidden lg:flex flex-wrap items-center justify-between gap-3 mt-3 pt-2.5 border-t border-[#1e2c2f] text-[11px] text-gray-400">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-[#49b675] inline-block" /> {t('keno.selected')}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-[#3e8e60] inline-block" /> {t('keno.drawn')}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-[#34d399] ring-1 ring-white inline-block" /> {t('keno.matched')}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-red-400 inline-block" /> {t('keno.hot')}
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-sky-400 inline-block" /> {t('keno.cold')}
                  </span>
                </div>
              </div>
            </div>

            {/* ═════════ PHONE-EXACT BET STEPPER + BET BUTTON + 5-TAB BAR ═════════ */}
            <div className="lg:hidden mt-2 space-y-2.5">
              {!isDrawView && (
                <>
                  {/* Stepper row: -  20  +  |  X2  |  MAX */}
                  <div className="bg-[#0e1719] border border-[#1a292d] rounded-xl px-2 py-1.5 flex items-center justify-between gap-1.5">
                    <div className="flex items-center flex-1 justify-between">
                      <button
                        type="button"
                        onClick={() => stepStake(-10)}
                        className="w-10 h-9 rounded-lg flex items-center justify-center text-2xl font-bold text-gray-300 active:scale-90"
                        aria-label="Decrease stake"
                      >
                        −
                      </button>
                      <input
                        type="number"
                        min={limits.minStake}
                        max={limits.maxStake}
                        value={stake}
                        onChange={(e) => setStake(e.target.value)}
                        className="w-20 text-center bg-transparent text-lg font-black text-white outline-none"
                        aria-label="Stake amount"
                      />
                      <button
                        type="button"
                        onClick={() => stepStake(10)}
                        className="w-10 h-9 rounded-lg flex items-center justify-center text-2xl font-bold text-gray-300 active:scale-90"
                        aria-label="Increase stake"
                      >
                        +
                      </button>
                    </div>

                    <span className="w-px h-7 bg-[#1d2e32]" />

                    <button
                      type="button"
                      onClick={doubleStake}
                      className="px-3.5 py-2 rounded-lg text-xs font-black text-white hover:bg-[#172528] active:scale-95"
                    >
                      X2
                    </button>
                    <span className="w-px h-7 bg-[#1d2e32]" />
                    <button
                      type="button"
                      onClick={setMaxStake}
                      className="px-3.5 py-2 rounded-lg text-xs font-black text-[#49b675] hover:bg-[#172528] active:scale-95"
                    >
                      {t('keno.maxBtn')}
                    </button>
                  </div>

                  {/* Compact spot/quick-pick/queue helper line */}
                  <div className="flex items-center justify-between px-1 text-[11px] text-gray-400">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-gray-200">{spots}/{limits.maxSpots}</span>
                      <button
                        type="button"
                        onClick={handleQuickPick}
                        className="text-[#52c97e] font-bold flex items-center gap-1"
                      >
                        <FaRandom size={10} /> {t('keno.pick')}
                      </button>
                      {spots > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedNumbers([])}
                          className="text-gray-400 hover:text-red-400 flex items-center gap-1"
                        >
                          <FaTrash size={10} />
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-1 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={keepNumbers}
                          onChange={(e) => setKeepNumbers(e.target.checked)}
                          className="accent-[#49b675]"
                        />
                        <span>{t('keno.keepNumbers')}</span>
                      </label>
                      {spots > 0 && (
                        <button
                          type="button"
                          disabled={isAdmin || queuedTickets.length >= 20}
                          onClick={handleAddToQueue}
                          className="text-[#6ee7a0] font-bold disabled:opacity-40"
                        >
                          {t('keno.addQueue')}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Full-width BET button */}
                  <button
                    type="button"
                    disabled={placing || isAdmin || currentRound?.status !== 'betting' || (spots === 0 && queuedTickets.length === 0)}
                    onClick={spots === 0 && queuedTickets.length > 0 ? handlePlaceQueue : handlePlaceBet}
                    className={`w-full py-3.5 rounded-xl font-black text-lg tracking-wider transition-colors ${
                      spots > 0 && currentRound?.status === 'betting' && !isAdmin
                        ? 'bg-[#49b675] hover:bg-[#3ca366] text-white'
                        : 'bg-[#152d1f] text-gray-200 opacity-85'
                    } disabled:cursor-not-allowed`}
                  >
                    {currentRound?.status !== 'betting'
                      ? t('keno.drawingInProgress')
                      : placing
                        ? t('keno.placingTicket')
                        : spots === 0 && queuedTickets.length > 0
                          ? `${t('keno.placeAll')} (${queuedTickets.length})`
                          : t('keno.betBtn')}
                  </button>

                  {/* Queued tickets chip box on mobile */}
                  {queuedTickets.length > 0 && (
                    <div className="bg-[#0e1618] border border-[#24383c] rounded-xl p-2.5 space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-[#6ee7a0]">{t('keno.queued')} ({queuedTickets.length})</span>
                        <button type="button" onClick={() => setQueuedTickets([])} className="text-gray-400 hover:text-red-400 font-semibold">
                          {t('keno.clearQueue')}
                        </button>
                      </div>
                      <div className="space-y-1 max-h-24 overflow-y-auto">
                        {queuedTickets.map((item) => (
                          <div key={item.id} className="flex items-center justify-between gap-2 text-[11px] bg-[#162225] rounded px-2 py-1">
                            <span className="text-gray-200 font-mono truncate">{item.numbers.join(', ')}</span>
                            <div className="flex items-center gap-2 flex-shrink-0">
                              <span className="text-[#52c97e] font-bold">{item.stake}</span>
                              <button type="button" onClick={() => handleRemoveFromQueue(item.id)} className="text-gray-400 hover:text-red-400 font-bold">×</button>
                            </div>
                          </div>
                        ))}
                      </div>
                      {spots > 0 && (
                        <button
                          type="button"
                          disabled={placing || isAdmin || currentRound?.status !== 'betting'}
                          onClick={handlePlaceQueue}
                          className="w-full py-2 rounded-lg bg-emerald-600 text-white font-black text-xs disabled:opacity-40"
                        >
                          {t('keno.placeAll')} ({queuedTickets.length}) · {queuedTickets.reduce((s, item) => s + item.stake, 0).toFixed(0)} {t('etb')}
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* Single-row 5-tab bar: GAME | HISTORY | RESULTS | STATISTICS | CROWN */}
              <div className="pt-1">
                <div className="flex items-center justify-between border-b border-[#1b2a2e] text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => setMobileTab('game')}
                    className={`py-2.5 px-1.5 flex items-center gap-1 border-b-2 transition-colors ${
                      mobileTab === 'game' ? 'text-white border-[#49b675]' : 'text-gray-400 border-transparent'
                    }`}
                  >
                    <FaPlay size={9} className="text-[#49b675]" /> {t('keno.gameTab')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileTab('history')}
                    className={`py-2.5 px-1.5 flex items-center gap-1 border-b-2 transition-colors ${
                      mobileTab === 'history' ? 'text-white border-[#49b675]' : 'text-gray-400 border-transparent'
                    }`}
                  >
                    <FaHistory size={10} /> {t('keno.historyTab')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileTab('results')}
                    className={`py-2.5 px-1.5 flex items-center gap-1 border-b-2 transition-colors ${
                      mobileTab === 'results' ? 'text-white border-[#49b675]' : 'text-gray-400 border-transparent'
                    }`}
                  >
                    <FaCheckCircle size={10} className="text-[#49b675]" /> {t('keno.resultsTab')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileTab('statistics')}
                    className={`py-2.5 px-1.5 flex items-center gap-1 border-b-2 transition-colors ${
                      mobileTab === 'statistics' ? 'text-white border-[#49b675]' : 'text-gray-400 border-transparent'
                    }`}
                  >
                    <FaChartBar size={10} /> {t('keno.statisticsTab')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileTab('leaders')}
                    className={`py-2.5 px-2 flex items-center justify-center border-b-2 transition-colors ${
                      mobileTab === 'leaders' ? 'text-[#52c97e] border-[#49b675]' : 'text-[#52c97e]/80 border-transparent'
                    }`}
                    aria-label={t('keno.leadersTab')}
                  >
                    <FaCrown size={14} />
                  </button>
                </div>

                {mobileTab === 'game' && (
                  <div className="pt-2.5 space-y-2.5">
                    <div className="flex items-center justify-between text-xs px-1">
                      <button
                        type="button"
                        onClick={() => setFeedTab('all')}
                        className={`font-bold ${feedTab === 'all' ? 'text-white' : 'text-gray-400'}`}
                      >
                        {t('keno.allTab')} <span className="text-[#52c97e] ml-0.5">{currentRound?.total_tickets || liveTickets.length}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setFeedTab('my')}
                        className={`font-bold ${feedTab === 'my' ? 'text-white' : 'text-gray-400'}`}
                      >
                        {t('keno.myTicketsTab')} <span className="text-[#52c97e] ml-0.5">{myTickets.length}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setFeedTab('paytable')}
                        className={`font-bold ${feedTab === 'paytable' ? 'text-white' : 'text-gray-400'}`}
                      >
                        {t('keno.paytableTab')}
                      </button>
                    </div>
                    <KenoTicketFeed
                      feedTab={feedTab}
                      liveTickets={liveTickets}
                      myTickets={myTickets}
                      paytable={paytable}
                      drawnSet={drawnSet}
                      currentRoundId={currentRound?.id}
                      playerId={user.player_id}
                      expanded={isDrawView}
                      t={t}
                    />
                  </div>
                )}

                {mobileTab === 'history' && (
                  <KenoHistoryFeed myTickets={myTickets} t={t} />
                )}

                {mobileTab === 'results' && (
                  <KenoResultsFeed
                    currentRound={currentRound}
                    revealedCount={revealedNumbers.length}
                    recentRounds={recentRounds}
                    selectedSet={selectedSet}
                    t={t}
                  />
                )}

                {mobileTab === 'statistics' && (
                  <KenoStatsFeed
                    hotNumbers={hotNumbers}
                    coldNumbers={coldNumbers}
                    recentCount={recentRounds.length}
                    selectedSet={selectedSet}
                    onToggle={toggleNumber}
                    t={t}
                  />
                )}

                {mobileTab === 'leaders' && (
                  <KenoLeadersFeed leaders={leaders} t={t} />
                )}
              </div>
            </div>
          </section>

          {/* ═════════ RIGHT PANEL (Desktop): RESULTS | STATISTICS | LEADERS ═════════ */}
          <section className="hidden lg:block lg:col-span-3 bg-[#121c1e]/95 border border-[#243438] rounded-2xl overflow-hidden shadow-xl lg:order-3">
            {/* Right Panel Tabs */}
            <div className="grid grid-cols-3 border-b border-[#223236] text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setRightTab('results')}
                className={`py-3 flex items-center justify-center gap-1 border-b-2 transition-colors ${
                  rightTab === 'results'
                    ? 'text-white border-[#49b675] bg-[#172528]'
                    : 'text-gray-400 border-transparent hover:text-gray-200'
                }`}
              >
                <FaCheckCircle size={11} className="text-[#49b675]" /> {t('keno.resultsTab')}
              </button>
              <button
                type="button"
                onClick={() => setRightTab('statistics')}
                className={`py-3 flex items-center justify-center gap-1 border-b-2 transition-colors ${
                  rightTab === 'statistics'
                    ? 'text-white border-[#49b675] bg-[#172528]'
                    : 'text-gray-400 border-transparent hover:text-gray-200'
                }`}
              >
                <FaChartBar size={11} /> {t('keno.statisticsTab')}
              </button>
              <button
                type="button"
                onClick={() => setRightTab('leaders')}
                className={`py-3 flex items-center justify-center gap-1 border-b-2 transition-colors ${
                  rightTab === 'leaders'
                    ? 'text-white border-[#49b675] bg-[#172528]'
                    : 'text-gray-400 border-transparent hover:text-gray-200'
                }`}
              >
                <FaCrown size={11} /> {t('keno.leadersTab')}
              </button>
            </div>

            {rightTab === 'results' && (
              <KenoResultsFeed
                currentRound={currentRound}
                revealedCount={revealedNumbers.length}
                recentRounds={recentRounds}
                selectedSet={selectedSet}
                t={t}
              />
            )}

            {rightTab === 'statistics' && (
              <KenoStatsFeed
                hotNumbers={hotNumbers}
                coldNumbers={coldNumbers}
                recentCount={recentRounds.length}
                selectedSet={selectedSet}
                onToggle={toggleNumber}
                t={t}
              />
            )}

            {rightTab === 'leaders' && (
              <KenoLeadersFeed leaders={leaders} t={t} />
            )}
          </section>
        </div>
      </main>

      {/* Paytable / Payments Matrix Modal triggered by ? icon */}
      {showHelpModal && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-3" onClick={() => setShowHelpModal(false)}>
          <div
            className="bg-[#141718] border border-[#2a3235] rounded-2xl max-w-lg w-full max-h-[88vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[#252b2e] flex items-center justify-between">
              <h3 className="font-black text-white text-base">{t('keno.paymentsTitle')}</h3>
              <button type="button" onClick={() => setShowHelpModal(false)} className="text-gray-400 hover:text-white p-1">
                <FaTimes size={16} />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-3 text-xs text-gray-300">
              <p>{t('keno.paymentsDesc1')}</p>
              <p>{t('keno.paymentsDesc2')}</p>
              <p className="text-[#52c97e] font-semibold">
                {t('keno.maxWinCap', { max: maxWinCap.toLocaleString() })}
              </p>

              <div className="overflow-x-auto rounded-lg border border-[#2c3235]">
                <table className="w-full text-center border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-[#1a1f21] text-white font-bold">
                      <th className="border border-[#2c3235] px-1.5 py-1.5 w-7" />
                      {TEN_SLOTS.map((i) => (
                        <th key={i + 1} className="border border-[#2c3235] px-1 py-1.5">{i + 1}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {ELEVEN_HITS.map((hits) => (
                      <tr key={hits} className="bg-[#111415]">
                        <td className="border border-[#2c3235] px-1.5 py-1 font-bold text-white bg-[#1a1f21]">
                          {hits}
                        </td>
                        {TEN_SLOTS.map((i) => {
                          const spotsCount = i + 1;
                          const val = paytable?.[spotsCount]?.[hits];
                          return (
                            <td
                              key={spotsCount}
                              className={`border border-[#2c3235] px-1 py-1 font-semibold ${
                                val ? 'text-white' : 'text-transparent'
                              }`}
                            >
                              {val ?? ''}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <p className="text-[11px] text-gray-400 leading-relaxed">
                {t('keno.disconnectionPolicy')}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
