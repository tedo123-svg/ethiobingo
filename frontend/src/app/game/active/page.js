'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FaUsers, FaTrophy, FaRobot, FaHandPointer,
  FaComments, FaArrowLeft
} from 'react-icons/fa';
import toast from 'react-hot-toast';
import useAuthStore from '../../../store/authStore';
import useGameStore from '../../../store/gameStore';
import { useSocket } from '../../../hooks/useSocket';
import Navbar from '../../../components/layout/Navbar';
import BingoCard from '../../../components/game/BingoCard';
import NumberDisplay, { NumberDisplayCompact } from '../../../components/game/NumberDisplay';
import { PageLoader } from '../../../components/ui/LoadingSpinner';
import api from '../../../lib/api';
import { useLanguage } from '../../../lib/LanguageContext';

const COLS = ['B','I','N','G','O'];
const colBg = { B:'bg-blue-600', I:'bg-purple-600', N:'bg-green-600', G:'bg-amber-500', O:'bg-red-600' };

function getWinningCells(card, pattern, calledNumbers) {
  if (!card || !pattern) return new Set();
  const called = new Set(calledNumbers);
  const isCalled = n => n === 0 || called.has(n);
  const cells = new Set();

  if (pattern === 'horizontal') {
    for (let r = 0; r < 5; r++) {
      if (COLS.every(c => isCalled(card[c]?.[r]))) {
        COLS.forEach(c => cells.add(`${c}-${r}`));
        break;
      }
    }
  } else if (pattern === 'vertical') {
    for (const c of COLS) {
      if (card[c]?.every(isCalled)) {
        card[c].forEach((_, r) => cells.add(`${c}-${r}`));
        break;
      }
    }
  } else if (pattern === 'diagonal') {
    if ([0,1,2,3,4].every(i => isCalled(card[COLS[i]]?.[i]))) {
      [0,1,2,3,4].forEach(i => cells.add(`${COLS[i]}-${i}`));
    } else {
      [0,1,2,3,4].forEach(i => cells.add(`${COLS[4-i]}-${i}`));
    }
  } else if (pattern === 'four_corners') {
    ['B-0','O-0','B-4','O-4'].forEach(c => cells.add(c));
  } else {
    // full_house — all cells
    COLS.forEach(c => [0,1,2,3,4].forEach(r => cells.add(`${c}-${r}`)));
  }
  return cells;
}

function WinnerCardPreview({ card, calledNumbers, pattern }) {
  if (!card) return null;
  const called = new Set(calledNumbers);
  const winCells = getWinningCells(card, pattern, calledNumbers);

  return (
    <div className="select-none max-w-xs mx-auto">
      <div className="grid grid-cols-5 gap-0.5 mb-0.5">
        {COLS.map(c => (
          <div key={c} className={`${colBg[c]} text-white text-xs font-black h-6 flex items-center justify-center rounded-sm`}>{c}</div>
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
              className={`h-7 flex items-center justify-center text-xs font-bold rounded-sm
                ${isFree ? 'bg-green-500 text-white' :
                  isWin ? 'bg-gold-gradient text-navy-950 ring-1 ring-gold-400' :
                  isCalled ? 'bg-navy-700 text-gray-300' : 'bg-navy-900 text-gray-600'}`}>
              {isFree ? '★' : num}
            </div>
          );
        }))}
      </div>
      <p className="text-center text-xs text-gold-400 mt-1 font-bold capitalize">★ {pattern?.replace('_',' ')} ★</p>
    </div>
  );
}

// Client-side win check
function checkWin(card, markedNumbers) {
  if (!card) return false;
  const cols = ['B', 'I', 'N', 'G', 'O'];
  const grid = cols.map(col => card[col].map(n => n === 0 || markedNumbers.has(n)));
  for (let r = 0; r < 5; r++) {
    if (grid.every(col => col[r])) return true;
  }
  for (let c = 0; c < 5; c++) {
    if (grid[c].every(v => v)) return true;
  }
  if ([0,1,2,3,4].every(i => grid[i][i])) return true;
  if ([0,1,2,3,4].every(i => grid[4-i][i])) return true;
  return false;
}

export default function ActiveGamePage() {
  const router = useRouter();
  const { user, isInitialized, initialize, refreshBalance } = useAuthStore();
  const { t } = useLanguage();
  const {
    socket, currentSession, myCard, myCards, cardNumber, gameStatus, countdown,
    totalPlayers, winnerPrize, winner, autoMark,
    calledNumbers, markedNumbers, markedNumbersSets,
    chatMessages, resetGame, joinedGame, cardAdded,
  } = useGameStore();

  const [chatInput, setChatInput] = useState('');
  const [showChat, setShowChat] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [restoring, setRestoring] = useState(true);

  useSocket();

  useEffect(() => { initialize(); }, []);
  useEffect(() => { if (isInitialized && !user) router.push('/login'); }, [isInitialized, user]);

  useEffect(() => {
    if (!isInitialized || !user) return;
    if (currentSession) { setRestoring(false); return; }

    let cancelled = false;
    (async () => {
      try {
        const res = await api.get('/rooms/my-active');
        if (cancelled) return;
        if (res.data.success && res.data.data) {
          joinedGame({ ...res.data.data, rejoined: true });
          setRestoring(false);
        } else {
          router.push('/rooms');
        }
      } catch {
        if (!cancelled) router.push('/rooms');
      }
    })();
    return () => { cancelled = true; };
  }, [isInitialized, user, currentSession]);

  useEffect(() => {
    if (socket && currentSession) {
      socket.emit('rejoin_session', { session_id: currentSession });
    }
  }, [socket, currentSession]);

  useEffect(() => {
    if (!socket) return;
    const clearClaim = () => setClaiming(false);
    socket.on('bingo_rejected', clearClaim);
    socket.on('game_over', clearClaim);
    return () => {
      socket.off('bingo_rejected', clearClaim);
      socket.off('game_over', clearClaim);
    };
  }, [socket]);

  // Listen for card_added (extra card confirmed by server)
  useEffect(() => {
    if (!socket) return;
    const onCardAdded = (data) => { cardAdded(data); refreshBalance(); };
    socket.on('card_added', onCardAdded);
    return () => socket.off('card_added', onCardAdded);
  }, [socket]);

  // Auto-claim: check all cards
  useEffect(() => {
    if (!autoMark || gameStatus !== 'active' || claiming) return;
    const cards = myCards.length > 0 ? myCards : (myCard ? [{ card: myCard }] : []);
    for (let i = 0; i < cards.length; i++) {
      if (checkWin(cards[i].card, markedNumbersSets[i] || markedNumbers)) {
        setClaiming(true);
        socket?.emit('claim_bingo', { session_id: currentSession });
        setTimeout(() => setClaiming(false), 5000);
        break;
      }
    }
  }, [markedNumbersSets]);

  const handleClaimBingo = () => {
    if (!socket || !currentSession || claiming) return;
    setClaiming(true);
    socket.emit('claim_bingo', { session_id: currentSession });
    setTimeout(() => setClaiming(false), 5000);
  };

  const handleLeave = () => {
    if (socket && currentSession) socket.emit('leave_room', { session_id: currentSession });
    resetGame();
    refreshBalance();
    router.push('/rooms');
  };

  const handleSetMode = (isAuto) => {
    if (socket && currentSession) {
      socket.emit('toggle_auto_mark', { session_id: currentSession, enabled: isAuto });
    }
    useGameStore.setState({ autoMark: isAuto });
    toast(isAuto ? '🤖 Auto mode — system plays for you' : '👆 Manual mode — tap numbers yourself', { duration: 2500 });
  };

  const sendChat = () => {
    if (!chatInput.trim() || !socket || !currentSession) return;
    socket.emit('room_chat', { session_id: currentSession, message: chatInput.trim() });
    setChatInput('');
  };

  if (!isInitialized || !user || restoring || !currentSession) return <PageLoader />;

  const statusLabel = {
    waiting: t('game.waitingPlayers'),
    starting: `${t('game.starting')} ${countdown}s`,
    active: t('game.inProgress'),
    completed: t('game.gameOver'),
  }[gameStatus] || '...';

  return (
    <div className="min-h-screen">
      <Navbar />

      {/* Game over overlay */}
      <AnimatePresence>
        {(winner || gameStatus === 'completed') && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.7, y: 40 }}
              animate={{ scale: 1, y: 0 }}
              transition={{ type: 'spring', duration: 0.5 }}
              className="bg-navy-800 border-2 border-gold-500 rounded-3xl p-8 text-center max-w-md w-full shadow-gold-lg"
            >
              {winner ? (
                winner.player_id === user.player_id ? (
                  <>
                    <div className="text-7xl mb-4">🏆</div>
                    <h2 className="text-4xl font-black text-gold-gradient mb-3">{t('game.youWon')}</h2>
                    <p className="text-gray-300 text-sm mb-1">
                      {t('game.gameMode')}: <span className="text-gold-400 font-bold capitalize">{winner.pattern?.replace('_', ' ')}</span>
                    </p>
                    <p className="text-5xl font-black text-gold-400 my-4">+{parseFloat(winner.prize || 0).toFixed(2)} ETB</p>
                    <p className="text-green-400 text-sm mb-6">{t('game.prizeCredited')}</p>
                    <div className="flex gap-3">
                      <button onClick={() => { resetGame(); refreshBalance(); router.push('/rooms'); }} className="btn-secondary flex-1 py-3">{t('rooms.title')}</button>
                      <button onClick={() => { resetGame(); refreshBalance(); router.push('/rooms'); }} className="btn-primary flex-1 py-3 text-lg font-black">{t('game.playAgain')}</button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="text-7xl mb-4">❌</div>
                    <h2 className="text-4xl font-black text-red-400 mb-3">{t('game.youLost')}</h2>
                    <p className="text-gray-300 text-sm mb-1">
                      <span className="font-bold text-white">{winner.name}</span> {t('game.winsWith')}{' '}
                      <span className="text-gold-400 font-bold capitalize">{winner.pattern?.replace('_', ' ')}</span>
                    </p>
                    <p className="text-2xl font-bold text-gray-400 my-3">{parseFloat(winner.prize || 0).toFixed(2)} ETB</p>
                    {/* Winner card preview */}
                    {winner.card && (
                      <div className="mb-4">
                        <p className="text-xs text-gray-500 mb-2">Winner's card</p>
                        <WinnerCardPreview card={winner.card} calledNumbers={winner.called_numbers || calledNumbers} pattern={winner.pattern} />
                      </div>
                    )}
                    <p className="text-gray-500 text-sm mb-6">{t('game.betterLuck')}</p>
                    <div className="flex gap-3">
                      <button onClick={() => { resetGame(); refreshBalance(); router.push('/dashboard'); }} className="btn-secondary flex-1 py-3">{t('home')}</button>
                      <button onClick={() => { resetGame(); refreshBalance(); router.push('/rooms'); }} className="btn-primary flex-1 py-3 text-lg font-black">{t('game.retryBtn')}</button>
                    </div>
                  </>
                )
              ) : (
                <>
                  <div className="text-7xl mb-4">🎱</div>
                  <h2 className="text-3xl font-black text-white mb-3">{t('game.noWinner')}</h2>
                  <p className="text-gray-300 text-sm mb-6">{t('game.noWinnerDesc')}</p>
                  <div className="flex gap-3">
                    <button onClick={() => { resetGame(); refreshBalance(); router.push('/dashboard'); }} className="btn-secondary flex-1 py-3">{t('home')}</button>
                    <button onClick={() => { resetGame(); refreshBalance(); router.push('/rooms'); }} className="btn-primary flex-1 py-3 text-lg font-black">{t('game.retryBtn')}</button>
                  </div>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Header bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div>
            <h1 className="text-2xl font-black text-white">{statusLabel}</h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Session: {String(currentSession).slice(0, 8)}…
              {cardNumber && (
                <span className="ml-3 bg-gold-500/20 text-gold-400 border border-gold-500/40 px-2 py-0.5 rounded-full font-bold">
                  Card #{cardNumber}
                </span>
              )}
            </p>
          </div>
          <button onClick={handleLeave} className="flex items-center gap-2 btn-secondary text-sm py-2 px-4">
            <FaArrowLeft size={12} /> {t('game.leaveRoom')}
          </button>
        </div>

        {/* Stats strip */}
        <div className="grid grid-cols-3 gap-3 mb-6">
          <div className="card py-3 text-center">
            <FaUsers className="text-blue-400 mx-auto mb-1" size={16} />
            <p className="text-white font-bold text-xl">{totalPlayers}</p>
            <p className="text-xs text-gray-500">{t('game.players')}</p>
          </div>
          <div className="card py-3 text-center">
            <FaTrophy className="text-gold-400 mx-auto mb-1" size={16} />
            <p className="text-gold-400 font-bold text-xl">{parseFloat(winnerPrize || 0).toFixed(0)}</p>
            <p className="text-xs text-gray-500">{t('game.prize')}</p>
          </div>
          <div className="card py-3 text-center">
            <div className={`w-3 h-3 rounded-full mx-auto mb-1 ${gameStatus === 'active' ? 'bg-green-400 animate-pulse' : 'bg-gray-600'}`} />
            <p className="text-white font-bold text-sm capitalize">{gameStatus || '—'}</p>
            <p className="text-xs text-gray-500">{t('game.status')}</p>
          </div>
        </div>

        {/* Big countdown */}
        {gameStatus === 'starting' && countdown > 0 && (
          <motion.div className="text-center py-6 mb-6" key={countdown}
            initial={{ scale: 1.3, opacity: 0.5 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.3 }}>
            <p className="text-gray-400 mb-2">{t('game.gameStartingIn')}</p>
            <p className="text-9xl font-black text-gold-gradient leading-none">{countdown}</p>
            <p className="text-gray-500 text-sm mt-2">{t('game.getReady')}</p>
          </motion.div>
        )}

        {/* Mobile: compact number strip above cards */}
        <div className="lg:hidden mb-3">
          <NumberDisplayCompact />
        </div>

        {/* Main area */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Left column — full number display + controls (desktop only) */}
          <div className="hidden lg:block space-y-4">
            <NumberDisplay />

            {gameStatus === 'active' && (
              <>
                {/* Mode selector */}
                <div className="card p-1">
                  <p className="text-xs text-gray-500 text-center mb-2">{t('game.gameMode')}</p>
                  <div className="grid grid-cols-2 gap-1">
                    <button onClick={() => handleSetMode(true)}
                      className={`flex flex-col items-center gap-1 py-3 px-2 rounded-xl transition-all text-sm font-bold
                        ${autoMark ? 'bg-gold-gradient text-navy-950' : 'bg-navy-900 text-gray-400 hover:text-white'}`}>
                      <FaRobot size={18} />
                      <span>{t('game.auto')}</span>
                      <span className="text-xs font-normal opacity-70">{t('game.systemPlays')}</span>
                    </button>
                    <button onClick={() => handleSetMode(false)}
                      className={`flex flex-col items-center gap-1 py-3 px-2 rounded-xl transition-all text-sm font-bold
                        ${!autoMark ? 'bg-gold-gradient text-navy-950' : 'bg-navy-900 text-gray-400 hover:text-white'}`}>
                      <FaHandPointer size={18} />
                      <span>{t('game.manual')}</span>
                      <span className="text-xs font-normal opacity-70">{t('game.youPlay')}</span>
                    </button>
                  </div>
                </div>

                {!autoMark && (
                  <motion.button whileTap={{ scale: 0.93 }} onClick={handleClaimBingo} disabled={claiming}
                    className="w-full py-5 rounded-2xl font-black text-2xl text-navy-950 bg-gold-gradient shadow-gold-lg hover:shadow-gold transition-all disabled:opacity-50 disabled:cursor-not-allowed">
                    {claiming ? t('game.validating') : t('game.bingo')}
                  </motion.button>
                )}

                {autoMark && (
                  <div className="bg-green-900/20 border border-green-700/40 rounded-xl p-3 text-center">
                    <p className="text-green-400 text-sm font-medium">{t('game.autoModeActive')}</p>
                    <p className="text-gray-500 text-xs mt-0.5">{t('game.autoModeDesc')}</p>
                  </div>
                )}
              </>
            )}

            {/* Chat */}
            <div className="card">
              <button onClick={() => setShowChat(!showChat)}
                className="flex items-center justify-between w-full text-sm text-gray-400 hover:text-white">
                <span className="flex items-center gap-2"><FaComments /> {t('game.roomChat')}</span>
                <span>{showChat ? '▲' : '▼'}</span>
              </button>
              {showChat && (
                <div className="mt-3">
                  <div className="h-28 overflow-y-auto space-y-1 mb-2 pr-1">
                    {chatMessages.length === 0
                      ? <p className="text-gray-600 text-xs text-center pt-8">{t('game.noMessages')}</p>
                      : chatMessages.map((m, i) => (
                        <p key={i} className="text-xs">
                          <span className="text-gold-400 font-semibold">{m.player_id}: </span>
                          <span className="text-gray-300">{m.message}</span>
                        </p>
                      ))}
                  </div>
                  <div className="flex gap-2">
                    <input value={chatInput} onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && sendChat()}
                      placeholder={t('game.saySomething')} className="input-field flex-1 py-2 text-sm" maxLength={200} />
                    <button onClick={sendChat} className="btn-primary py-2 px-3 text-sm">{t('game.send')}</button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Bingo card(s) — full width on mobile, 2/3 on desktop */}
          <div className="lg:col-span-2">
            {/* Mobile controls: mode + bingo button shown above cards on mobile */}
            {gameStatus === 'active' && (
              <div className="lg:hidden mb-3 flex gap-2">
                <button onClick={() => { useGameStore.setState({ autoMark: true }); if (socket && currentSession) socket.emit('toggle_auto_mark', { session_id: currentSession, enabled: true }); }}
                  className={`flex-1 flex items-center justify-center gap-1 py-2 rounded-xl text-sm font-bold transition-all
                    ${autoMark ? 'bg-gold-gradient text-navy-950' : 'bg-navy-800 text-gray-400'}`}>
                  <FaRobot size={14} /> {t('game.auto')}
                </button>
                <button onClick={() => { useGameStore.setState({ autoMark: false }); if (socket && currentSession) socket.emit('toggle_auto_mark', { session_id: currentSession, enabled: false }); }}
                  className={`flex-1 flex items-center justify-center gap-1 py-2 rounded-xl text-sm font-bold transition-all
                    ${!autoMark ? 'bg-gold-gradient text-navy-950' : 'bg-navy-800 text-gray-400'}`}>
                  <FaHandPointer size={14} /> {t('game.manual')}
                </button>
                {!autoMark && (
                  <motion.button whileTap={{ scale: 0.93 }} onClick={handleClaimBingo} disabled={claiming}
                    className="flex-1 py-2 rounded-xl font-black text-sm text-navy-950 bg-gold-gradient disabled:opacity-50">
                    {claiming ? '✅' : '🎉 BINGO!'}
                  </motion.button>
                )}
              </div>
            )}
            {(myCards.length > 0 ? myCards : myCard ? [{ card: myCard, card_number: cardNumber }] : []).length > 0 ? (
              <div className="space-y-4">
                {(myCards.length > 0 ? myCards : [{ card: myCard, card_number: cardNumber }]).map((item, idx) => (
                  <div key={item.card_number ?? idx} className="card">
                    <div className="flex items-center justify-between mb-3">
                      <h2 className="text-lg font-bold text-white">
                        {t('game.yourBingoCard')} <span className="text-gold-400">#{item.card_number}</span>
                        {myCards.length > 1 && (
                          <span className="ml-2 text-xs bg-navy-700 text-gray-400 px-2 py-0.5 rounded-full">{idx + 1}/{myCards.length}</span>
                        )}
                      </h2>
                      <span className="text-xs bg-green-900/40 text-green-400 px-2 py-1 rounded-full">
                        {t('game.centreIsFree')}
                      </span>
                    </div>
                    <BingoCard card={item.card} sessionId={currentSession} cardIndex={idx} />
                  </div>
                ))}
              </div>
            ) : (
              <div className="card flex items-center justify-center min-h-64">
                <p className="text-gray-500">{t('game.waitingForCard')}</p>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

